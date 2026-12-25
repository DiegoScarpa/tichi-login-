import { test } from 'node:test'
import assert from 'node:assert/strict'
import { read, handle } from '../supabase/functions/request/core.js'
const ok = { name: 'Ana', biz: 'Oak\nInsurance', phone: '(801) 555-0100', email: 'ana@oak.com', city: 'Sandy', size: 'Not sure', often: 'Once a week', more: 'Two floors', deal: true }
const ID = '0a1b2c3d-0000-4000-8000-000000000001'
const fake = (rows, err) => { const log = []; return { log, rpc: async (n, a) => (log.push(a), { data: ID, error: err ? { message: err } : null }), from: () => { const q = { select: () => q, is: () => q, eq: (c, v) => (log.push([c, v]), q), gt: () => q, order: () => q, limit: async () => ({ data: rows }), maybeSingle: async () => ({ data: rows[0] ?? null }), update: () => ({ eq: async (_, id) => log.push(['sent', id]) }) }; return q } } }
const row = { id: ID, details: 'x', business: 'Oak', reply_to: null }
const says = (body, status = 200) => async (u, o) => (says.last = [u, JSON.parse(o.body)], Response.json(body, { status }))
test('cleans and checks the form', () => {
  assert.equal(read(ok).business, 'Oak Insurance'); assert.match(read(ok).details, /Offer: 5% off/)
  for (const bad of [null, {}, { ...ok, phone: '555' }, { ...ok, name: ' ' }, { ...ok, email: 'a@b' }, { ...ok, email: 'a@b.com,c@d.com' }]) assert.equal(read(bad), null)
  assert.equal(read({ ...ok, website: 'x' }).spam, true)
})
test('saves, has the website email, marks as sent', async () => {
  const db = fake([row])
  assert.deepEqual(await handle(db, ok, 's', says({ sent: true })), [200, { saved: true, emailed: true }])
  assert.deepEqual(says.last, ['https://www.tichisolution.com/api/alert', { id: ID }]); assert.deepEqual(db.log.at(-1), ['sent', ID])
})
test('still saved when the email fails', async () => {
  for (const s of [says({ sent: false }, 503), says({}, 404), async () => { throw new Error('down') }, async () => new Response('<html>')]) assert.deepEqual(await handle(fake([row]), ok, 's', s), [200, { saved: true, emailed: false }])
})
test('gives the details only for a real id', async () => {
  assert.deepEqual(await handle(fake([{ ...row, alert_email: 'me@x.co' }]), { alert: ID }, 's'), [200, { ...row, alert_email: 'me@x.co', to: 'me@x.co' }])
  assert.equal((await handle(fake([]), { alert: ID }, 's'))[0], 404); assert.equal((await handle(fake([row]), { alert: "x' or 1=1" }, 's'))[0], 404)
})
test('spam is not saved, too many is refused', async () => {
  const db = fake([]); await handle(db, { ...ok, website: 'x' }, 's'); assert.equal(db.log.length, 0)
  assert.equal((await handle(fake([], 'TOO_MANY'), ok, 's'))[0], 429)
})
