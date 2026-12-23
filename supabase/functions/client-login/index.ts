import { createClient } from 'npm:@supabase/supabase-js@2.121.0'
import { run } from './core.js'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Cache-Control': 'no-store' }
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: cors })
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const [status, body] = await run(admin, (req.headers.get('authorization') ?? '').replace(/^Bearer /, ''), await req.json().catch(() => ({})))
  return Response.json(body, { status, headers: cors })
})
