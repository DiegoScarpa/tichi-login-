# TichiSolution portal

Clients sign in to see their next cleaning, report a problem and ask for urgent or extra cleaning. The owner signs in on the same page and also sees leads, all requests, the schedule, clients and phone calls.

Add `?demo` to the address to see it with made-up data.

## Parts

- `index.html`, `app.js`, `app.css`: the website. There is nothing to build.
- `config.js`: the public address and public key of the database
- `supabase/schema.sql`: the tables, and the rules for who sees what
- `supabase/functions/client-login`: lets the owner make client sign-ins
- `supabase/functions/voice`: used by the phone assistant to offer times, book walkthroughs and save calls
- `supabase/web-requests.sql` and `supabase/functions/request`: save the form on tichisolution.com as a lead and email the owner
- `tests/`: `npm test` checks the server code. `tests/access.sql` checks the access rules on an empty Postgres database: `psql -f tests/access.sql`

## First-time setup

1. Supabase, Authentication, Users: add your own user with a strong password and confirm the email.
2. Supabase, SQL Editor: run `supabase/make-me-owner.sql` with your email.
3. Supabase, Authentication, Sign In / Providers: turn off "Allow new users to sign up".
4. Supabase, Edge Functions, Secrets: add `VOICE_SECRET`, a long random text (20 characters or more).
5. Vapi, Integrations, Server Configuration: add a Bearer Token credential with the same text, and attach it to the three tools and the assistant.
6. Email alerts: make a Resend API key with sending access only, and add it to the website's Vercel project as `RESEND_API_KEY`. The website sends the email (`api/alert.mjs` in the website repository).

Never put secret keys, passwords or alarm codes in this repository.
