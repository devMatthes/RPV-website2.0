import {test,expect} from '@playwright/test';import sharp from 'sharp';
async function consent(page){if(await page.locator('.cookie-dialog[open]').count())await page.getByRole('button',{name:'Tylko niezbędne',exact:true}).click();}
async function fill(page,name='Klient QA'){for(const [field,value] of Object.entries({name,phone:'515 114 676',email:'qa@example.com',street:'Testowa',building:'12A',postcode:'00-001',city:'Warszawa',commune:'Warszawa',county:'Warszawa',wifiSerial:'WIFI-QA-001',message:'Problem QA — falownik.'}))await page.locator(`[name=${field}]`).fill(value);await page.locator('[name=province]').selectOption('mazowieckie');await page.locator('[name=installation]').selectOption('Fotowoltaika');await page.locator('[name=privacy]').check();}
const noOverflow=async page=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
test('responsive form → persisted case → private admin attachment, status, note and logout',async({page})=>{
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 for(const width of [320,390,834,1440]){await page.setViewportSize({width,height:900});await page.goto('/serwis/');await consent(page);await expect(page.locator('[name=inverter]')).toHaveCount(0);await expect(page.locator('[name=battery]')).toHaveCount(0);await expect(page.locator('[name=wifiSerial]')).toHaveAttribute('required','');await page.getByRole('button',{name:'Wyślij zgłoszenie',exact:true}).click();await expect(page.locator('[aria-invalid=true]').first()).toBeVisible();await fill(page);await noOverflow(page);await expect(page.locator('[name=phone]')).toHaveAttribute('inputmode','tel');await expect(page.locator('[name=name]')).toHaveAttribute('autocomplete','section-service name');}
 await page.locator('[name=wifiSerial]').fill('   ');await page.getByRole('button',{name:'Wyślij zgłoszenie',exact:true}).click();await expect(page.locator('#field-wifiSerial-error')).toBeVisible();await expect(page.locator('[name=wifiSerial]')).toHaveAttribute('aria-invalid','true');await expect(page.locator('[name=wifiSerial]')).toBeFocused();await page.locator('[name=wifiSerial]').fill('WIFI-QA-001');
 const buffer=await sharp({create:{width:3600,height:2800,channels:3,background:'#4455cc'}}).png().toBuffer();await page.locator('#service-files').setInputFiles({name:'photo.png',mimeType:'image/png',buffer});await expect(page.getByRole('button',{name:'Usuń photo.jpg',exact:true})).toBeVisible();await expect.poll(()=>page.locator('.file-list img').evaluate(image=>image.naturalWidth)).toBeGreaterThan(0);expect(await page.locator('.file-list img').evaluate(image=>image.naturalWidth)).toBeLessThanOrEqual(128);await page.getByRole('button',{name:'Wyślij zgłoszenie',exact:true}).click();await expect(page.locator('.form-feedback')).toContainText('zostało zapisane');
 await page.goto('/panel/');await page.locator('[name=username]').fill('qa-admin');await page.locator('[name=password]').fill('qa-local-test-password');await page.getByRole('button',{name:'Zaloguj się',exact:true}).click();await page.locator('[data-live-cases] a').filter({hasText:'Klient QA'}).click();await expect(page.locator('[data-detail-view]')).toBeVisible();await expect(page.locator('[data-address]')).toContainText('Warszawa');await expect(page.locator('[data-installation]')).toContainText('Moduł Wi-Fi — nr seryjny');await expect(page.locator('[data-installation]')).toContainText('WIFI-QA-001');await expect(page.locator('[data-installation]')).not.toContainText('archiwalne');await expect.poll(()=>page.locator('[data-attachments] img').evaluate(image=>image.naturalWidth)).toBeGreaterThan(0);await page.locator('[data-manage-form] [name=status]').selectOption('active');await page.locator('[name=note]').fill('Notatka QA');await page.getByRole('button',{name:'Zapisz zmiany',exact:true}).click();await expect(page.locator('[data-admin-feedback]')).toHaveText('Zmiany zapisane.');await expect(page.locator('[data-history]')).toContainText('Notatka QA');
 for(const width of [320,390,834,1440]){await page.setViewportSize({width,height:900});await noOverflow(page);}
 await page.getByRole('button',{name:'Otwórz zdjęcie',exact:true}).click();await expect(page.locator('.live-image-dialog')).toBeVisible();await page.locator('.live-image-dialog').getByRole('button',{name:'Zamknij',exact:true}).click();await page.getByRole('button',{name:'Wyloguj',exact:true}).click();await expect(page.locator('[data-login-view]')).toBeVisible();expect((await page.request.get('/api/admin/cases')).status()).toBe(401);expect(errors).toEqual([]);
});
test('Google UI minimum/debounce/keyboard selection and lost server response retry',async({page})=>{
 let suggestions=0,details=0,failOnce=true;const keys=[];
 await page.route('**/api/config',route=>route.fulfill({json:{googlePlaces:true}}));await page.route('**/api/address/suggestions',route=>{suggestions++;return route.fulfill({json:{suggestions:[{id:'test-place',text:'Testowa 12A, Warszawa'}]}});});await page.route('**/api/address/details',route=>{details++;return route.fulfill({json:{address:{street:'Testowa',building:'12A',postcode:'00-001',city:'Warszawa',commune:'Warszawa',county:'Warszawa',province:'mazowieckie'}}});});
 await page.goto('/serwis/');await consent(page);const search=page.locator('#address-search');await expect(search).toBeVisible();await search.fill('Wa');await page.waitForTimeout(500);expect(suggestions).toBe(0);await search.fill('Warszawa');await expect(page.locator('#address-suggestions [role=option]')).toBeVisible();expect(suggestions).toBe(1);expect(details).toBe(0);await search.press('ArrowDown');await search.press('Enter');await expect(page.locator('[name=commune]')).toHaveValue('Warszawa');expect(details).toBe(1);await fill(page,'Klient retry');
 await page.route('**/api/service',async route=>{keys.push(route.request().headers()['idempotency-key']);if(failOnce){failOnce=false;const response=await route.fetch();expect(response.status()).toBe(201);return route.abort('failed');}return route.continue();});await page.getByRole('button',{name:'Wyślij zgłoszenie',exact:true}).click();await expect(page.locator('.form-feedback')).toContainText('pozostają');await expect(page.locator('[name=name]')).toHaveValue('Klient retry');await page.getByRole('button',{name:'Wyślij zgłoszenie',exact:true}).click();await expect(page.locator('.form-feedback')).toContainText('zostało zapisane');expect(keys).toHaveLength(2);expect(keys[0]).toBe(keys[1]);
});
test('lazy validator network failure retains form and shows a recoverable error',async({page})=>{const errors=[];page.on('pageerror',error=>errors.push(error.message));await page.route('**/*service-schema*.js',route=>route.abort());await page.goto('/serwis/');await consent(page);await fill(page,'Offline QA');await page.getByRole('button',{name:'Wyślij zgłoszenie',exact:true}).click();await expect(page.locator('.form-feedback')).toContainText('załadować walidacji');await expect(page.locator('[name=name]')).toHaveValue('Offline QA');expect(errors).toEqual([]);});

