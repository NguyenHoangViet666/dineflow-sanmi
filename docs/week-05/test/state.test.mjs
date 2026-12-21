import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { createAccess, passwordError, storageKey } from '../../../apps/shared/session.ts';
import { blank, bookingStore, dirty, phoneIsValid, validate } from '../../../apps/customer-mobile/bookingState.ts';
import { ConcurrentDraft, CorruptDraft, decode, draftStore, encode, reconcile, revise } from '../../../apps/waiter-mobile/draftStore.ts';

const origin = 'http://127.0.0.1:5002';
const session = { id: 1, tableCode: 'B03', openedAt: '2026-12-14T05:00:00.000Z', status: 'open' };
const second = { ...session, id: 2, tableCode: 'B04' };
const product = { id:'dish-ramen', name:'Ramen', stationCode:'NOODLE', version:1, price:179000, description:'Not persisted' };
const draft = { portions:[{ id:'p1', product, note:'Ít cay' }, { id:'p2', product, note:'Không hành' }] };
const pending = { key:'order-001', version:7, mayRetry:true };
const entry = revise({}, session, draft);
const form = { name:'Trần Gia An', phone:'+84 900 000 001', date:'2026-12-16', time:'18:30', guests:4 };
const config = { minDate:'2026-12-14', maxDate:'2027-01-13', timeSlots:['11:30','18:30'], maxGuests:8 };
const now = Date.parse('2026-12-16T11:29:59Z');

function memory() {
  const data = new Map();
  return {
    data, async get(key) { return data.get(key) ?? null; },
    async set(key, value) { data.set(key, value); }, async remove(key) { data.delete(key); },
  };
}

test('C01 FR-RES-002 reject bad phone placement and lengths, allow domestic and international notation', () => {
  for (const value of ['123', '090+0000000', '()-- . ..', '12E34567890', '0'.repeat(16)]) assert.equal(phoneIsValid(value), false);
  for (const value of ['0901234567', '+84 901 234 567', '0084.901.234.567', '(090) 123-4567']) assert.ok(phoneIsValid(value));
});

test('C02 FR-RES-002 reject invalid fields and a slot that elapsed on the review screen', () => {
  assert.deepEqual(validate(form,config,now), {});
  assert.ok(validate(form,config,now + 1000).time);
  for (const [field,value] of [['name','  '],['name','a'.repeat(81)],['phone','abc'],['guests',0],['guests',9],
    ['guests',1.5],['date','2027-01-14'],['date','2026-12-00'],['time','18:31']]) {
    assert.ok(validate({ ...form, [field]:value }, config, now)[field]);
  }
  assert.equal(dirty(blank),false);
  assert.equal(dirty({ ...blank, guests:3 }),true);
});

test('C03 unfinished guest form expires after 24 hours, uncertain booking still uses its original key', async () => {
  const storage = memory();
  const local = bookingStore(storage,'customer');
  const savedAt = Date.now() - 86400001;
  await storage.set('customer',JSON.stringify({ form, savedAt }));
  assert.equal(await local.get(),null);
  assert.equal(storage.data.size,0);
  const requestKey = 'same-request-12345';
  await storage.set('customer',JSON.stringify({ form, savedAt, requestKey }));
  assert.deepEqual(await local.get(),{form, requestKey});
  await local.put(null);
  assert.equal(storage.data.size,0);
});

test('C04 guest form skips damaged values and a slow edit cannot resurrect a cleared form', async () => {
  const storage = memory();
  const local = bookingStore(storage,'form');
  for (const text of ['broken', '{}', JSON.stringify({form, requestKey:'?', savedAt:Date.now()})]) {
    await storage.set('form',text);
    assert.equal(await local.get(),null);
  }
  const set = storage.set;
  storage.set = async (...args) => { await delay(12); return set(...args); };
  await Promise.all([local.put({form}), local.put(null)]);
  assert.equal(storage.data.size,0);
});

test('C05 FR-ORD-002 persist portions and independent notes without credentials, contact, image or menu descriptions', () => {
  const value = encode(revise({}, { ...session, reservationCode:'SM-PRIVATE' }, { ...draft, token:'private' }));
  assert.doesNotMatch(value,/token|SM-PRIVATE|description|image|phone|password/i);
  assert.deepEqual(decode(value)[1].draft.portions.map(p=>p.note),['Ít cay','Không hành']);
  assert.equal(decode(value)[1].draft.portions[0].product.price,179000);
});

test('C06 FR-ORD-007 changes and deletion are isolated by dining session, even if a table number is reused', () => {
  const two = revise(entry, second, draft);
  assert.equal(Object.keys(two).length, 2);
  const one = revise(two, session, { portions:[] });
  assert.ok(one[2]);
  assert.equal(one[1],undefined);
  assert.deepEqual(reconcile(two,[{ ...session, openedAt:'2026-12-14T08:30:00.000Z' }]),{});
  assert.deepEqual(reconcile(two,[{ ...session, tableCode:'B09' }]),{});
  assert.deepEqual(reconcile(two,[]),{});
  assert.ok(reconcile(two,[{ ...session,status:'billing' }])[1]);
});

