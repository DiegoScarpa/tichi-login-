-- Run after you create your own user in Supabase > Authentication > Users.
-- Replace the email with the one you sign in with.
insert into owners (user_id) select id from auth.users where email = 'YOUR-EMAIL-HERE' returning user_id;
