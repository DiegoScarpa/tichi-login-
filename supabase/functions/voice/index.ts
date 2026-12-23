import { createClient } from 'npm:@supabase/supabase-js@2.121.0'
import { allowed, handle } from './core.js'

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 })
  if (!allowed(Object.fromEntries(req.headers), Deno.env.get('VOICE_SECRET') ?? '')) return new Response(null, { status: 401 })
  try {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
    return Response.json(await handle(db, (await req.json())?.message))
  } catch (e) {
    console.error('voice failed', (e as Error)?.message)
    return Response.json({ error: 'failed' }, { status: 500 })
  }
})
