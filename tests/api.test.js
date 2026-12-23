import test from 'node:test'; import assert from 'node:assert/strict'
import { allowed, handle, say } from '../supabase/functions/voice/core.js'
import { run, newPassword } from '../supabase/functions/client-login/core.js'
const S = 'x'.repeat(24)
test('phone assistant needs the secret', () => {
  assert.equal(allowed({}, S), false); assert.equal(allowed({ authorization: 'Bearer nope' }, S), false)
  assert.equal(allowed({ authorization: 'Bearer ' + S }, S), true); assert.equal(allowed({ 'x-vapi-secret': S }, S), true)
  assert.equal(allowed({ authorization: 'Bearer ' }, ''), false)
})
const db = (rpc) => ({ log: [], rpc(n, a) { this.log.push([n, a]); return Promise.resolve(rpc(n, a)) } })
const msg = (name, args) => ({ type: 'tool-calls', customer: { number: '+18015550100' }, toolCallList: [{ id: 'c1', type: 'function', function: { name, arguments: args } }] })
test('offers Denver times with codes', async () => {
  const r = await handle(db(() => ({ data: [{ starts_at: '2027-01-04T16:00:00+00:00' }] })), msg('get_walkthrough_times', {}))
  assert.match(r.results[0].result, /Monday, January 4.*9:00.*2027-01-04T16:00:00.000Z/); assert.equal(r.results[0].toolCallId, 'c1')
})
test('books with caller number, and string arguments work', async () => {
  const d = db(() => ({})); const r = await handle(d, msg('book_walkthrough', JSON.stringify({ code: '2027-01-04T16:00:00.000Z', contact: 'Ann', address: '1 Main' })))
  assert.match(r.results[0].result, /^Booked for Monday/); assert.equal(d.log[0][1].p_phone, '+18015550100')
})
test('never says booked when it was not', async () => {
  for (const [args, reply] of [[{ code: 'tomorrow' }, {}], [{ code: '2027-01-04T16:00:00Z', contact: 'Ann' }, {}], [{ code: '2027-01-04T16:00:00Z', contact: 'A', address: 'x' }, { error: { message: 'TIME_TAKEN' } }], [{ code: '2027-01-04T16:00:00Z', contact: 'A', address: 'x' }, { error: { message: 'db down' } }]])
    assert.doesNotMatch((await handle(db(() => reply), msg('book_walkthrough', args))).results[0].result, /^Booked/)
})
const admin = (user, owner, client) => ({ calls: [], auth: { getUser: async () => ({ data: { user } }), admin: { createUser: async a => (admin.made = a, { data: { user: { id: 'n' } } }), updateUserById: async () => ({}) } },
  from: t => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: t === 'owners' ? owner : client }) }) }), update: () => ({ eq: async () => ({}) }) }) })
test('only the owner can make client sign-ins', async () => {
  assert.equal((await run(admin(null), 't', {}))[0], 401)
  assert.equal((await run(admin({ id: 'c' }, null), 't', { client_id: '1' }))[0], 403)
  const [s, o] = await run(admin({ id: 'o' }, { user_id: 'o' }, { id: '1', email: 'a@b.c' }), 't', { client_id: '1' })
  assert.equal(s, 200); assert.equal(o.password.length, 14); assert.equal(admin.made.user_metadata.must_change, true)
  assert.notEqual(newPassword(), newPassword())
})