test('attachments stay lazy, HEIC converts locally, PDFs stay unchanged, and batches fail atomically',async({page})=>{
 const requested=[];const errors=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>requested.push(request.url()));
 await page.setViewportSize({width:390,height:844});await page.goto('/serwis/');await consent(page);
 expect(requested.some(url=>url.includes('heic2any')||url.includes('browser-image-compression'))).toBe(false);
 await page.locator('#service-files').setInputFiles('tests/fixtures/sample.heic');
 await expect(page.getByRole('button',{name:'Usuń sample.jpg',exact:true})).toBeVisible();
 await expect.poll(()=>page.locator('.file-list img').evaluate(image=>image.naturalWidth)).toBeGreaterThan(0);
 expect(await page.locator('iframe[title="Przygotowanie zdjęcia"]').count()).toBe(0);
 expect(requested.some(url=>url.includes('heic2any'))).toBe(true);
 const nativeJpeg=await sharp({create:{width:64,height:64,channels:3,background:'#aaccff'}}).jpeg().toBuffer();
 await page.locator('#service-files').setInputFiles({name:'native.heic',mimeType:'image/jpeg',buffer:nativeJpeg});
 await expect(page.getByRole('button',{name:'Usuń native.jpg',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Usuń native.jpg',exact:true}).click();
 const pdf=Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
 await page.locator('#service-files').setInputFiles({name:'document.pdf',mimeType:'application/pdf',buffer:pdf});
 await expect(page.getByRole('button',{name:'Usuń document.pdf',exact:true})).toBeVisible();
 const png=await sharp({create:{width:64,height:64,channels:3,background:'#aaccff'}}).png().toBuffer();
 await page.locator('#service-files').setInputFiles([{name:'valid.png',mimeType:'image/png',buffer:png},{name:'broken.jpg',mimeType:'image/jpeg',buffer:Buffer.from('broken')}]);
 await expect(page.locator('#file-error')).toContainText('Ta partia nie została dodana');
 expect(await page.getByRole('button',{name:'Usuń valid.jpg',exact:true}).count()).toBe(0);
 await expect(page.getByRole('button',{name:'Usuń sample.jpg',exact:true})).toBeVisible();
 await page.locator('#service-files').setInputFiles({name:'too-big.pdf',mimeType:'application/pdf',buffer:Buffer.alloc(5*1024*1024+1)});
 await expect(page.locator('#file-error')).toContainText('5 MB');
 await noOverflow(page);
 await page.getByRole('button',{name:'Usuń sample.jpg',exact:true}).click();await page.getByRole('button',{name:'Usuń document.pdf',exact:true}).click();
 await expect(page.locator('.file-list li')).toHaveCount(0);expect(errors).toEqual([]);
});

test('cancel delayed compressor load releases the form without sending originals',async({page})=>{
 const png=await sharp({create:{width:64,height:64,channels:3,background:'#aaccff'}}).png().toBuffer();
 let release;const gate=new Promise(resolve=>release=resolve);
 await page.route('**/*browser-image-compression*.js',async route=>{await gate;await route.continue().catch(()=>{});});
 await page.goto('/serwis/');await consent(page);
 await page.locator('#service-files').setInputFiles({name:'cancel.png',mimeType:'image/png',buffer:png});
 await expect(page.getByRole('button',{name:'Anuluj przygotowanie',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Anuluj przygotowanie',exact:true}).click();
 await expect(page.locator('.file-progress')).toContainText('anulowane');
 await expect(page.getByRole('button',{name:'Wyślij zgłoszenie',exact:true})).toBeEnabled();
 await expect(page.locator('.file-list li')).toHaveCount(0);release();
 let releaseHEIC;const heicGate=new Promise(resolve=>releaseHEIC=resolve);
 await page.route('**/*heic2any*.js',async route=>{if(route.request().frame()===page.mainFrame())return route.continue();await heicGate;await route.continue().catch(()=>{});});
 await page.locator('#service-files').setInputFiles('tests/fixtures/sample.heic');
 await expect(page.locator('iframe[title="Przygotowanie zdjęcia"]')).toHaveCount(1);
 await page.getByRole('button',{name:'Anuluj przygotowanie',exact:true}).click();
 await expect(page.locator('iframe[title="Przygotowanie zdjęcia"]')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Wyślij zgłoszenie',exact:true})).toBeEnabled();releaseHEIC();
});

test('Access auto-login, expired session recovery and provider logout',async({page})=>{
 let expired=false;
 await page.route('**/api/config',route=>route.fulfill({json:{admin:true,auth:'access',submissions:false}}));
 await page.route('**/api/admin/**',route=>{
  const path=new URL(route.request().url()).pathname;
  if(expired)return route.fulfill({status:401,body:'Session expired'});
  if(path.endsWith('/me'))return route.fulfill({json:{username:'Administrator'}});
  if(path.endsWith('/logout'))return route.fulfill({json:{ok:true,redirect:'/cdn-cgi/access/logout'}});
  return route.fulfill({json:{cases:[],total:0,page:1,pageSize:12,counts:{serwis:0,kontakt:0}}});
 });
 await page.route('**/cdn-cgi/access/logout',route=>route.fulfill({contentType:'text/html',body:'<p>Wylogowano z Access</p>'}));
 await page.goto('/panel/');
 await expect(page.locator('[data-list-view]')).toBeVisible();
 await expect(page.locator('[data-admin-name]')).toHaveText('Administrator');
 await expect(page.locator('[data-login-form]')).toBeHidden();
 expired=true;await page.locator('[data-refresh]').click();
 await expect(page.locator('[data-login-view]')).toBeVisible();
 await expect(page.getByRole('link',{name:'Zaloguj się kodem na e-mail'})).toBeVisible();
 await expect(page.locator('[data-login-form]')).toBeHidden();
 expired=false;await page.getByRole('link',{name:'Zaloguj się kodem na e-mail'}).click();
 await expect(page.locator('[data-list-view]')).toBeVisible();
 await page.locator('[data-logout]:visible').click();
 await expect(page).toHaveURL(/\/cdn-cgi\/access\/logout$/);
 await expect(page.getByText('Wylogowano z Access')).toBeVisible();
});

test('contact form validates, keeps data after lost response, retries one receipt and resets on success',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 let attempts=0,storedKey='',storedBody='';
 await page.route('**/api/contact',async route=>{
  attempts++;const key=route.request().headers()['idempotency-key'],body=route.request().postData();
  if(attempts===1){storedKey=key;storedBody=body;return route.abort('failed');}
  expect(key).toBe(storedKey);expect(body).toBe(storedBody);
  return route.fulfill({json:{reference:'KON-2026-000001'}});
 });
 await page.goto('/kontakt/');await consent(page);
 await page.getByRole('button',{name:'Wyślij wiadomość',exact:true}).click();
 await expect(page.locator('[name=name]')).toBeFocused();expect(attempts).toBe(0);
 await page.locator('[name=name]').fill('Klient Kontakt QA');await page.locator('[name=email]').fill('kontakt@example.test');
 await page.locator('[name=topic]').selectOption('Wycena instalacji');await page.locator('[name=message]').fill('Proszę o wycenę.');await page.locator('[name=privacy]').check();
 await page.getByRole('button',{name:'Wyślij wiadomość',exact:true}).click();
 await expect(page.locator('.form-feedback')).toContainText('Dane pozostają w formularzu');await expect(page.locator('[name=message]')).toHaveValue('Proszę o wycenę.');
 await page.getByRole('button',{name:'Wyślij wiadomość',exact:true}).click();
 await expect(page.locator('.form-feedback')).toContainText('KON-2026-000001');await expect(page.locator('[name=name]')).toHaveValue('');expect(attempts).toBe(2);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('contact dashboard shows message-specific detail, status/note and preserves module navigation',async({page})=>{
 const id='33333333-3333-4333-8333-333333333333';let revision=1,status='new',note='';
 const record=()=>({id,module:'kontakt',reference:'KON-2026-000001',submittedAt:'2026-10-12T12:00:00Z',status,owner:'',revision,data:{name:'Kontakt QA',email:'kontakt@example.test',phone:'',subject:'Współpraca',message:'Wiadomość klienta',address:null},attachments:[],events:note?[{at:'2026-10-12T12:30:00Z',actor:'Administrator',message:note}]:[]});
 await page.route('**/api/config',route=>route.fulfill({json:{admin:true,auth:'access'}}));
 await page.route('**/api/admin/**',route=>{
  const url=new URL(route.request().url());
  if(url.pathname.endsWith('/me'))return route.fulfill({json:{username:'Administrator'}});
  if(url.pathname.endsWith(id)){
   if(route.request().method()==='PATCH'){const body=route.request().postDataJSON();expect(body.revision).toBe(revision);revision++;status=body.status;note=body.note;}
   return route.fulfill({json:record()});
  }
  return route.fulfill({json:{cases:[record()],total:1,page:1,pageSize:12,counts:{serwis:0,kontakt:1}}});
 });
 await page.goto('/panel/?module=kontakt');
 await expect(page.locator('[data-list-title]')).toHaveText('Wiadomości kontaktowe');
 await expect(page.locator('[data-installation-filter]')).toBeHidden();
 await page.locator('[data-live-cases] a').click();await expect(page.locator('[data-topic]')).toHaveText('Współpraca');
 await expect(page.locator('[data-service-only]').first()).toBeHidden();await expect(page.locator('[data-client-contact]')).toContainText('kontakt@example.test');
 await page.locator('[data-manage-form] [name=status]').selectOption('closed');await page.locator('[name=note]').fill('Odpowiedziano klientowi');await page.getByRole('button',{name:'Zapisz zmiany',exact:true}).click();
 await expect(page.locator('[data-history]')).toContainText('Odpowiedziano klientowi');await page.locator('[data-back]').click();
 await expect(page).toHaveURL(/module=kontakt/);await expect(page.locator('[data-list-title]')).toHaveText('Wiadomości kontaktowe');
});

test('Turnstile loads on form interaction, blocks failed challenge and obtains fresh retry token',async({page})=>{
 let scripts=0,attempts=0;const tokens=[];
 await page.route('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',route=>{scripts++;return route.fulfill({contentType:'application/javascript',body:`let options,n=0;window.turnstile={render(_el,o){options=o;return 'widget';},reset(){},execute(){n++;setTimeout(()=>n===1?options['error-callback']():options.callback('fresh-token-'+n),5);}};`});});
 await page.route('**/api/contact',route=>{attempts++;tokens.push(route.request().headers()['x-turnstile-token']);return attempts===1?route.fulfill({status:503,json:{message:'Spróbuj ponownie.'}}):route.fulfill({json:{reference:'KON-2026-000002'}});});
 await page.goto('/');await consent(page);expect(scripts).toBe(0);
 await page.route('**/kontakt/',async route=>{const response=await route.fetch();const body=await response.text();await route.fulfill({response,body:body.replace(/data-turnstile(?:="")?(?=\s|>)/,'data-turnstile="synthetic-sitekey"')});});
 await page.goto('/kontakt/');await consent(page);expect(scripts).toBe(0);
 await page.locator('[name=name]').fill('Test Turnstile');await page.locator('[name=email]').fill('test@example.test');await page.locator('[name=topic]').selectOption('Wycena instalacji');await page.locator('[name=message]').fill('Test weryfikacji formularza');await page.locator('[name=privacy]').check();
 await page.getByRole('button',{name:'Wyślij wiadomość',exact:true}).click();await expect(page.locator('.form-feedback')).toContainText('Weryfikacja nie powiodła');expect(attempts).toBe(0);
 await page.getByRole('button',{name:'Wyślij wiadomość',exact:true}).click();await expect(page.locator('.form-feedback')).toContainText('Spróbuj ponownie.');await expect(page.locator('[name=name]')).toHaveValue('Test Turnstile');
 await page.getByRole('button',{name:'Wyślij wiadomość',exact:true}).click();await expect(page.locator('.form-feedback')).toContainText('KON-2026-000002');expect(tokens).toEqual(['fresh-token-2','fresh-token-3']);expect(scripts).toBe(1);
});

test('CMS mobile editor saves draft, requires save before approval and renders preview as plain text',async({page})=>{
 await page.setViewportSize({width:390,height:844});let record,approved=0,photo=0;const bytes=await sharp({create:{width:32,height:32,channels:3,background:'#1689cc'}}).png().toBuffer();
 await page.route('**/api/admin/**',route=>{const request=route.request(),url=new URL(request.url());
  if(url.pathname.endsWith('/assets')&&request.method()==='POST'){photo++;expect(request.headers()['x-file-name']).toBeTruthy();return route.fulfill({json:{id:photo===1?'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa':'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'}});}
  if(url.pathname.includes('/assets/'))return route.fulfill({contentType:'image/png',body:bytes});
  if(url.pathname.endsWith('/me'))return route.fulfill({json:{username:'Administrator'}});
  if(url.pathname.endsWith('/approve')){expect(request.postDataJSON().revision).toBe(record.revision);approved=record.revision;return route.fulfill({json:{approvedRevision:approved}});}
  if(request.method()==='POST'||request.method()==='PATCH'){const {draft,revision}=request.postDataJSON();record={id:'88888888-8888-4888-8888-888888888888',revision:revision+1,draft,approvedRevision:approved||null};return route.fulfill({json:record});}
  return route.fulfill({json:{projects:[],total:0,page:1,pageSize:12}});
 });
 await page.goto('/panel/live/realizacje/');await page.getByRole('button',{name:'Dodaj realizację',exact:true}).click();
 await page.locator('[name=title]').fill('Instalacja testowa');await page.locator('[name=slug]').fill('instalacja-testowa');await page.locator('[name=description]').fill('<img src=x onerror=alert(1)>');await page.locator('[name=introduction]').fill('Wprowadzenie');await page.locator('[name=scope]').fill('Zakres prac');await page.locator('[name=archived]').check();
 await page.getByRole('button',{name:'Podgląd treści',exact:true}).click();await expect(page.locator('[data-preview-description]')).toHaveText('<img src=x onerror=alert(1)>');await expect(page.locator('[data-preview-description] img')).toHaveCount(0);
 await page.getByRole('button',{name:'Zatwierdź zapisaną wersję',exact:true}).click();await expect(page.locator('[data-cms-feedback]')).toContainText('Najpierw zapisz');expect(approved).toBe(0);
 await page.getByRole('button',{name:'Zapisz szkic',exact:true}).click();await expect(page.locator('[data-cms-feedback]')).toContainText('Szkic zapisany');expect(record.revision).toBe(1);
 await page.getByRole('button',{name:'Zatwierdź zapisaną wersję',exact:true}).click();await expect(page.locator('[data-cms-feedback]')).toContainText('Wersja zatwierdzona');expect(approved).toBe(1);
 await page.locator('[name=title]').fill('Nowy tytuł');await page.getByRole('button',{name:'Zatwierdź zapisaną wersję',exact:true}).click();await expect(page.locator('[data-cms-feedback]')).toContainText('Najpierw zapisz');expect(approved).toBe(1);
 await page.locator('[data-cms-upload]').setInputFiles({name:'test.png',mimeType:'image/png',buffer:bytes});await expect(page.locator('[data-cms-feedback]')).toContainText('Zdjęcie dodane');await page.locator('.cms-image input').fill('Panele na dachu');
 await page.getByRole('button',{name:'Podgląd zdjęcia',exact:true}).click();await expect(page.locator('.cms-image img')).toBeVisible();
 await page.getByRole('button',{name:'Zapisz szkic',exact:true}).click();await expect(page.locator('[data-cms-feedback]')).toContainText('Szkic zapisany');expect(record.draft.images[0].alt).toBe('Panele na dachu');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('CMS page texts keep edits after lost response, approve saved revision and escape preview on mobile',async({page})=>{
 const {textPages,textDefaults}=await import('../../src/lib/cms-texts.ts');await page.setViewportSize({width:390,height:844});let record,attempts=0,approved=0;
 await page.route('**/api/admin/**',route=>{const request=route.request(),url=new URL(request.url());if(url.pathname.endsWith('/me'))return route.fulfill({json:{username:'Administrator'}});
  if(url.pathname.endsWith('/approve')){expect(request.postDataJSON().revision).toBe(record.revision);approved=record.revision;return route.fulfill({json:{approvedRevision:approved}});}
  if(request.method()==='PATCH'){attempts++;const payload=request.postDataJSON();if(attempts===1){record={draft:payload.draft,revision:1,approvedRevision:null};return route.abort('failed');}expect(payload.revision).toBe(0);expect(payload.draft).toEqual(record.draft);return route.fulfill({json:record});}
  if(url.pathname.endsWith('/home'))return route.fulfill({json:{slug:'home',title:'Strona główna',revision:0,approvedRevision:null,draft:textDefaults(textPages[0])}});
  return route.fulfill({json:{pages:textPages.map(item=>({slug:item.slug,title:item.title,revision:0,approvedRevision:null}))}});
 });
 await page.goto('/panel/live/teksty/');await expect(page.locator('[data-texts-list] button')).toHaveCount(5);await page.getByRole('button',{name:/Strona główna/}).click();
 await page.locator('[name=heroLine1]').fill('<img src=x onerror=alert(1)>');await page.getByRole('button',{name:'Podgląd treści',exact:true}).click();await expect(page.locator('[data-texts-preview-view]')).toContainText('<img src=x onerror=alert(1)>');await expect(page.locator('[data-texts-preview-view] img')).toHaveCount(0);
 await page.getByRole('button',{name:'Zatwierdź zapisaną wersję',exact:true}).click();await expect(page.locator('[data-texts-feedback]')).toContainText('Najpierw zapisz');expect(approved).toBe(0);
 await page.getByRole('button',{name:'Zapisz szkic',exact:true}).click();await expect(page.locator('[data-texts-feedback]')).toContainText('Dane pozostają w formularzu');await expect(page.locator('[name=heroLine1]')).toHaveValue('<img src=x onerror=alert(1)>');
 await page.getByRole('button',{name:'Zapisz szkic',exact:true}).click();await expect(page.locator('[data-texts-feedback]')).toContainText('Szkic zapisany');expect(attempts).toBe(2);
 await page.getByRole('button',{name:'Zatwierdź zapisaną wersję',exact:true}).click();await expect(page.locator('[data-texts-feedback]')).toContainText('Wersja zatwierdzona');expect(approved).toBe(1);
 await page.locator('[name=heroLine1]').fill('Kolejny szkic');await page.getByRole('button',{name:'Zatwierdź zapisaną wersję',exact:true}).click();await expect(page.locator('[data-texts-feedback]')).toContainText('Najpierw zapisz');expect(approved).toBe(1);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('publication panel prepares one immutable job, exposes manual workflow id and shows completed status',async({page})=>{
 await page.setViewportSize({width:390,height:844});let job=null;const id='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
 await page.route('**/api/admin/**',route=>{const url=new URL(route.request().url());if(url.pathname.endsWith('/me'))return route.fulfill({json:{username:'Administrator'}});if(route.request().method()==='POST'){expect(route.request().postDataJSON().requestId).toBeTruthy();job={id,state:'queued',created_at:Date.now(),build_id:null,error_code:null};return route.fulfill({json:{id,dispatched:false,message:'Zestaw przygotowany.'}});}return route.fulfill({json:{jobs:job?[job]:[],dispatch:false,workflowURL:'https://github.com/devMatthes/RPV-website2.0/actions/workflows/pages.yml'}});});
 await page.goto('/panel/live/publikacja/');await page.getByRole('button',{name:'Publikuj zatwierdzone treści',exact:true}).click();await expect(page.locator('[data-publication-feedback]')).toContainText('Zestaw przygotowany');await expect(page.locator('[data-publication-id]')).toHaveValue(id);await expect(page.locator('[data-publication-manual]')).toBeVisible();
 job={...job,state:'published',build_id:'123456'};await page.getByRole('button',{name:'Odśwież status',exact:true}).click();await expect(page.locator('[data-publication-history]')).toContainText('Opublikowano');await expect(page.locator('[data-publication-manual]')).toBeHidden();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('live admin panel renders legacy inverter/battery fields alongside Wi-Fi serial for older cases',async({page})=>{
 const id='44444444-4444-4444-8444-444444444444';
 const legacyRecord={id,module:'serwis',reference:'SRV-2026-000044',submittedAt:'2026-10-12T12:00:00Z',status:'new',owner:'',revision:1,data:{name:'Klient Archiwalny',email:'legacy@example.test',phone:'+48515114676',installation:'Fotowoltaika',inverter:'OLD-INV-44',battery:'OLD-BAT-99',message:'Starsze zgłoszenie',address:{street:'Testowa',building:'1',apartment:'',postcode:'00-001',city:'Warszawa',commune:'Warszawa',county:'Warszawa',province:'mazowieckie',country:'PL',source:'manual'}},attachments:[],events:[{at:'2026-10-12T12:00:00Z',actor:'System',message:'Zgłoszenie zapisane.'}]};
 await page.route('**/api/config',route=>route.fulfill({json:{admin:true,auth:'access'}}));
 await page.route('**/api/admin/**',route=>{
  const url=new URL(route.request().url());
  if(url.pathname.endsWith('/me'))return route.fulfill({json:{username:'Administrator'}});
  if(url.pathname.endsWith(id))return route.fulfill({json:legacyRecord});
  return route.fulfill({json:{cases:[legacyRecord],total:1,page:1,pageSize:12,counts:{serwis:1,kontakt:0}}});
 });
 await page.goto(`/panel/?module=serwis&id=${id}`);
 await expect(page.locator('[data-installation]')).toContainText('Moduł Wi-Fi — nr seryjny');
 await expect(page.locator('[data-installation]')).toContainText('OLD-INV-44');
 await expect(page.locator('[data-installation]')).toContainText('OLD-BAT-99');
});
