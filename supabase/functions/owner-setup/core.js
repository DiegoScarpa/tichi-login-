// Makes the owner's account from a private link. It works once, and only while there is no owner.
const hash = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('')
const OLD = [403, { error: 'This link was already used, or it is too old. Ask for a new one.' }]

export async function run(admin, body) {
  const code = String(body?.code ?? ''), email = String(body?.email ?? '').trim().toLowerCase(), password = body?.password
  if (!/^[0-9a-f]{48}$/.test(code)) return OLD
  if (!/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(email)) return [400, { error: 'Check your email.' }]
  if (typeof password !== 'string' || password.length < 12 || password.length > 72) return [400, { error: 'Use a password with 12 to 72 characters.' }]
  const code_hash = await hash(code)
  const { data: owners, error: e0 } = await admin.from('owners').select('user_id').limit(1)
  if (e0) throw new Error(e0.message)
  if (owners.length) return OLD
  // Take the link away first, so two clicks can't both use it
  const { data: link, error: e1 } = await admin.from('owner_setup').delete().eq('code_hash', code_hash).gt('expires_at', new Date().toISOString()).select().maybeSingle()
  if (e1) throw new Error(e1.message)
  if (!link) return OLD
  const giveBack = () => admin.from('owner_setup').insert(link)
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) { await giveBack(); return [400, { error: error.message }] }
  const { error: e2 } = await admin.from('owners').insert({ user_id: data.user.id })
  if (e2) { await admin.auth.admin.deleteUser(data.user.id); await giveBack(); throw new Error(e2.message) }
  return [200, { email }]
}
