import { createClient } from 'npm:@supabase/supabase-js@2.121.0'
import { SITES, handle } from './core.js'

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin') ?? ''
  const headers = { 'access-control-allow-origin': SITES.includes(origin) ? origin : SITES[0], 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST', vary: 'origin' }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return new Response(null, { status: 405, headers })
  try {
    const raw = await req.text()
    if (raw.length > 8000) return Response.json({ error: 'Too long.' }, { status: 413, headers })
    let body; try { body = JSON.parse(raw) } catch { return Response.json({ error: 'Not valid.' }, { status: 400, headers }) }
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim()
    const sender = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key + ip)))].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('')
    const db = createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false } })
    const [status, out] = await handle(db, body, sender, Deno.env.get('RESEND_API_KEY') ?? '')
    return Response.json(out, { status, headers })
  } catch (e) {
    console.error('request failed', (e as Error)?.message)
    return Response.json({ error: 'failed' }, { status: 500, headers })
  }
})
