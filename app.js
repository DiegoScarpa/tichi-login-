import { url, key } from './config.js'
const $ = s => document.querySelector(s)
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const TZ = 'America/Denver', PHONE = '801-970-0238'
const STAGES = ['New', 'Contacted', 'Walkthrough', 'Quote sent', 'Won', 'Lost']
const SOURCES = ['Website', 'Google ad', 'Local Services Ads', 'Phone assistant', 'Phone', 'Google', 'Yelp', 'Referral', 'Visit', 'Email', 'Social media', 'Other']
const fmt = (d, o) => new Date(d).toLocaleString('en-US', { timeZone: TZ, ...o })
const when = d => fmt(d, { weekday: 'long', month: 'long', day: 'numeric' }) + ' at ' + fmt(d, { hour: 'numeric', minute: '2-digit' })
const short = d => fmt(d, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const day = d => d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }) : ''
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ })
// Turns a Salt Lake date and time into the exact moment, also across the clock change
const toISO = local => { let t = Date.parse(local + ':00Z'); for (let i = 0; i < 2; i++) { const s = new Date(t).toLocaleString('sv-SE', { timeZone: TZ }).replace(' ', 'T'); t += Date.parse(local + ':00Z') - Date.parse(s + 'Z') } return new Date(t).toISOString() }
const toLocal = iso => new Date(iso).toLocaleString('sv-SE', { timeZone: TZ }).slice(0, 16).replace(' ', 'T')
const toast = t => { $('#toast').textContent = t; clearTimeout(toast.t); toast.t = setTimeout(() => $('#toast').textContent = '', 4500) }
const badge = s => `<span class="st ${{ New: 'hot', Emergency: 'bad', Won: 'good', Fixed: 'good', Done: 'good', Lost: 'off', Closed: 'off', Cancelled: 'off' }[s] || ''}">${esc(s)}</span>`

