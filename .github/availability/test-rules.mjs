// Run with firebase emulators:exec --project demo-alexandra-admin --only auth,database "node test-rules.mjs".
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const project = 'demo-alexandra-admin';
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const dbHost = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
for (const host of [authHost, dbHost]) assert.match(host || '', /^(127\.0\.0\.1|localhost):\d+$/);
const emailApi = 'http://' + authHost + '/identitytoolkit.googleapis.com/v1/accounts';
async function createUser() {
  const res = await fetch(emailApi + ':signUp?key=test', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: randomUUID() + '@example.test', password: randomUUID(), returnSecureToken: true }) });
  assert.equal(res.status, 200);
  return res.json();
}
function db(path, method = 'GET', body, token) {
  const url = new URL('http://' + dbHost + '/' + path + '.json');
  url.searchParams.set('ns', project + '-default-rtdb');
  if (token && token !== 'owner') url.searchParams.set('auth', token);
  return fetch(url, { method, headers: { 'Content-Type': 'application/json', ...(token === 'owner' ? { Authorization: 'Bearer owner' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body) });
}
const testId = 'local-' + randomUUID();
const path = 'units/' + testId;
const initial = { status: 'available', revision: 1, updatedAt: 1 };
const change = { status: 'reserved', revision: 2, updatedAt: { '.sv': 'timestamp' } };
const editor = await createUser();
const reader = await createUser();
assert.equal((await db(path, 'PUT', initial, 'owner')).status, 200);
assert.equal((await db('editors/'+editor.localId, 'PUT', true, 'owner')).status, 200);
assert.equal((await db(path)).status, 200);
assert.equal((await db('editors')).status, 401);
assert.equal((await db('editors/'+reader.localId, 'PUT', true, reader.idToken)).status, 401);
assert.equal((await db(path, 'PUT', change)).status, 401);
assert.equal((await db(path, 'PUT', change, reader.idToken)).status, 401);
for (const invalid of [{...change,status:'other'}, {...change,price:1}, {...change,revision:7}, {...change,updatedAt:2}]) {
  assert.equal((await db(path, 'PUT', invalid, editor.idToken)).status, 401);
}
assert.equal((await db(path, 'DELETE', undefined, editor.idToken)).status, 401);
assert.equal((await db('units/missing-'+testId, 'PUT', change, editor.idToken)).status, 401);
const simultaneous = await Promise.all(['reserved','sold'].map(status => db(path,'PUT',{...change,status},editor.idToken)));
assert.deepEqual(simultaneous.map(r=>r.status).sort(),[200,401]);
const committed = await (await db(path)).json();
assert.equal(committed.revision,2); assert.ok(committed.updatedAt>1);
assert.equal((await db(path, 'PUT', {status:'available',revision:3,updatedAt:{'.sv':'timestamp'}}, editor.idToken)).status,200);
const statusChange = (status, revision) => ({status, revision, updatedAt:{'.sv':'timestamp'}});
assert.equal((await db(path, 'PUT', statusChange('in_negotiation',4), editor.idToken)).status,200);
assert.equal((await (await db(path)).json()).status, 'in_negotiation');
assert.equal((await db(path, 'PUT', statusChange('reserved',5), editor.idToken)).status,200);
assert.equal((await db(path, 'PUT', statusChange('available',6), editor.idToken)).status,200);
const parkingPath = 'parking/' + testId;
assert.equal((await db(parkingPath,'PUT',initial,'owner')).status,200);
assert.equal((await db(parkingPath,'PUT',statusChange('in_negotiation',2))).status,401);
assert.equal((await db(parkingPath,'PUT',statusChange('in_negotiation',2),reader.idToken)).status,401);
assert.equal((await db(parkingPath,'PUT',statusChange('in_negotiation',2),editor.idToken)).status,200);
assert.equal((await (await db(parkingPath)).json()).status,'in_negotiation');
assert.equal((await db(parkingPath,'PUT',statusChange('reserved',2),editor.idToken)).status,401);
assert.equal((await db(parkingPath,'PUT',statusChange('invalid',3),editor.idToken)).status,401);
assert.equal((await db(parkingPath,'PUT',statusChange('reserved',3),editor.idToken)).status,200);
assert.equal((await db(parkingPath,'PUT',statusChange('sold',4),editor.idToken)).status,200);
assert.equal((await db(parkingPath,'PUT',statusChange('available',5),editor.idToken)).status,200);
await db(parkingPath,'DELETE',undefined,'owner');
await db(path,'DELETE',undefined,'owner');
console.log('Rules verified: authorized change, public read, role isolation, approved states, server time and concurrent revision.');
