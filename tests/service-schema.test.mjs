import test from 'node:test';
import assert from 'node:assert/strict';
import { validateService, validateServiceFiles } from '../src/lib/service-schema.ts';
export const example = { name: 'Jan Kowalski', email: 'jan@example.com', phone: '515 114 676', address: { street: '', building: '12A', apartment: '', postcode: '00-001', city: 'Warszawa', commune: 'Warszawa', county: 'Warszawa', province: 'mazowieckie', country: 'PL', source: 'manual' }, installation: 'Fotowoltaika', wifiSerial: 'WIFI-2026-001', message: 'Falownik zgłasza błąd.', privacy: true, website: '' };
test('normalizes autofill and international numbers, allows a village without a street', () => { const result = validateService(example); assert.deepEqual(result.errors, {}); assert.equal(result.data.phone, '+48515114676'); assert.equal(result.data.wifiSerial, 'WIFI-2026-001'); assert.equal(validateService({...example, phone:'+49 1512 3456789'}).errors.phone, undefined); });
test('rejects malformed input, arbitrary options and missing address components', () => { const {errors} = validateService({...example, phone:'abc123', email:'xx', address:{}, installation:'invented', wifiSerial:'   ', privacy:false}); for(const field of ['phone','email','city','commune','county','province','postcode','building','installation','wifiSerial','privacy']) assert.ok(errors[field], field); assert.ok(validateService({...example,message:'a'.repeat(5001)}).errors.message); });
test('requires Wi-Fi module serial number and enforces length limits', () => {
  for (const wifiSerial of [undefined, '', '   ']) assert.ok(validateService({ ...example, wifiSerial }).errors.wifiSerial);
  assert.ok(validateService({ ...example, wifiSerial: 'W'.repeat(101) }).errors.wifiSerial);
  const trimmed = validateService({ ...example, wifiSerial: '  SN-WIFI-42  ' });
  assert.deepEqual(trimmed.errors, {});
  assert.equal(trimmed.data.wifiSerial, 'SN-WIFI-42');
});
test('does not trust browser TERYT or non-Polish country', () => { const result=validateService({...example,address:{...example.address,teryt:'9999999',country:'DE'}}); assert.equal(result.data.address.teryt,undefined); assert.equal(result.data.address.country,'PL'); });
test('attachment input limits and extension/type agreement', () => { assert.equal(validateServiceFiles([{name:'photo.HEIC',type:'',size:100}]),''); assert.ok(validateServiceFiles([{name:'file.pdf',type:'text/html',size:100}])); assert.ok(validateServiceFiles(Array.from({length:6},()=>({name:'a.jpg',type:'image/jpeg',size:1})))); });

test("rejects invalid email local parts and domain labels while accepting plus addressing",()=>{ for(const email of ["<script>@example.com","a..b@example.com",".a@example.com","a.@example.com","a@-example.com","a@ex_ample.com",`a@${"x".repeat(64)}.com`]) assert.ok(validateService({...example,email}).errors.email,email);assert.equal(validateService({...example,email:"name+service@example.com"}).errors.email,undefined); });

test('separates original photo limits from final upload and PDF limits', () => {
  const mib = 1024 * 1024;
  assert.equal(validateServiceFiles([{name:'large.jpg',type:'image/jpeg',size:20*mib}], 'input'), '');
  assert.ok(validateServiceFiles([{name:'large.jpg',type:'image/jpeg',size:5*mib+1}], 'final'));
  assert.ok(validateServiceFiles([{name:'document.pdf',type:'application/pdf',size:5*mib+1}], 'input'));
  assert.ok(validateServiceFiles([{name:'photo.heic',type:'image/heic',size:100}], 'final'));
  assert.ok(validateServiceFiles([{name:'photo.jpg',type:'image/png',size:100}], 'input'));
  assert.equal(validateServiceFiles(Array.from({length:4},()=>({name:'a.pdf',type:'application/pdf',size:5*mib})), 'final'), '');
  assert.ok(validateServiceFiles(Array.from({length:5},()=>({name:'a.pdf',type:'application/pdf',size:5*mib})), 'final'));
});
