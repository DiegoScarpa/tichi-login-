import { createClient } from 'npm:@supabase/supabase-js@2.121.0'
import { run } from './core.js'

const cors = { 'Access-Control-Allow-Origin': 'https://www.tichisolution.com', 'Access-Control-Allow-Headers': 'apikey, content-type', 'Cache-Control': 'no-store' }
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: cors })
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
    const [status, body] = await run(admin, await req.json().catch(() => ({})))
    return Response.json(body, { status, headers: cors })
  } catch (e) {
    console.error('owner setup failed', (e as Error)?.message)
    return Response.json({ error: 'That did not work. Try again.' }, { status: 500, headers: cors })
  }
})
