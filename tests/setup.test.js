import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { run } from '../supabase/functions/owner-setup/core.js'
const CODE = 'ab'.repeat(24), good = { code: CODE, email: ' Me@X.co ', password: 'a long password' }
const world = ({ owners = [], expired = false, userError, ownerError } = {}) => {
  const w = { owners: [...owners], links: [{ code_hash: createHash('sha256').update(CODE).digest('hex'), expires_at: expired ? '2020-01-01T00:00:00.000Z' : '2999-01-01T00:00:00.000Z' }], users: [] }
  w.from = t => ({
    select: () => ({ limit: async () => ({ data: w[t] }) }),
    delete: () => {
      const q = { eq: (_, h) => (q.h = h, q), gt: (_, now) => (q.now = now, q), select: () => q, maybeSingle: async () => { const i = w.links.findIndex(l => l.code_hash === q.h && l.expires_at > q.now); return { data: i < 0 ? null : w.links.splice(i, 1)[0] } } }
      return q
    },
    insert: async r => { if (t === 'owners') { if (ownerError) return { error: { message: 'x' } }; w.owners.push(r) } else w.links.push(r); return {} }
  })
  w.auth = { admin: { createUser: async u => userError ? { error: { message: 'Already registered' } } : (w.users.push(u), { data: { user: { id: 'u1' } } }), deleteUser: async () => { w.users.pop() } } }
  return w
}
test('makes the owner once', async () => {
  const w = world(); assert.deepEqual(await run(w, good), [200, { email: 'me@x.co' }])
  assert.deepEqual(w.owners, [{ user_id: 'u1' }]); assert.equal(w.links.length, 0); assert.equal(w.users[0].email_confirm, true)
  assert.equal((await run(w, good))[0], 403)
})
test('refuses a wrong code, an old link, a second owner', async () => {
  for (const c of [undefined, 'x', 'cd'.repeat(24)]) { const w = world(); assert.equal((await run(w, { ...good, code: c }))[0], 403); assert.equal(w.users.length, 0) }
  assert.equal((await run(world({ expired: true }), good))[0], 403); assert.equal((await run(world({ owners: [{ user_id: 'z' }] }), good))[0], 403)
})
test('a weak password or bad email keeps the link', async () => {
  for (const b of [{ password: 'short' }, { password: null }, { email: 'nope' }]) { const w = world(); assert.equal((await run(w, { ...good, ...b }))[0], 400); assert.equal(w.links.length, 1) }
})
test('a failure leaves nothing half done', async () => {
  let w = world({ userError: 1 }); assert.equal((await run(w, good))[0], 400); assert.equal(w.links.length, 1)
  w = world({ ownerError: 1 }); await assert.rejects(run(w, good)); assert.equal(w.users.length, 0); assert.equal(w.links.length, 1)
})
