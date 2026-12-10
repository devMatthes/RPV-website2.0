import type { WorkerEnv } from './config.ts';

export type AlertKind = 'service' | 'contact';

const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const ALERT_TIMEOUT_MS = 8000;
const DEFAULT_ADMIN_ORIGIN = 'https://panel.rpv.pl';

function parseRecipients(value?: string): string[] {
  return (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function formatWarsawTimestamp(timestamp: number): string {
  return new Intl.DateTimeFormat('pl-PL', {
    timeZone: 'Europe/Warsaw',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(timestamp));
}

function buildPanelUrl(env: WorkerEnv, kind: AlertKind, caseId?: string): string {
  const origin = (env.ADMIN_ORIGIN?.trim() || DEFAULT_ADMIN_ORIGIN).replace(/\/+$/, '');
  const moduleName = kind === 'contact' ? 'kontakt' : 'serwis';
  const base = `${origin}/panel/?module=${moduleName}`;
  return caseId ? `${base}&id=${encodeURIComponent(caseId)}` : base;
}

export async function sendAdminAlert(
  env: WorkerEnv,
  kind: AlertKind,
  reference: string,
  createdAt: number,
  fetcher: typeof fetch = fetch,
  caseId?: string,
): Promise<void> {
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.ALERT_EMAIL_FROM?.trim();
  const recipients = parseRecipients(env.ALERT_EMAIL_TO);
  if (!apiKey || !from || recipients.length === 0) return;

  const isContact = kind === 'contact';
  const typeLabel = isContact ? 'Kontakt' : 'Serwis';
  const subject = isContact
    ? `[RPV] Nowa wiadomość kontaktowa: ${reference}`
    : `[RPV] Nowe zgłoszenie serwisowe: ${reference}`;
  const intro = isContact
    ? 'Nowa wiadomość w panelu RPV.'
    : 'Nowe zgłoszenie w panelu RPV.';
  const timestamp = formatWarsawTimestamp(createdAt);
  const panelUrl = buildPanelUrl(env, kind, caseId);

  const text = [
    intro,
    '',
    `Typ formularza: ${typeLabel}`,
    `Numer zgłoszenia: ${reference}`,
    `Data i godzina: ${timestamp}`,
    `Panel administratora: ${panelUrl}`,
    '',
    'Ze względów ochrony danych (RODO) wiadomość nie zawiera danych osobowych klienta. Szczegóły dostępne są po zalogowaniu do panelu.',
  ].join('\n');

  try {
    const response = await fetcher(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `admin-alert-${reference}`,
      },
      body: JSON.stringify({
        from,
        to: recipients,
        subject,
        text,
      }),
      signal: AbortSignal.timeout(ALERT_TIMEOUT_MS),
    });
    if (!response.ok) {
      console.error(JSON.stringify({ event: 'admin_alert_failed', kind, status: response.status }));
    }
    await response.body?.cancel().catch(() => {});
  } catch {
    console.error(JSON.stringify({ event: 'admin_alert_failed', kind, status: null }));
  }
}
