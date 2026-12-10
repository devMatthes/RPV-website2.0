import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { getPlatformProxy } from 'wrangler';
import { createHandler } from '../cloudflare/src/app.ts';
import { sendAdminAlert } from '../cloudflare/src/alerts.ts';

const state = await mkdtemp(join(tmpdir(), 'rpv-alerts-'));
let proxy;

const servicePayload = {
  name: 'Anna Prywatna',
  email: 'anna.prywatna@example.test',
  phone: '515 114 676',
  address: {
    street: 'Tajna',
    building: '42B',
    apartment: '7',
    postcode: '00-001',
    city: 'Warszawa',
    commune: 'Warszawa',
    county: 'Warszawa',
    province: 'mazowieckie',
    country: 'PL',
    source: 'manual',
  },
  installation: 'Fotowoltaika',
  wifiSerial: 'WIFI-PRIVATE-999',
  message: 'Szczegółowy prywatny opis usterki klienta.',
  privacy: true,
  website: '',
};

const contactPayload = {
  name: 'Piotr Prywatny',
  email: 'piotr.prywatny@example.test',
  phone: '600 123 456',
  topic: 'Wycena instalacji',
  message: 'Prywatna wiadomość kontaktowa klienta.',
  privacy: true,
  website: '',
};

try {
  execFileSync(
    process.execPath,
    ['node_modules/wrangler/bin/wrangler.js', 'd1', 'migrations', 'apply', 'DB', '--config', 'cloudflare/wrangler.jsonc', '--local', '--persist-to', state],
    { env: { ...process.env, CI: 'true' } },
  );
  proxy = await getPlatformProxy({
    configPath: 'cloudflare/wrangler.jsonc',
    persist: { path: join(state, 'v3') },
    remoteBindings: false,
  });

  const baseEnv = {
    ...proxy.env,
    APP_SECRET: 'synthetic-alerts-test-secret-for-local-runs',
    SUBMISSIONS_ENABLED: 'true',
    ADMIN_ORIGIN: 'https://panel.rpv.pl',
    ALERT_EMAIL_FROM: 'RPV Panel <powiadomienia@notify.rpv.pl>',
    ALERT_EMAIL_TO: ' alerts-one@example.test , alerts-two@example.test , ',
    RESEND_API_KEY: 're_synthetic_test_api_key_do_not_log',
  };
  const db = baseEnv.DB;
  const origin = 'http://127.0.0.1:4321';

  const send = (handler, path, data, { key = crypto.randomUUID(), ip = crypto.randomUUID(), env = baseEnv, ctx, headers = {} } = {}) =>
    handler.fetch(
      new Request(`https://api.example.test${path}`, {
        method: 'POST',
        headers: {
          origin,
          'Content-Type': 'application/json',
          'Idempotency-Key': key,
          'CF-Connecting-IP': ip,
          ...headers,
        },
        body: JSON.stringify(data),
      }),
      env,
      ctx,
    );

  // 1. Newly created service submission sends exactly one Resend alert via ctx.waitUntil with zero PII.
  const calls = [];
  const okFetcher = async (url, init) => {
    calls.push({ url: String(url), init });
    return Response.json({ id: 'resend-msg-1' }, { status: 200 });
  };
  const worker = createHandler(okFetcher);
  const pending = [];
  const ctx = { waitUntil(promise) { pending.push(promise); } };

  const serviceKey = crypto.randomUUID();
  const serviceRes = await send(worker, '/api/service', servicePayload, { key: serviceKey, ctx });
  assert.equal(serviceRes.status, 201, await serviceRes.clone().text());
  const serviceReceipt = await serviceRes.json();
  assert.match(serviceReceipt.reference, /^SRV-\d{4}-000001$/);
  assert.equal(pending.length, 1);
  await Promise.all(pending);
  assert.equal(calls.length, 1);

  const serviceRow = await db.prepare('SELECT id FROM cases WHERE reference = ?').bind(serviceReceipt.reference).first();
  const serviceCall = calls[0];
  assert.equal(serviceCall.url, 'https://api.resend.com/emails');
  assert.equal(serviceCall.init.method, 'POST');
  assert.equal(serviceCall.init.headers.Authorization, `Bearer ${baseEnv.RESEND_API_KEY}`);
  assert.equal(serviceCall.init.headers['Content-Type'], 'application/json');
  assert.equal(serviceCall.init.headers['Idempotency-Key'], `admin-alert-${serviceReceipt.reference}`);
  assert.ok(serviceCall.init.signal, 'expected AbortSignal timeout on Resend request');

  const serviceEmail = JSON.parse(serviceCall.init.body);
  assert.equal(serviceEmail.from, baseEnv.ALERT_EMAIL_FROM);
  assert.deepEqual(serviceEmail.to, ['alerts-one@example.test', 'alerts-two@example.test']);
  assert.equal(serviceEmail.subject, `[RPV] Nowe zgłoszenie serwisowe: ${serviceReceipt.reference}`);
  assert.ok(serviceEmail.text.includes('Typ formularza: Serwis'));
  assert.ok(serviceEmail.text.includes(`Numer zgłoszenia: ${serviceReceipt.reference}`));
  assert.ok(serviceEmail.text.includes(`https://panel.rpv.pl/panel/?module=serwis&id=${serviceRow.id}`));
  assert.match(serviceEmail.text, /\d{2}\.\d{2}\.\d{4}, \d{2}:\d{2}/);

  const serviceSerialized = `${serviceEmail.subject}\n${serviceEmail.text}`;
  for (const pii of [
    servicePayload.name,
    servicePayload.email,
    servicePayload.phone,
    '+48515114676',
    servicePayload.address.street,
    servicePayload.address.building,
    servicePayload.address.postcode,
    servicePayload.address.city,
    servicePayload.wifiSerial,
    servicePayload.message,
  ]) {
    assert.ok(!serviceSerialized.includes(pii), `service alert must not contain PII: ${pii}`);
  }

  // 2. Idempotent retry (created === false) does NOT send a second alert.
  const serviceRetry = await send(worker, '/api/service', servicePayload, { key: serviceKey });
  assert.equal(serviceRetry.status, 200);
  assert.equal(calls.length, 1);

  // 3. Newly created contact submission sends contact alert with module=kontakt link and zero PII.
  const contactKey = crypto.randomUUID();
  const contactRes = await send(worker, '/api/contact', contactPayload, { key: contactKey });
  assert.equal(contactRes.status, 201, await contactRes.clone().text());
  const contactReceipt = await contactRes.json();
  assert.match(contactReceipt.reference, /^KON-\d{4}-000001$/);
  assert.equal(calls.length, 2);

  const contactRow = await db.prepare('SELECT id FROM cases WHERE reference = ?').bind(contactReceipt.reference).first();
  const contactCall = calls[1];
  assert.equal(contactCall.init.headers['Idempotency-Key'], `admin-alert-${contactReceipt.reference}`);
  const contactEmail = JSON.parse(contactCall.init.body);
  assert.equal(contactEmail.subject, `[RPV] Nowa wiadomość kontaktowa: ${contactReceipt.reference}`);
  assert.ok(contactEmail.text.includes('Typ formularza: Kontakt'));
  assert.ok(contactEmail.text.includes(`Numer zgłoszenia: ${contactReceipt.reference}`));
  assert.ok(contactEmail.text.includes(`https://panel.rpv.pl/panel/?module=kontakt&id=${contactRow.id}`));

  const contactSerialized = `${contactEmail.subject}\n${contactEmail.text}`;
  for (const pii of [
    contactPayload.name,
    contactPayload.email,
    contactPayload.phone,
    '+48600123456',
    contactPayload.topic,
    contactPayload.message,
  ]) {
    assert.ok(!contactSerialized.includes(pii), `contact alert must not contain PII: ${pii}`);
  }

  // Contact idempotent replay does not send another alert.
  const contactRetry = await send(worker, '/api/contact', contactPayload, { key: contactKey });
  assert.equal(contactRetry.status, 200);
  assert.equal(calls.length, 2);

  // 4. Validation and Turnstile failures do NOT send alerts.
  assert.equal((await send(worker, '/api/contact', { ...contactPayload, email: 'invalid' })).status, 422);
  assert.equal(calls.length, 2);
  const turnstileCalls = [];
  const rejectTurnstileHandler = createHandler(async (url) => {
    turnstileCalls.push(String(url));
    return Response.json({ success: false });
  });
  const prodTurnstileEnv = { ...baseEnv, ENVIRONMENT: 'production', TURNSTILE_SECRET: 'synthetic-turnstile-secret' };
  const rejected = await send(rejectTurnstileHandler, '/api/contact', contactPayload, {
    env: prodTurnstileEnv,
    headers: { 'X-Turnstile-Token': 'synthetic-token' },
  });
  assert.equal(rejected.status, 403);
  assert.ok(turnstileCalls.every((url) => !url.includes('api.resend.com')));

  // 5. Resend HTTP 500 or network error must NOT fail the 201 submission response or leak secrets/PII in logs.
  const originalConsoleError = console.error;
  const errorLogs = [];
  console.error = (...args) => errorLogs.push(args.map(String).join(' '));
  try {
    const http500Worker = createHandler(async () => new Response('sensitive-resend-body-leak', { status: 500 }));
    const res500Service = await send(http500Worker, '/api/service', servicePayload);
    assert.equal(res500Service.status, 201);
    const res500Contact = await send(http500Worker, '/api/contact', contactPayload);
    assert.equal(res500Contact.status, 201);

    const networkErrWorker = createHandler(async () => {
      throw new Error(`network failure containing ${baseEnv.RESEND_API_KEY} and alerts-one@example.test`);
    });
    const resNetService = await send(networkErrWorker, '/api/service', servicePayload);
    assert.equal(resNetService.status, 201);
    const resNetContact = await send(networkErrWorker, '/api/contact', contactPayload);
    assert.equal(resNetContact.status, 201);
  } finally {
    console.error = originalConsoleError;
  }

  assert.equal(errorLogs.length, 4);
  assert.deepEqual(JSON.parse(errorLogs[0]), { event: 'admin_alert_failed', kind: 'service', status: 500 });
  assert.deepEqual(JSON.parse(errorLogs[1]), { event: 'admin_alert_failed', kind: 'contact', status: 500 });
  assert.deepEqual(JSON.parse(errorLogs[2]), { event: 'admin_alert_failed', kind: 'service', status: null });
  assert.deepEqual(JSON.parse(errorLogs[3]), { event: 'admin_alert_failed', kind: 'contact', status: null });
  const joinedLogs = errorLogs.join('\n');
  assert.ok(!joinedLogs.includes(baseEnv.RESEND_API_KEY));
  assert.ok(!joinedLogs.includes('alerts-one@example.test'));
  assert.ok(!joinedLogs.includes('sensitive-resend-body-leak'));
  assert.ok(!joinedLogs.includes(servicePayload.name));

  // 6. Missing RESEND_API_KEY, ALERT_EMAIL_TO, or ALERT_EMAIL_FROM is a clean no-op with zero outbound fetch calls.
  const noopCalls = [];
  const noopWorker = createHandler(async (url) => {
    noopCalls.push(String(url));
    return Response.json({ id: 'should-not-happen' });
  });
  for (const overrides of [
    { RESEND_API_KEY: undefined },
    { RESEND_API_KEY: '   ' },
    { ALERT_EMAIL_TO: undefined },
    { ALERT_EMAIL_TO: ' , , ' },
    { ALERT_EMAIL_FROM: '' },
  ]) {
    const res = await send(noopWorker, '/api/service', servicePayload, { env: { ...baseEnv, ...overrides } });
    assert.equal(res.status, 201);
  }
  assert.equal(noopCalls.length, 0);

  // 7. Direct sendAdminAlert without caseId falls back to module URL and default panel origin.
  const directCalls = [];
  await sendAdminAlert(
    { ...baseEnv, ADMIN_ORIGIN: '' },
    'service',
    'SRV-2026-000099',
    Date.UTC(2026, 11, 10, 19, 7),
    async (url, init) => {
      directCalls.push({ url: String(url), init });
      return Response.json({ id: 'direct-1' });
    },
  );
  assert.equal(directCalls.length, 1);
  const directBody = JSON.parse(directCalls[0].init.body);
  assert.ok(directBody.text.includes('Panel administratora: https://panel.rpv.pl/panel/?module=serwis\n'));
  assert.ok(directBody.text.includes('10.12.2026, 20:07'));

  console.log('Admin email alerts (Resend): service/contact alerts, zero PII, idempotency, error resilience, and unconfigured no-op passed.');
} finally {
  if (proxy) await proxy.dispose();
  await rm(state, { recursive: true, force: true });
}
