// The phone assistant (Vapi) calls this to offer times, book walkthroughs, take messages and save each call.
import { timingSafeEqual, createHash } from 'node:crypto'

const hash = s => createHash('sha256').update(String(s)).digest()
export const allowed = (headers, secret) => {
  if (!secret || secret.length < 20) return false
  const sent = headers['x-vapi-secret'] || String(headers.authorization || '').replace(/^Bearer /, '')
  return timingSafeEqual(hash(sent), hash(secret))
}
export const say = iso => new Date(iso).toLocaleString('en-US', { timeZone: 'America/Denver', weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const text = (v, max = 300) => (v == null ? '' : String(v).slice(0, max).trim())

export async function tool(db, name, a, caller) {
  const phone = text(a.phone, 40) || caller || ''
  const notes = [text(a.reason, 600), a.office_size && `Size: ${text(a.office_size)}`, a.how_often && `How often: ${text(a.how_often)}`, a.urgent && 'URGENT', a.email && `Email: ${text(a.email)}`].filter(Boolean).join('\n')
  if (name === 'get_walkthrough_times') {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(a.from_day || '') ? a.from_day : null
    const { data, error } = await db.rpc('walkthrough_times', { how_many: 6, from_day: day })
    if (error) throw error
    if (!data.length) return 'No open times. Take a message instead.'
    return 'Offer two of these. Pass the exact code to book. ' + data.map(t => `${say(t.starts_at)} (code ${new Date(t.starts_at).toISOString()})`).join('; ')
  }
  if (name === 'book_walkthrough') {
    const when = new Date(a.code)
    if (isNaN(when)) return 'That code is not valid. Call get_walkthrough_times and use an exact code.'
    if (!phone || !text(a.contact) || !text(a.address)) return 'Not booked. Ask for the missing name, phone number or office address first.'
    const { error } = await db.rpc('book_walkthrough', { p_starts_at: when.toISOString(), p_business: text(a.business), p_contact: text(a.contact), p_phone: phone, p_city: text(a.city), p_address: text(a.address), p_notes: notes })
    if (error?.message?.includes('TIME_TAKEN')) return 'Not booked. That time is no longer open. Call get_walkthrough_times and offer another.'
    if (error) throw error
    return `Booked for ${say(when)}. Repeat the day, time and address to the caller.`
  }
  if (name === 'take_message') {
    if (!phone) return 'Not saved. Ask for a phone number first.'
    const { error } = await db.rpc('save_phone_lead', { p_business: text(a.business), p_contact: text(a.contact), p_phone: phone, p_city: text(a.city), p_notes: notes || 'Asked for a call back' })
    if (error) throw error
    return 'Message saved. Diego will see it.'
  }
  return 'Unknown tool.'
}

export async function handle(db, message) {
  const caller = message?.customer?.number || message?.call?.customer?.number
  if (message?.type === 'tool-calls') {
    const results = []
    for (const c of message.toolCallList || []) {
      const fn = c.function || c
      let args = fn.arguments ?? fn.parameters ?? {}
      let result
      try { if (typeof args === 'string') args = JSON.parse(args || '{}'); result = await tool(db, fn.name, args, caller) }
      catch (e) { console.error('voice tool failed', fn.name, e?.message); result = 'This did not work and nothing was saved. Apologize, and ask the caller to text 801-970-0238.' }
      results.push({ name: fn.name, toolCallId: c.id, result: result.replace(/\n/g, ' ') })
    }
    return { results }
  }
  if (message?.type === 'end-of-call-report') {
    const digits = String(caller || '').replace(/\D/g, '').slice(-10)
    let lead_id = null
    if (digits.length === 10) {
      const { data } = await db.from('leads').select('id,phone').eq('source', 'Phone assistant').order('updated_at', { ascending: false }).limit(200)
      lead_id = data?.find(l => String(l.phone || '').replace(/\D/g, '').slice(-10) === digits)?.id ?? null
    }
    const { error } = await db.from('calls').upsert({ call_id: message.call?.id, lead_id, from_number: caller, summary: text(message.analysis?.summary, 4000) || null, transcript: text(message.artifact?.transcript, 60000) || null, ended_reason: text(message.endedReason) }, { onConflict: 'call_id' })
    if (error) throw error
  }
  return {}
}