// ---- data: the real database, or sample data at /?demo ----
let db, me = { owner: false, client: null }, tab, D = {}, stage = 'Open'
const real = sb => {
  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data }
  return {
    list: async (t, order, asc = true) => ok(await sb.from(t).select('*').order(order, { ascending: asc }).limit(1000)),
    add: async (t, r) => ok(await sb.from(t).insert(r)),
    edit: async (t, id, r) => { const d = ok(await sb.from(t).update(r).eq(t === 'client_notes' ? 'client_id' : 'id', id).select()); if (!d.length) throw new Error('Nothing was saved. Sign in again and retry.') },
    remove: async (t, id) => ok(await sb.from(t).delete().eq('id', id)),
    note: async (id, notes) => ok(await sb.from('client_notes').upsert({ client_id: id, notes })),
    login: async id => { const { data } = await sb.auth.getSession(); const r = await fetch(url + '/functions/v1/client-login', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: key, Authorization: 'Bearer ' + data.session?.access_token }, body: JSON.stringify({ client_id: id }) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'That did not work. Try again.'); return j },
    sb
  }
}
const sample = as => {
  const at = (n, h) => toISO(new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA', { timeZone: TZ }) + `T${h}`), dt = n => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA', { timeZone: TZ })
  let n = 100; const T = {
    clients: [{ id: 'c1', user_id: 'u1', business: 'Sample Insurance Agency', contact: 'Maria', phone: '801-555-0110', email: 'maria@example.com', address: '100 Example St, Murray', schedule: 'Monday and Thursday, 6 PM', active: true }, { id: 'c2', business: 'Example Realty', contact: 'Tom', phone: '801-555-0122', email: 'tom@example.com', address: '200 Sample Ave, Sandy', schedule: 'Friday, 5 PM', active: true }],
    client_notes: [{ client_id: 'c1', notes: 'Alarm panel is behind the front desk.' }],
    visits: [{ id: 'v1', client_id: 'c1', starts_at: at(2, '18:00'), minutes: 120, kind: 'Regular', status: 'Scheduled' }, { id: 'v2', client_id: 'c1', starts_at: at(5, '18:00'), minutes: 120, kind: 'Regular', status: 'Scheduled' }, { id: 'v3', client_id: 'c1', starts_at: at(-2, '18:00'), minutes: 120, kind: 'Regular', status: 'Done', note: 'Dusted the blinds too.' }, { id: 'v4', client_id: 'c2', starts_at: at(3, '17:00'), minutes: 90, kind: 'Regular', status: 'Scheduled' }],
    requests: [{ id: 'r1', client_id: 'c1', visit_id: 'v3', kind: 'Problem', area: 'Break room', details: 'The sink still had coffee stains.', status: 'New', created_at: at(-1, '09:10') }, { id: 'r2', client_id: 'c1', kind: 'Extra cleaning', details: 'Client event next week. Can you do the lobby twice?', wanted_on: dt(6), status: 'Fixed', reply: 'Yes, we added a visit the morning before.', created_at: at(-6, '11:00') }, { id: 'r3', client_id: 'c2', kind: 'Emergency', area: 'Restroom', details: 'A pipe leaked on the floor.', wanted_on: dt(0), status: 'New', created_at: at(0, '00:30') }],
    leads: [{ id: 'l1', business: 'Sample Dental Billing', contact: 'Ann', phone: '801-555-0133', city: 'Draper', source: 'Phone assistant', stage: 'Walkthrough', next_follow_up: dt(1), notes: '3 restrooms, about 4,000 sq ft' }, { id: 'l2', business: 'Example Tax Office', contact: 'Luis', phone: '801-555-0144', city: 'South Jordan', source: 'Website', stage: 'New', next_follow_up: dt(-1) }, { id: 'l3', business: 'Test Title Company', contact: 'Kim', email: 'kim@example.com', city: 'Sandy', source: 'Referral', stage: 'Quote sent', next_follow_up: dt(3), monthly_value: 670 }, { id: 'l4', business: 'Demo Law Office', contact: 'Jo', city: 'Murray', source: 'Visit', stage: 'Contacted', next_follow_up: dt(0) }, { id: 'l5', business: 'Placeholder Bank', city: 'Midvale', source: 'Google', stage: 'Lost' }],
    walkthroughs: [{ id: 'w1', lead_id: 'l1', starts_at: at(1, '10:00'), minutes: 30, address: '300 Sample Rd, Draper', status: 'Booked', booked_by: 'Phone assistant' }],
    calls: [{ id: 'k1', lead_id: 'l1', from_number: '+18015550133', summary: 'Ann wants cleaning twice a week in Draper. Walkthrough booked.', transcript: 'Assistant: Thanks for calling TichiSolution. I am the AI assistant...\nCaller: Hi, we need someone to clean our office...', created_at: at(-1, '15:20') }]
  }
  const see = t => as === 'owner' ? T[t] : ['clients', 'visits', 'requests'].includes(t) ? T[t].filter(r => (t === 'clients' ? r.id : r.client_id) === 'c1') : []
  return {
    list: async (t, o, asc = true) => [...see(t)].sort((a, b) => String(a[o] ?? '').localeCompare(String(b[o] ?? '')) * (asc ? 1 : -1)),
    add: async (t, r) => { T[t].push({ id: 'n' + n++, status: { visits: 'Scheduled', requests: 'New', walkthroughs: 'Booked' }[t], created_at: new Date().toISOString(), ...r }) },
    edit: async (t, id, r) => Object.assign(T[t].find(x => x.id === id), r), remove: async (t, id) => { T[t] = T[t].filter(x => x.id !== id) },
    note: async (id, notes) => { T.client_notes = [{ client_id: id, notes }] }, login: async id => ({ email: T.clients.find(c => c.id === id).email, password: 'SamplePassword' })
  }
}

async function load() {
  const names = me.owner ? [['clients', 'business'], ['client_notes', 'client_id'], ['visits', 'starts_at'], ['requests', 'created_at', false], ['leads', 'next_follow_up'], ['walkthroughs', 'starts_at'], ['calls', 'created_at', false]] : [['clients', 'business'], ['visits', 'starts_at'], ['requests', 'created_at', false]]
  await Promise.all(names.map(async ([t, o, a]) => { D[t] = await db.list(t, o, a) }))
  if (!me.owner) me.client = D.clients[0] || null
}
const act = async (fn, done) => { try { await fn(); await load(); draw(); if (done) toast(done) } catch (e) { toast(e.message || 'That did not work. Try again.'); return false } return true }

