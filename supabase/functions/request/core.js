// Checks the website form, saves it, then emails the owner.
export const SITES = ['https://www.tichisolution.com', 'https://tichisolution.com']
const OWNER = 'tichibusiness@gmail.com'
const line = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n)

export function read(b) {
  if (!b || typeof b !== 'object') return null
  if (line(b.website, 50)) return { spam: true } // hidden box that only bots fill in
  const r = { name: line(b.name, 100), business: line(b.biz, 150), phone: line(b.phone, 40), email: line(b.email, 150), city: line(b.city, 60), size: line(b.size, 60), often: line(b.often, 60), more: String(b.more ?? '').trim().slice(0, 1500), deal: b.deal === true }
  const digits = r.phone.replace(/\D/g, '')
  if (!r.name || !r.business || !r.city || digits.length < 10 || digits.length > 15) return null
  if (r.email && !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(r.email)) return null
  r.notes = [`Size: ${r.size || 'Not sure'}`, `How often: ${r.often || 'Not sure'}`, r.deal && 'Offer: 5% off first month', r.more && `Notes: ${r.more}`].filter(Boolean).join('\n')
  r.details = [`Name: ${r.name}`, `Business: ${r.business}`, `Phone: ${r.phone}`, r.email && `Email: ${r.email}`, `City: ${r.city}`, r.notes].filter(Boolean).join('\n')
  return r
}

export async function email(row, key, send = fetch) {
  if (!key) return false
  try {
    const r = await send('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(6000),
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', 'idempotency-key': row.id },
      body: JSON.stringify({ from: 'TichiSolution website <onboarding@resend.dev>', to: [OWNER], ...(row.reply_to && { reply_to: row.reply_to }), subject: `New walkthrough request: ${row.business}`, text: `Someone asked for a free walkthrough on tichisolution.com.\n\n${row.details}\n\nThis request is saved in your leads.` })
    })
    if (!r.ok) console.error('email failed', r.status, (await r.text()).slice(0, 300))
    return r.ok
  } catch (e) { console.error('email failed', e?.message); return false }
}

export async function handle(db, body, sender, key, send) {
  const r = read(body)
  if (!r) return [400, { error: 'Check your name, business, phone and city.' }]
  if (r.spam) return [200, { saved: true, emailed: true }]
  const { data: id, error } = await db.rpc('save_web_request', { p_sender: sender, p_name: r.name, p_business: r.business, p_phone: r.phone, p_email: r.email || null, p_city: r.city, p_notes: r.notes, p_details: r.details })
  if (error) { if (/TOO_MANY/.test(error.message)) return [429, { error: 'Too many requests.' }]; throw new Error(error.message) }
  // This request, plus any recent ones whose email did not go out
  const { data: rows } = await db.from('web_requests').select('id,details,reply_to,business').is('emailed_at', null).gt('created_at', new Date(Date.now() - 20 * 36e5).toISOString()).order('created_at', { ascending: false }).limit(5)
  let failed = false
  for (const row of rows ?? []) {
    if (await email(row, key, send)) await db.from('web_requests').update({ emailed_at: new Date().toISOString() }).eq('id', row.id)
    else { failed = true; break }
  }
  return [200, { saved: true, emailed: !!rows && !(failed && rows.some(x => x.id === id)) }]
}
