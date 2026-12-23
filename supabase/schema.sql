-- TichiSolution portal: run once in Supabase > SQL Editor on a new project.
-- Who sees what is enforced here, by the database, not only by the website.

create type lead_stage as enum ('New','Contacted','Walkthrough','Quote sent','Won','Lost');

create table owners (user_id uuid primary key references auth.users(id) on delete cascade);

create table clients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete set null,
  business text not null check (length(business) between 1 and 200),
  contact text, phone text, email text, address text, schedule text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table client_notes (              -- private notes, never shown to clients
  client_id uuid primary key references clients(id) on delete cascade,
  notes text not null default ''
);
create table visits (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  starts_at timestamptz not null,
  minutes int not null default 120 check (minutes between 15 and 1440),
  kind text not null default 'Regular' check (kind in ('Regular','Extra','Deep clean','Emergency','Fix')),
  status text not null default 'Scheduled' check (status in ('Scheduled','Done','Cancelled')),
  note text,
  created_at timestamptz not null default now()
);
create index on visits (client_id, starts_at);

create table requests (                  -- problems, extra cleanings, questions
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  visit_id uuid references visits(id) on delete set null,
  kind text not null check (kind in ('Problem','Emergency','Extra cleaning','Change visit','Question')),
  area text check (length(area) <= 120),
  details text not null check (length(details) between 1 and 2000),
  wanted_on date,
  status text not null default 'New' check (status in ('New','Working on it','Fixed','Closed')),
  reply text check (length(reply) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on requests (client_id, created_at desc);

create table leads (
  id uuid primary key default gen_random_uuid(),
  business text not null check (length(business) between 1 and 200),
  contact text, phone text, email text, city text,
  source text not null default 'Other',
  stage lead_stage not null default 'New',
  next_follow_up date,
  monthly_value numeric(10,2) check (monthly_value >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table walkthroughs (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references leads(id) on delete cascade,
  starts_at timestamptz not null,
  minutes int not null default 30,
  address text,
  status text not null default 'Booked' check (status in ('Booked','Done','Cancelled')),
  booked_by text not null default 'Owner',
  created_at timestamptz not null default now()
);
create unique index one_walkthrough_per_time on walkthroughs (starts_at) where status = 'Booked';

create table calls (
  id uuid primary key default gen_random_uuid(),
  call_id text unique,
  lead_id uuid references leads(id) on delete set null,
  from_number text, summary text, transcript text, ended_reason text,
  created_at timestamptz not null default now()
);
create table settings (                  -- times the phone assistant may offer
  id boolean primary key default true check (id),
  open_days int[] not null default '{1,2,3,4,5,6}',   -- 1 Monday ... 7 Sunday
  first_time time not null default '09:00',
  last_time time not null default '16:00',
  travel_minutes int not null default 60 check (travel_minutes between 30 and 240),
  notice_hours int not null default 18
);
insert into settings default values;

-- helpers ---------------------------------------------------------------
create function is_owner() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.owners where user_id = auth.uid()) $$;
create function my_client_id() returns uuid language sql stable security definer set search_path = '' as
$$ select id from public.clients where user_id = auth.uid() and active $$;
create function touch() returns trigger language plpgsql set search_path = '' as
$$ begin new.updated_at = now(); return new; end $$;
create trigger t1 before update on leads for each row execute function touch();
create trigger t2 before update on requests for each row execute function touch();
create function limit_requests() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.requests where client_id = new.client_id and created_at > now() - interval '1 day') >= 20 then
    raise exception 'Too many requests today. Please call 801-970-0238.';
  end if;
  return new;
end $$;
create trigger t3 before insert on requests for each row execute function limit_requests();

-- access rules ------------------------------------------------------------
alter table owners enable row level security;       alter table clients enable row level security;
alter table client_notes enable row level security; alter table visits enable row level security;
alter table requests enable row level security;     alter table leads enable row level security;
alter table walkthroughs enable row level security; alter table calls enable row level security;
alter table settings enable row level security;

create policy me on owners for select to authenticated using (user_id = auth.uid());
do $$ declare t text; begin
  foreach t in array array['clients','client_notes','visits','requests','leads','walkthroughs','calls','settings'] loop
    execute format('create policy owner_all on %I for all to authenticated using (is_owner()) with check (is_owner())', t);
  end loop; end $$;
create policy client_reads_self on clients for select to authenticated using (id = my_client_id());
create policy client_reads_visits on visits for select to authenticated using (client_id = my_client_id());
create policy client_reads_requests on requests for select to authenticated using (client_id = my_client_id());
create policy client_sends_request on requests for insert to authenticated with check (
  client_id = my_client_id() and status = 'New' and reply is null
  and (visit_id is null or exists (select 1 from visits v where v.id = visit_id and v.client_id = my_client_id())));

revoke all on all tables in schema public from anon, authenticated;
grant select on owners to authenticated;
grant select, insert, update, delete on clients, client_notes, visits, requests, leads, walkthroughs, calls to authenticated;
grant select, update on settings to authenticated;
grant all on all tables in schema public to service_role;

-- phone assistant: only the server may run these ----------------------------
create function walkthrough_times(how_many int default 6, from_day date default null)
returns table (starts_at timestamptz) language sql stable security definer set search_path = '' as $$
  select t.s from public.settings c,
  generate_series(greatest(coalesce(from_day, (now() at time zone 'America/Denver')::date), (now() at time zone 'America/Denver')::date),
                  greatest(coalesce(from_day, (now() at time zone 'America/Denver')::date), (now() at time zone 'America/Denver')::date) + 21, interval '1 day') d,
  generate_series(d::date + c.first_time, d::date + c.last_time, make_interval(mins => c.travel_minutes)) l,
  lateral (select l at time zone 'America/Denver' as s) t
  where extract(isodow from d)::int = any (c.open_days)
    and t.s > now() + make_interval(hours => c.notice_hours)
    and not exists (select 1 from public.walkthroughs w where w.status = 'Booked'
        and w.starts_at < t.s + make_interval(mins => c.travel_minutes)
        and w.starts_at + make_interval(mins => c.travel_minutes) > t.s)
  order by t.s limit least(how_many, 20) $$;

create function save_phone_lead(p_business text, p_contact text, p_phone text, p_city text, p_notes text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid; begin
  if nullif(trim(p_phone),'') is not null then
    select id into v from public.leads where regexp_replace(phone,'\D','','g') <> '' and right(regexp_replace(phone,'\D','','g'),10) = right(regexp_replace(p_phone,'\D','','g'),10)
      order by created_at desc limit 1;
  end if;
  if v is null then
    insert into public.leads (business, contact, phone, city, source, notes, next_follow_up)
    values (left(coalesce(nullif(trim(p_business),''),'Unknown business'),200), left(p_contact,200), left(p_phone,40), left(p_city,100), 'Phone assistant', left(p_notes,4000), (now() at time zone 'America/Denver')::date)
    returning id into v;
  else
    update public.leads set contact = coalesce(contact, left(p_contact,200)), city = coalesce(city, left(p_city,100)),
      notes = left(concat_ws(E'\n', notes, p_notes), 8000), next_follow_up = (now() at time zone 'America/Denver')::date where id = v;
  end if;
  return v;
end $$;

create function book_walkthrough(p_starts_at timestamptz, p_business text, p_contact text, p_phone text, p_city text, p_address text, p_notes text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid; begin
  perform pg_advisory_xact_lock(8019700238);
  if not exists (select 1 from public.walkthrough_times(20, (p_starts_at at time zone 'America/Denver')::date) a where a.starts_at = p_starts_at) then
    raise exception 'TIME_TAKEN';
  end if;
  v := public.save_phone_lead(p_business, p_contact, p_phone, p_city, p_notes);
  insert into public.walkthroughs (lead_id, starts_at, address, booked_by) values (v, p_starts_at, left(p_address,300), 'Phone assistant');
  update public.leads set stage = 'Walkthrough', next_follow_up = (p_starts_at at time zone 'America/Denver')::date where id = v and stage in ('New','Contacted');
  return v;
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function is_owner(), my_client_id() to authenticated;
grant execute on all functions in schema public to service_role;
