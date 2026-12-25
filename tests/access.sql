\set ON_ERROR_STOP on
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create table auth.users(id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid',true),'')::uuid $$;
grant usage on schema auth, public to anon, authenticated, service_role; grant execute on function auth.uid() to anon, authenticated, service_role;
\i supabase/schema.sql
\i supabase/web-requests.sql
\i supabase/owner-setup.sql
insert into auth.users values ('00000000-0000-0000-0000-00000000000a','owner@x'),('00000000-0000-0000-0000-000000000001','a@x'),('00000000-0000-0000-0000-000000000002','b@x'),('00000000-0000-0000-0000-000000000009','stranger@x');
insert into owners values ('00000000-0000-0000-0000-00000000000a');
insert into clients(id,user_id,business) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','A'),('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000002','B');
insert into client_notes values ('10000000-0000-0000-0000-000000000001','secret');
insert into visits(id,client_id,starts_at) values ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',now()+interval '1 day'),('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002',now()+interval '1 day');
insert into requests(client_id,kind,details) values ('10000000-0000-0000-0000-000000000002','Problem','B private');
insert into leads(business) values ('Lead 1'); insert into calls(call_id) values ('c1');
create function t(name text, ok boolean) returns void language plpgsql as $$ begin if ok is not true then raise exception 'FAIL %', name; end if; raise notice 'ok   %', name; end $$;
create function denied(name text, q text) returns void language plpgsql as $$ declare n int; begin
  begin execute q; get diagnostics n = row_count; exception when others then raise notice 'ok   % (blocked: %)', name, sqlerrm; return; end;
  if n > 0 then raise exception 'FAIL %', name; end if; raise notice 'ok   % (0 rows)', name; end $$;
grant execute on function t(text,boolean), denied(text,text) to anon, authenticated, service_role;
\echo == client A
set role authenticated; set app.uid='00000000-0000-0000-0000-000000000001';
select t('A sees only itself', (select array_agg(business) from clients)=array['A']);
select t('A sees only own visits', (select count(*) from visits)=1);
select t('A sees no requests of B', (select count(*) from requests)=0);
select t('A sees no leads, calls, walkthroughs, notes, settings, owners', (select count(*) from leads)+(select count(*) from calls)+(select count(*) from walkthroughs)+(select count(*) from client_notes)+(select count(*) from settings)+(select count(*) from owners)=0);
insert into requests(client_id,visit_id,kind,area,details) values ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','Problem','Kitchen','Sink missed');
select t('A can report a problem', (select count(*) from requests)=1);
select denied('A writes as B', $$insert into requests(client_id,kind,details) values ('10000000-0000-0000-0000-000000000002','Problem','x')$$);
select denied('A links B visit', $$insert into requests(client_id,visit_id,kind,details) values ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','Problem','x')$$);
select denied('A marks own request fixed', $$update requests set status='Fixed'$$);
select denied('A forges a reply', $$insert into requests(client_id,kind,details,reply) values ('10000000-0000-0000-0000-000000000001','Question','x','hi')$$);
select denied('A changes visits', $$update visits set status='Cancelled'$$);
select denied('A takes over client B', $$update clients set user_id=auth.uid()$$);
select denied('A makes self owner', $$insert into owners values (auth.uid())$$);
select denied('A adds lead', $$insert into leads(business) values ('x')$$);
select denied('A books', $$select book_walkthrough(now(),'x','x','x','x','x','x')$$);
select denied('A lists times', $$select * from walkthrough_times()$$);
do $$ begin for i in 1..19 loop insert into requests(client_id,kind,details) values ('10000000-0000-0000-0000-000000000001','Question','q'); end loop; end $$;
select denied('A 21st request in a day', $$insert into requests(client_id,kind,details) values ('10000000-0000-0000-0000-000000000001','Question','q')$$);
\echo == signed in but not linked
set app.uid='00000000-0000-0000-0000-000000000009';
select t('stranger sees nothing', (select count(*) from clients)+(select count(*) from visits)+(select count(*) from requests)+(select count(*) from leads)=0);
select denied('stranger sends request', $$insert into requests(client_id,kind,details) values ('10000000-0000-0000-0000-000000000002','Question','x')$$);
\echo == not signed in
reset role; set role anon; set app.uid='';
select denied('visitor reads leads', 'select * from leads'); select denied('visitor reads clients','select * from clients'); select denied('visitor lists times','select * from walkthrough_times()');
\echo == owner
reset role; set role authenticated; set app.uid='00000000-0000-0000-0000-00000000000a';
select t('owner sees all', (select count(*) from clients)=2 and (select count(*) from leads)=1 and (select count(*) from requests)=21 and is_owner());
update requests set status='Fixed', reply='Done' where details='Sink missed'; insert into leads(business,stage) values ('New one','Quote sent'); update settings set notice_hours=18;
\echo == deactivated client
update clients set active=false where business='B'; set app.uid='00000000-0000-0000-0000-000000000002';
select t('inactive client sees nothing', (select count(*) from visits)=0 and (select count(*) from requests)=0);
\echo == phone assistant server
reset role; set role service_role;
select t('six times, Mon-Sat, 9 to 4, after notice', count(*)=6 and bool_and(extract(isodow from s at time zone 'America/Denver')<7 and (s at time zone 'America/Denver')::time between '09:00' and '16:00' and s>now()+interval '18 hours')) from (select starts_at s from walkthrough_times()) q;
select set_config('app.slot',(select min(starts_at)::text from walkthrough_times()),false);
select book_walkthrough(current_setting('app.slot')::timestamptz,'Acme','Ann','(801) 555-0100','Murray','1 Main','3 restrooms');
select t('booking saved lead', (select stage='Walkthrough' and source='Phone assistant' from leads where business='Acme'));
select t('booked time is gone', not exists(select 1 from walkthrough_times() where starts_at=current_setting('app.slot')::timestamptz));
select denied('double booking', $$select book_walkthrough(current_setting('app.slot')::timestamptz,'Z','Z','1','','','')$$);
select denied('booking at 3 am', $$select book_walkthrough(date_trunc('day',now())+interval '5 days 10 hours','Z','Z','1','','','')$$);
select save_phone_lead('Acme again',null,'+18015550100',null,'called back');
select t('same phone updates, not duplicates', (select count(*) from leads where phone like '%555-0100')=1 and (select notes like '%called back' from leads where business='Acme'));
\echo == website form server
select save_web_request('s1','Ana','Oak Insurance','801-555-0199','ana@oak.com','Sandy','Size: Not sure','d1');
select t('form saved a lead', (select source='Website' and stage='New' and next_follow_up is not null from leads where business='Oak Insurance'));
select save_web_request('s1','Ana','Oak Insurance','801-555-0199','ana@oak.com','Sandy','Size: Not sure','d1');
select t('double click counts once', (select count(*) from web_requests)=1);
select save_web_request('s1','Ana','Oak','(801) 555-0199',null,'Sandy','again','d2');
select t('same phone, one lead', (select count(*) from leads where phone='801-555-0199')=1 and (select notes like '%again' from leads where phone='801-555-0199'));
do $$ begin for i in 3..5 loop perform public.save_web_request('s1','Ana','Oak','801-555-0199',null,'Sandy','x','d'||i); end loop; end $$;
select denied('sixth in an hour', $$select save_web_request('s1','Ana','Oak','801-555-0199',null,'Sandy','x','d6')$$);
reset role; set role anon;
select denied('visitor reads web requests','select * from web_requests');
select denied('visitor reads setup links','select * from owner_setup');
select denied('visitor adds a setup link',$$insert into owner_setup(code_hash) values ('x')$$);
select denied('visitor calls the save function', $$select save_web_request('s','a','b','8015550100',null,'c','n','d')$$);
reset role; set role authenticated; set app.uid='00000000-0000-0000-0000-000000000001';
select t('client sees no web requests', (select count(*) from web_requests)=0);
select denied('client adds a setup link',$$insert into owner_setup(code_hash) values ('x')$$);
\echo ALL PASSED
