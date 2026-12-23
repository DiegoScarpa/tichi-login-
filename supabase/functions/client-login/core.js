// Owner only: creates a client's sign-in, or gives them a new password.
import { randomInt } from 'node:crypto'

const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const newPassword = () => Array.from({ length: 14 }, () => letters[randomInt(letters.length)]).join('')

export async function run(admin, token, body) {
  const { data: who } = await admin.auth.getUser(token || '')
  if (!who?.user) return [401, { error: 'Sign in again.' }]
  const { data: owner } = await admin.from('owners').select('user_id').eq('user_id', who.user.id).maybeSingle()
  if (!owner) return [403, { error: 'Only the owner can do this.' }]
  const { data: client } = await admin.from('clients').select('id,user_id,email,business').eq('id', String(body?.client_id || '')).maybeSingle()
  if (!client) return [404, { error: 'Client not found.' }]
  const password = newPassword()
  const user_metadata = { must_change: true }
  let email = client.email
  if (client.user_id) {
    const { data, error } = await admin.auth.admin.updateUserById(client.user_id, { password, user_metadata })
    if (error) return [400, { error: error.message }]
    email = data?.user?.email ?? email
  } else {
    if (!client.email) return [400, { error: 'Add an email for this client first.' }]
    const { data, error } = await admin.auth.admin.createUser({ email: client.email, password, email_confirm: true, user_metadata })
    if (error) return [400, { error: error.message }]
    const { error: e2 } = await admin.from('clients').update({ user_id: data.user.id }).eq('id', client.id)
    if (e2) { await admin.auth.admin.deleteUser(data.user.id); return [500, { error: 'Could not save. Try again.' }] }
  }
  return [200, { email, password }]
}