// ---- forms in a pop-up ----
const opt = (list, v) => list.map(o => { const [k, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(k)}"${String(k) === String(v ?? '') ? ' selected' : ''}>${esc(l)}</option>` }).join('')
function form(title, fields, save, { button = 'Save', extra = '' } = {}) {
  $('#box-in').innerHTML = `<h2>${esc(title)}</h2><form>${fields.map(([name, label, type, v, o = {}]) => { const c = o.full || type === 'textarea' ? ' class="full"' : '', q = o.req ? ' required' : '', id = 'f-' + name
    return `<label${c} for="${id}">${esc(label)}${type === 'select' ? `<select id="${id}" name="${name}"${q}>${opt(o.list, v)}</select>` : type === 'textarea' ? `<textarea id="${id}" name="${name}" maxlength="2000"${q}>${esc(v)}</textarea>` : `<input id="${id}" name="${name}" type="${type}" value="${esc(v)}"${q}${o.min ? ` min="${o.min}"` : ''}${type === 'number' ? ' step="any"' : ''}>`}</label>` }).join('')}<div class="full row"><button class="btn">${esc(button)}</button><button type="button" class="link" data-close>Cancel</button>${extra}</div></form>`
  const f = $('#box-in form')
  f.onsubmit = async e => { e.preventDefault(); const b = f.querySelector('.btn'); b.disabled = true; const v = Object.fromEntries([...new FormData(f)].map(([k, x]) => [k, x.trim() === '' ? null : x.trim()])); if (await save(v) !== false) $('#box').close(); b.disabled = false }
  if (!$('#box').open) $('#box').showModal()
}
$('#box').addEventListener('click', e => { if (e.target.closest('[data-close]')) $('#box').close() })

// ---- client's side ----
const requestItem = (r, owner) => { const c = owner && D.clients.find(c => c.id === r.client_id), v = D.visits.find(v => v.id === r.visit_id)
  return `<li><div><h3>${r.kind === 'Emergency' ? badge('Emergency') + ' ' : ''}${owner ? esc(c?.business) + ': ' : ''}${r.kind === 'Emergency' ? 'urgent cleaning' : esc(r.kind)}${r.area ? ', ' + esc(r.area) : ''}</h3><p class="meta">Sent ${short(r.created_at)}${v ? `, about the ${short(v.starts_at)} visit` : ''}${r.wanted_on ? `, wanted ${day(r.wanted_on)}` : ''}</p></div>${badge(r.status)}<p class="full">${esc(r.details)}</p>${r.reply ? `<p class="full reply"><strong>TichiSolution:</strong> ${esc(r.reply)}</p>` : ''}${owner ? `<div class="full row"><button class="btn line" data-do="answer" data-id="${r.id}">Answer or update</button><button class="link" data-do="visit" data-client="${r.client_id}" data-kind="${r.kind === 'Problem' ? 'Fix' : r.kind === 'Emergency' ? 'Emergency' : 'Extra'}">Schedule a visit</button></div>` : ''}</li>` }
function clientHome() {
  if (!me.client) return `<h1>Your account isn't linked yet</h1><p style="margin-top:14px">Call or text ${PHONE} and we'll fix it.</p>`
  const now = Date.now(), up = D.visits.filter(v => v.status === 'Scheduled' && Date.parse(v.starts_at) > now - 36e5), past = D.visits.filter(v => v.status === 'Done').reverse().slice(0, 6), n = up[0]
  return `<div class="next"><h1>${n ? 'Your next cleaning' : 'No cleaning scheduled yet'}</h1>${n ? `<div class="when">${when(n.starts_at)}</div>${n.kind !== 'Regular' ? `<p>${esc(n.kind)}</p>` : ''}${n.note ? `<p>${esc(n.note)}</p>` : ''}` : '<p>We will add it here once it is confirmed.</p>'}${me.client.schedule ? `<p class="meta">Your usual schedule: ${esc(me.client.schedule)}</p>` : ''}<div class="row"><button class="btn" data-do="problem">Report a problem</button><button class="btn sun" data-do="urgent">I need urgent cleaning</button><button class="btn line" data-do="ask">Ask for something else</button></div></div>
  ${up.length > 1 ? `<section><h2>After that</h2><ul class="items">${up.slice(1, 6).map(v => `<li><div>${when(v.starts_at)}</div>${v.kind !== 'Regular' ? badge(v.kind) : ''}</li>`).join('')}</ul></section>` : ''}
  <section><h2>Your requests</h2>${D.requests.length ? `<ul class="items">${D.requests.slice(0, 30).map(r => requestItem(r)).join('')}</ul>` : '<p class="empty">Nothing yet. If we miss something, report it and we will fix it.</p>'}</section>
  ${past.length ? `<section><h2>Past cleanings</h2><ul class="items">${past.map(v => `<li><div>${when(v.starts_at)}${v.note ? `<p class="meta">${esc(v.note)}</p>` : ''}</div>${badge('Done')}</li>`).join('')}</ul></section>` : ''}`
}
const send = (r, msg) => act(() => db.add('requests', { client_id: me.client.id, ...r }), msg)
const doIt = {
  problem: () => { const past = D.visits.filter(v => v.status === 'Done').reverse().slice(0, 8); form('What did we miss?', [['visit_id', 'Which cleaning?', 'select', past[0]?.id, { list: [...past.map(v => [v.id, short(v.starts_at)]), ['', 'Not sure']] }], ['area', 'Where?', 'text', '', { req: 1 }], ['details', 'What was wrong?', 'textarea', '', { req: 1 }]], v => send({ kind: 'Problem', ...v }, 'Sent. We will reply here.'), { button: 'Send' }) },
  urgent: () => form('Urgent cleaning', [['area', 'Where?', 'text', ''], ['wanted_on', 'When?', 'date', today(), { min: today(), req: 1 }], ['details', 'What happened?', 'textarea', '', { req: 1 }]], async v => { if (!await send({ kind: 'Emergency', ...v })) return false; $('#box-in').innerHTML = `<h2>We have your request</h2><p>For something urgent, please call too, so we see it right away.</p><div class="row" style="margin-top:20px"><a class="btn sun" href="tel:+18019700238">Call ${PHONE}</a><button class="link" data-close>Close</button></div>`; return false }, { button: 'Send urgent request' }),
  ask: () => form('How can we help?', [['kind', 'What is it about?', 'select', 'Extra cleaning', { list: ['Extra cleaning', 'Change visit', 'Question'] }], ['wanted_on', 'Date, if you have one', 'date', '', { min: today() }], ['details', 'Tell us more', 'textarea', '', { req: 1 }]], v => send(v, 'Sent. We will reply here.'), { button: 'Send' }),
  // ---- owner's side ----
  lead: id => { const l = D.leads.find(x => x.id === id) || { stage: 'New', source: 'Website', next_follow_up: today() }, w = D.walkthroughs.filter(w => w.lead_id === id && w.status === 'Booked')
    form(id ? l.business : 'New lead', [['business', 'Business', 'text', l.business, { req: 1 }], ['contact', 'Contact', 'text', l.contact], ['phone', 'Phone', 'tel', l.phone], ['email', 'Email', 'email', l.email], ['city', 'City', 'text', l.city], ['source', 'Source', 'select', l.source, { list: [...new Set([...SOURCES, l.source])] }], ['stage', 'Stage', 'select', l.stage, { list: STAGES }], ['next_follow_up', 'Next follow-up', 'date', l.next_follow_up], ['monthly_value', 'Monthly price ($)', 'number', l.monthly_value, { min: '0' }], ['notes', 'Notes', 'textarea', l.notes]], v => { if (['Won', 'Lost'].includes(v.stage)) v.next_follow_up = null; return act(() => id ? db.edit('leads', id, v) : db.add('leads', v), 'Lead saved') },
      { extra: id ? `<button type="button" class="link" data-do="walk" data-id="${id}">Book walkthrough</button>${l.stage === 'Won' ? `<button type="button" class="link" data-do="convert" data-id="${id}">Make a client</button>` : ''}<button type="button" class="link danger" data-do="dropLead" data-id="${id}">Delete</button>${w.length ? `<p class="full">Walkthrough: ${when(w[0].starts_at)}</p>` : ''}` : '' }) },
  dropLead: id => { if (confirm('Delete this lead and its walkthroughs? This cannot be undone.')) { $('#box').close(); act(() => db.remove('leads', id), 'Lead deleted') } },
  convert: id => { const l = D.leads.find(x => x.id === id); doIt.client(null, l) },
  walk: id => { const l = D.leads.find(x => x.id === id); form('Walkthrough: ' + l.business, [['at', 'Day and time', 'datetime-local', '', { req: 1 }], ['address', 'Address', 'text', '', { full: 1 }]], v => act(async () => { try { await db.add('walkthroughs', { lead_id: id, starts_at: toISO(v.at), address: v.address }) } catch (e) { throw new Error(/duplicate|unique/.test(e.message) ? 'You already have a walkthrough at that time.' : e.message) } if (['New', 'Contacted'].includes(l.stage)) await db.edit('leads', id, { stage: 'Walkthrough', next_follow_up: v.at.slice(0, 10) }) }, 'Walkthrough booked'), { button: 'Book' }) },
  walkDone: id => act(() => db.edit('walkthroughs', id, { status: 'Done' }), 'Marked as done. Send the quote next.'),
  walkOff: id => { if (confirm('Cancel this walkthrough? The client is not told automatically.')) act(() => db.edit('walkthroughs', id, { status: 'Cancelled' }), 'Walkthrough cancelled') },
  answer: id => { const r = D.requests.find(x => x.id === id); form('Answer', [['status', 'Status', 'select', r.status === 'New' ? 'Working on it' : r.status, { list: ['New', 'Working on it', 'Fixed', 'Closed'], full: 1 }], ['reply', 'Your reply. The client sees this.', 'textarea', r.reply]], v => act(() => db.edit('requests', id, v), 'Saved')) },
  visit: (id, b) => { const v = D.visits.find(x => x.id === id) || { client_id: b?.dataset.client, kind: b?.dataset.kind || 'Regular', minutes: 120, status: 'Scheduled' }
    if (!D.clients.length) return toast('Add a client first.')
    form(id ? 'Change visit' : 'New visit', [['client_id', 'Client', 'select', v.client_id, { list: D.clients.filter(c => c.active || c.id === v.client_id).map(c => [c.id, c.business]) }], ['kind', 'Type', 'select', v.kind, { list: ['Regular', 'Extra', 'Deep clean', 'Emergency', 'Fix'] }], ['at', 'Day and time', 'datetime-local', v.starts_at ? toLocal(v.starts_at) : '', { req: 1 }], ['minutes', 'Minutes', 'number', v.minutes, { req: 1, min: '15' }], id ? ['status', 'Status', 'select', v.status, { list: ['Scheduled', 'Done', 'Cancelled'] }] : ['weeks', 'Repeat every week', 'select', 1, { list: [[1, 'No'], [4, 'For 4 weeks'], [8, 'For 8 weeks'], [12, 'For 12 weeks']] }], ['note', 'Note the client can see', 'textarea', v.note]], ({ at, weeks, ...x }) => act(() => { x.minutes = +x.minutes; if (id) return db.edit('visits', id, { ...x, starts_at: toISO(at) }); return (async () => { const rows = Array.from({ length: +weeks }, (_, i) => { const d = new Date(Date.parse(at.slice(0, 10) + 'T12:00Z') + i * 6048e5).toISOString().slice(0, 10); return { ...x, starts_at: toISO(d + at.slice(10)) } }); if (db.sb) await db.add('visits', rows); else for (const r of rows) await db.add('visits', r) })() }, 'Visit saved')) },
  visitDone: id => act(() => db.edit('visits', id, { status: 'Done' }), 'Marked as done'),
  client: (id, from) => { const c = D.clients.find(x => x.id === id) || (from?.business ? { business: from.business, contact: from.contact, phone: from.phone, email: from.email, active: true } : { active: true }), nt = D.client_notes.find(n => n.client_id === id)?.notes
    form(id ? c.business : 'New client', [['business', 'Business', 'text', c.business, { req: 1 }], ['contact', 'Contact', 'text', c.contact], ['phone', 'Phone', 'tel', c.phone], ['email', c.user_id ? 'Contact email (sign-in stays the same)' : 'Email', 'email', c.email], ['address', 'Address', 'text', c.address, { full: 1 }], ['schedule', 'Usual schedule', 'text', c.schedule], ['active', 'Portal access', 'select', c.active, { list: [['true', 'On'], ['false', 'Off']] }], ...(id ? [['notes', 'Private notes. Only you see these. Do not put alarm codes here.', 'textarea', nt]] : [])], ({ notes, ...v }) => act(async () => { v.active = v.active === 'true'; if (id) { await db.edit('clients', id, v); await db.note(id, notes || '') } else await db.add('clients', v) }, 'Client saved')) },
  login: async id => { const c = D.clients.find(x => x.id === id); if (c.user_id && !confirm('Make a new password? The old one stops working.')) return; try { const r = await db.login(id); await load(); draw(); $('#box-in').innerHTML = `<h2>Sign-in for ${esc(c.business)}</h2><p>Give these to your client. The password is shown only once, and they choose their own when they first sign in.</p><p style="margin:16px 0 6px"><strong>Email:</strong> ${esc(r.email)}</p><p class="pw">${esc(r.password)}</p><div class="row" style="margin-top:20px"><button class="btn" data-close>Done</button></div>`; $('#box').showModal() } catch (e) { toast(e.message) } }
}
const openReq = () => D.requests.filter(r => ['New', 'Working on it'].includes(r.status)), due = () => D.leads.filter(l => !['Won', 'Lost'].includes(l.stage) && l.next_follow_up && l.next_follow_up <= today())
const views = {
  Leads: () => { const n = s => D.leads.filter(l => l.stage === s).length, list = D.leads.filter(l => stage === 'Open' ? !['Won', 'Lost'].includes(l.stage) : stage === 'Follow up now' ? due().includes(l) : l.stage === stage).sort((a, b) => (a.next_follow_up || '9').localeCompare(b.next_follow_up || '9'))
    return `<div class="head"><h1>Leads</h1><button class="btn" data-do="lead">Add lead</button></div><div class="stages">${[['Open', D.leads.length - n('Won') - n('Lost')], ['Follow up now', due().length], ...STAGES.map(s => [s, n(s)])].map(([s, c]) => `<button data-stage="${s}" aria-pressed="${s === stage}">${s} ${c}</button>`).join('')}</div>
    ${list.length ? `<table><thead><tr><th>Business</th><th>Contact</th><th>Source</th><th>Stage</th><th>Next follow-up</th></tr></thead><tbody>${list.map(l => `<tr data-row="${l.id}"><td><button class="link" data-do="lead" data-id="${l.id}">${esc(l.business)}</button><div class="meta">${esc(l.city)}</div></td><td class="wide">${esc([l.contact, l.phone || l.email].filter(Boolean).join(', '))}</td><td>${esc(l.source)}</td><td>${badge(l.stage)}</td><td class="wide ${l.next_follow_up && l.next_follow_up < today() ? 'late' : ''}">${l.next_follow_up ? (l.next_follow_up < today() ? 'Late: ' : l.next_follow_up === today() ? 'Today: ' : '') + day(l.next_follow_up) : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No leads here.</p>'}` },
  Requests: () => { const o = openReq().sort((a, b) => (b.kind === 'Emergency') - (a.kind === 'Emergency')), done = D.requests.filter(r => !o.includes(r)).slice(0, 30)
    return `<h1>Client requests</h1><section><h2>Open</h2>${o.length ? `<ul class="items">${o.map(r => requestItem(r, 1)).join('')}</ul>` : '<p class="empty">Nothing open.</p>'}</section>${done.length ? `<section><h2>Finished</h2><ul class="items">${done.map(r => requestItem(r, 1)).join('')}</ul></section>` : ''}` },
  Schedule: () => { const from = Date.now() - 864e5, w = D.walkthroughs.filter(w => w.status === 'Booked').map(w => ({ ...w, walk: 1 })), v = D.visits.filter(v => v.status === 'Scheduled'), all = [...w, ...v].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at)), late = all.filter(x => Date.parse(x.starts_at) < from), next = all.filter(x => Date.parse(x.starts_at) >= from).slice(0, 60)
    const li = x => { const l = x.walk && D.leads.find(l => l.id === x.lead_id), c = !x.walk && D.clients.find(c => c.id === x.client_id); return `<li><div><h3>${when(x.starts_at)}</h3><p>${x.walk ? 'Walkthrough: ' + esc(l?.business) : esc(c?.business)}</p><p class="meta">${esc(x.walk ? [x.address, l?.contact, l?.phone].filter(Boolean).join(', ') : c?.address)}</p></div>${x.walk ? badge(x.booked_by === 'Phone assistant' ? 'Booked by phone' : 'Walkthrough') : badge(x.kind)}<div class="full row">${x.walk ? `<button class="btn line" data-do="walkDone" data-id="${x.id}">Done</button><button class="link" data-do="lead" data-id="${x.lead_id}">Open lead</button><button class="link danger" data-do="walkOff" data-id="${x.id}">Cancel</button>` : `<button class="btn line" data-do="visitDone" data-id="${x.id}">Done</button><button class="link" data-do="visit" data-id="${x.id}">Change</button>`}</div></li>` }
    return `<div class="head"><h1>Schedule</h1><button class="btn" data-do="visit">Add visit</button></div>${late.length ? `<section><h2>Past. Mark as done or change</h2><ul class="items">${late.map(li).join('')}</ul></section>` : ''}<section><h2>Coming up</h2>${next.length ? `<ul class="items">${next.map(li).join('')}</ul>` : '<p class="empty">Nothing scheduled.</p>'}</section>` },
  Clients: () => `<div class="head"><h1>Clients</h1><button class="btn" data-do="client">Add client</button></div>${D.clients.length ? `<ul class="items">${D.clients.map(c => `<li><div><h3>${esc(c.business)}</h3><p>${esc([c.contact, c.phone].filter(Boolean).join(', '))}</p><p class="meta">${esc([c.schedule, c.address].filter(Boolean).join('. '))}</p></div>${badge(!c.active ? 'Access off' : c.user_id ? 'Can sign in' : 'No sign-in yet')}<div class="full row"><button class="btn line" data-do="client" data-id="${c.id}">Edit</button><button class="link" data-do="login" data-id="${c.id}">${c.user_id ? 'New password' : 'Create sign-in'}</button><button class="link" data-do="visit" data-client="${c.id}">Add visit</button></div></li>`).join('')}</ul>` : '<p class="empty">Add your first client when you win a job.</p>'}`,
  Calls: () => `<h1>Calls</h1><section>${D.calls.length ? `<ul class="items">${D.calls.slice(0, 100).map(c => `<li><div><h3>${esc(D.leads.find(l => l.id === c.lead_id)?.business || c.from_number || 'Unknown caller')}</h3><p class="meta">${short(c.created_at)}${c.from_number ? ', ' + esc(c.from_number) : ''}</p></div>${c.lead_id ? `<button class="link" data-do="lead" data-id="${c.lead_id}">Open lead</button>` : ''}${c.summary ? `<p class="full">${esc(c.summary)}</p>` : ''}${c.transcript ? `<details class="full"><summary>Read the call</summary><pre>${esc(c.transcript)}</pre></details>` : ''}</li>`).join('')}</ul>` : '<p class="empty">Calls answered by the phone assistant show up here.</p>'}</section>`
}
function draw() {
  const nav = $('#tabs'); nav.hidden = !me.owner
  if (me.owner) { tab ||= 'Leads'; const count = { Leads: due().length, Requests: openReq().length }; nav.innerHTML = Object.keys(views).map(t => `<button data-tab="${t}"${t === tab ? ' aria-current="page"' : ''}>${t}${count[t] ? `<b>${count[t]}</b>` : ''}</button>`).join('') }
  $('#main').innerHTML = me.owner ? views[tab]() : clientHome()
  $('#who').textContent = me.owner ? 'Owner' : me.client?.business || ''
}
document.addEventListener('click', e => {
  const b = e.target.closest('button,tr[data-row]'); if (!b) return
  if (b.dataset.tab) { tab = b.dataset.tab; draw(); scrollTo(0, 0) } else if (b.dataset.stage) { stage = b.dataset.stage; draw() } else if (b.dataset.do) doIt[b.dataset.do](b.dataset.id, b); else if (b.dataset.row) doIt.lead(b.dataset.row); else if (b.dataset.demo) startDemo(b.dataset.demo)
})

// ---- signing in ----
function signIn(sb, msg = '') {
  $('#out').hidden = true; $('#tabs').hidden = true; $('#who').textContent = ''
  $('#main').innerHTML = `<div class="login"><h1>Sign in</h1><p style="margin-top:12px">See your next cleaning, ask for help, or tell us what we missed.</p><form><label for="email">Email<input id="email" type="email" autocomplete="username" required></label><label for="pass">Password<input id="pass" type="password" autocomplete="current-password" required></label><p class="err" role="alert">${esc(msg)}</p><button class="btn">Sign in</button></form><p style="margin-top:22px">Forgot your password, or don't have one? Call or text <a href="tel:+18019700238">${PHONE}</a>.</p></div>`
  $('.login form').onsubmit = async e => { e.preventDefault(); const b = e.target.querySelector('.btn'); b.disabled = true; const { error } = await sb.auth.signInWithPassword({ email: $('#email').value.trim(), password: $('#pass').value }); if (error) { $('.err').textContent = /invalid/i.test(error.message) ? "That email and password don't match." : error.message; b.disabled = false } else enter(sb) }
}
function choosePassword(sb) {
  $('#main').innerHTML = `<div class="login"><h1>Choose your password</h1><form><label for="p1">New password, 12 characters or more<input id="p1" type="password" autocomplete="new-password" minlength="12" required></label><label for="p2">Type it again<input id="p2" type="password" autocomplete="new-password" required></label><p class="err" role="alert"></p><button class="btn">Save password</button></form></div>`
  $('.login form').onsubmit = async e => { e.preventDefault(); if ($('#p1').value !== $('#p2').value) return $('.err').textContent = "The two passwords don't match."; const { error } = await sb.auth.updateUser({ password: $('#p1').value, data: { must_change: false } }); if (error) $('.err').textContent = error.message; else enter(sb) }
}
// The owner's private link, used once
function ownerSetup(sb, code) {
  $('#main').innerHTML = `<div class="login"><h1>Create your owner account</h1><p style="margin-top:12px">This link works once. With this account you see all your leads, clients and calls. Clients never see them.</p><form><label for="email">Your email<input id="email" type="email" autocomplete="username" required></label><label for="p1">Password, 12 characters or more<input id="p1" type="password" autocomplete="new-password" minlength="12" maxlength="72" required></label><label for="p2">Type it again<input id="p2" type="password" autocomplete="new-password" required></label><p class="err" role="alert"></p><button class="btn">Create my account</button></form></div>`
  $('.login form').onsubmit = async e => {
    e.preventDefault(); const b = e.target.querySelector('.btn'), email = $('#email').value.trim(), password = $('#p1').value, no = t => { $('.err').textContent = t; b.disabled = false }
    if (password !== $('#p2').value) return no("The two passwords don't match.")
    b.disabled = true; $('.err').textContent = ''
    try {
      const r = await fetch(url + '/functions/v1/owner-setup', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: key }, body: JSON.stringify({ code, email, password }) }), j = await r.json().catch(() => ({}))
      if (!r.ok) return no(j.error || 'That did not work. Try again.')
    } catch { return no('No connection. Check your internet and try again.') }
    history.replaceState(null, '', location.pathname)
    const { error } = await sb.auth.signInWithPassword({ email, password }); error ? signIn(sb, 'Your account is ready. Sign in.') : enter(sb)
  }
}
async function enter(sb) {
  const { data: { user } } = await sb.auth.getUser(); if (!user) return signIn(sb)
  $('#out').hidden = false; $('#out').onclick = async () => { await sb.auth.signOut(); D = {}; me = { owner: false, client: null }; tab = null; signIn(sb) }
  if (user.user_metadata?.must_change) return choosePassword(sb)
  try { db = real(sb); me.owner = !!(await sb.from('owners').select('user_id').maybeSingle()).data; await load(); draw() } catch (e) { $('#main').innerHTML = `<h1>We couldn't load your page</h1><p style="margin-top:12px">Check your internet and refresh. If it keeps happening, call ${PHONE}.</p>` }
}
async function startDemo(as) { $('#demo').hidden = false; tab = null; me = { owner: as === 'owner', client: null }; db = sample(as); await load(); draw() }
const boot = async () => {
  if (new URLSearchParams(location.search).has('demo') || window.PORTAL_DEMO) return startDemo('owner')
  const sb = supabase.createClient(url, key), setup = location.hash.match(/^#setup=([0-9a-f]+)$/)?.[1]
  setup ? ownerSetup(sb, setup) : (await sb.auth.getSession()).data.session ? enter(sb) : signIn(sb)
  setInterval(() => { if (me.owner && db?.sb && !document.hidden && !$('#box').open) load().then(draw).catch(() => {}) }, 60000)
}
// Opening the private link in a tab that already shows this page changes only the end of the address
addEventListener('hashchange', () => { if (location.hash.startsWith('#setup=')) location.reload() })
boot()