test('C07 ERR-05 persist a pending request but never trust a previous 404 across restarts', () => {
  const pendingEntry = revise(entry, session, { ...draft, pending });
  const saved = decode(encode(pendingEntry));
  assert.deepEqual(saved[1].draft.pending,{ ...pending, mayRetry:false });
  assert.ok(reconcile(saved,[{ ...session, status:'cleaning' }])[1]);
  assert.deepEqual(reconcile(saved,[]),{});
});

test('C08 AC-SRS-012 60 portions and 240 Vietnamese characters per note survive a disk round trip', () => {
  const portions = Array.from({ length:60 }, (_,i)=>({ id:'part-'+i, product, note:'ế'.repeat(240) }));
  const restored = decode(encode(revise({},session,{portions})));
  assert.equal(restored[1].draft.portions.length,60);
  assert.equal(restored[1].draft.portions[59].note,'ế'.repeat(240));
});

test('C09 invalid draft records are quarantined without silently posting or overwriting', async () => {
  const storage = memory();
  const shelf = draftStore(storage,origin,'an');
  const bad = [null, { ...draft,pending:{key:'',version:1} },{ portions:[] },
    { portions:[draft.portions[0],draft.portions[0]] },
    { portions:[{...draft.portions[0],note:'a'.repeat(241)}] },
    { portions:[{...draft.portions[0],product:{...product,price:-1}}] }];
  for (const invalid of bad) {
    const raw = JSON.stringify({version:1, rows:[{ ...entry[1],id:1,draft:invalid }]});
    await storage.set(shelf.key,raw);
    await assert.rejects(shelf.load(),CorruptDraft);
    assert.equal(await storage.get(shelf.key),raw);
  }
});

test('C10 FR-ORD-001 drafts are partitioned by API and waiter', async () => {
  const storage = memory();
  const first = draftStore(storage,origin,'an');
  await first.load();
  await first.save(entry);
  assert.deepEqual(await draftStore(storage,origin,'binh').load(),{});
  assert.deepEqual(await draftStore(storage,origin+'2','an').load(),{});
  assert.ok((await draftStore(storage,origin,'an').load())[1]);
});

test('C11 delayed write, quota failure, retry and stale editor do not replace a newer draft', async () => {
  const storage = memory();
  const first = draftStore(storage,origin,'an');
  const second = draftStore(storage,origin,'an');
  await Promise.all([first.load(),second.load()]);
  const set = storage.set;
  storage.set = async () => { throw Error('storage full'); };
  await assert.rejects(first.save(entry),/storage full/);
  storage.set = async (...args) => { await delay(5); await set(...args); };
  await first.save(entry);
  await assert.rejects(second.save({}),ConcurrentDraft);
  assert.ok((await second.load())[1]);
  await Promise.all([first.save(revise(entry,session,{...draft,pending})),first.save({})]);
  assert.equal(storage.data.size,0);
});

const token = 'a'.repeat(43);
const employee = { id:'demo-waiter', name:'An', role:'waiter' };
const fresh = () => ({ employee, expiresAt:new Date(Date.now()+60000).toISOString() });

test('C12 session recovery checks server role, never restores a password or trusts a cached identity', async () => {
  const storage = memory();
  const key = storageKey('waiter',origin);
  const api = async path => path.endsWith('login') ? { ...fresh(), token } : fresh();
  const first = createAccess(api,storage,key,'tablet');
  await first.login('waiter','test-not-a-stored-password');
  assert.equal(await storage.get(key),token);
  const other = createAccess(api,storage,key,'web');
  await other.restore();
  assert.equal(other.snapshot().auth,null);
  assert.match(other.snapshot().warning,/tablet/);
  first.logout();
});

test('C13 NFR-REL-002 offline start keeps identity hidden, retry revalidates, 401 and logout clear local access', async () => {
  const storage = memory();
  let status = 0;
  await storage.set('access', token);
  const access = createAccess(async () => {
    if (status !== 200) throw { status };
    return fresh();
  },storage,'access','tablet');
  await access.restore();
  assert.equal(access.snapshot().auth,null);
  assert.equal(access.snapshot().retry,true);
  status = 200;
  await access.restore();
  assert.equal(access.snapshot().auth.employee.id,employee.id);
  status = 401;
  await access.resume();
  assert.equal(access.snapshot().auth,null);
  await delay(0);
  assert.equal(storage.data.size,0);
});

test('C14 expired credentials fail closed, stale login result cannot undo logout', async () => {
  const storage = memory();
  await storage.set('key',token);
  const access = createAccess(async () => ({employee,expiresAt:'2001-01-01T00:00:00Z'}), storage, 'key','tablet');
  await access.restore();
  assert.equal(access.snapshot().auth,null);
  const late = createAccess(async () => { await delay(10); return {...fresh(),token}; },storage,'key','tablet');
  const login = late.login('waiter','not-stored');
  late.logout();
  await login;
  assert.equal(late.snapshot().auth,null);
  assert.equal(storage.data.size,0);
});

test('C15 FR-ADM-003 client verifies length, reuse and matching confirmation', () => {
  assert.ok(passwordError('old','brief','brief'));
  assert.ok(passwordError('old','x'.repeat(129),'x'.repeat(129)));
  assert.ok(passwordError('a'.repeat(12),'a'.repeat(12),'a'.repeat(12)));
  assert.ok(passwordError('old','a'.repeat(12),'b'.repeat(12)));
  assert.equal(passwordError('old','a'.repeat(12),'a'.repeat(12)),'');
});
