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
- `supabase/owner-setup.sql` and `supabase/functions/owner-setup`: make the owner's account from a one-time link
- `tests/`: `npm test` checks the server code. `tests/access.sql` checks the access rules on an empty Postgres database: `psql -f tests/access.sql`

## Where it runs

The portal is live at https://www.tichisolution.com/portal. After a change here, run `python3 tools/sync_portal.py ../tichi-login-` in the website repository, then commit and push that one.

## First-time setup

1. Run `supabase/schema.sql`, `supabase/web-requests.sql` and `supabase/owner-setup.sql` on the database, and deploy the functions.
2. The owner opens a private link, `/portal#setup=CODE`, and chooses a password. Only a SHA-256 hash of the code is saved, in `owner_setup`. The link works once and only while there is no owner.
3. Supabase, Authentication, Sign In / Providers: turn off "Allow new users to sign up".
4. Email alerts: make a Resend API key with sending access only, and add it to the website's Vercel project as `RESEND_API_KEY`. The website sends the email (`api/alert.mjs` in the website repository).
5. Phone assistant: add `VOICE_SECRET` in Supabase, a long random text (20 characters or more). In Vapi, add a Bearer Token credential with the same text, and attach it to the three tools and the assistant.

Never put secret keys, passwords or alarm codes in this repository.
