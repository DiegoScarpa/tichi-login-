import { test } from 'node:test'
import assert from 'node:assert/strict'
import { read, handle } from '../supabase/functions/request/core.js'
const ok = { name: 'Ana', biz: 'Oak\nInsurance', phone: '(801) 555-0100', email: 'ana@oak.com', city: 'Sandy', size: 'Not sure', often: 'Once a week', more: 'Two floors', deal: true }
const fake = (rows, err) => { const log = []; return { log, rpc: async (n, a) => (log.push(a), { data: 'r1', error: err ? { message: err } : null }), from: () => { const q = { select: () => q, is: () => q, gt: () => q, order: () => q, limit: async () => ({ data: rows }), update: v => ({ eq: async (_, id) => log.push(['sent', id]) }) }; return q } } }
const row = { id: 'r1', details: 'x', business: 'Oak', reply_to: null }
test('cleans and checks the form', () => {
  assert.equal(read(ok).business, 'Oak Insurance'); assert.match(read(ok).details, /Offer: 5% off/)
  for (const bad of [null, {}, { ...ok, phone: '555' }, { ...ok, name: ' ' }, { ...ok, email: 'a@b' }, { ...ok, email: 'a@b.com,c@d.com' }]) assert.equal(read(bad), null)
  assert.equal(read({ ...ok, website: 'x' }).spam, true)
})
test('saves, emails, marks as sent', async () => {
  const db = fake([row]); let sent
  assert.deepEqual(await handle(db, ok, 's', 'k', async (u, o) => (sent = JSON.parse(o.body), new Response('{}'))), [200, { saved: true, emailed: true }])
  assert.deepEqual(sent.to, ['tichibusiness@gmail.com']); assert.deepEqual(db.log.at(-1), ['sent', 'r1'])
})
test('still saved when email is off or fails', async () => {
  assert.deepEqual(await handle(fake([row]), ok, 's', ''), [200, { saved: true, emailed: false }])
  assert.deepEqual(await handle(fake([row]), ok, 's', 'k', async () => new Response('no', { status: 403 })), [200, { saved: true, emailed: false }])
})
test('spam is not saved, too many is refused', async () => {
  const db = fake([]); await handle(db, { ...ok, website: 'x' }, 's', 'k'); assert.equal(db.log.length, 0)
  assert.equal((await handle(fake([], 'TOO_MANY'), ok, 's', 'k'))[0], 429)
})
