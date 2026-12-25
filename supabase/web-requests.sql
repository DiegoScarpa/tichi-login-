-- Requests from the form on tichisolution.com. Only the server function "request" can use this.
create table web_requests (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references leads(id) on delete set null,
  sender text,                          -- one-way code made from the visitor's address, only to stop spam
  details text not null,
  reply_to text,
  business text not null,
  emailed_at timestamptz,
  created_at timestamptz not null default now()
);
create index web_requests_recent on web_requests (created_at desc);
create index web_requests_lead on web_requests (lead_id);
alter table web_requests enable row level security;
revoke all on web_requests from public, anon, authenticated;
grant select, insert, update on web_requests to service_role;
create policy "owner reads web requests" on web_requests for select to authenticated using ((select is_owner()));
grant select on web_requests to authenticated;

create function save_web_request(p_sender text, p_name text, p_business text, p_phone text, p_email text, p_city text, p_notes text, p_details text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_lead uuid; v uuid; d text := right(regexp_replace(p_phone,'\D','','g'),10); today date := (now() at time zone 'America/Denver')::date; begin
  perform pg_advisory_xact_lock(8019700239);
  -- the same request sent twice in a row counts once
  select id into v from public.web_requests where details = p_details and sender = p_sender and created_at > now() - interval '10 minutes' limit 1;
  if v is not null then return v; end if;
  if (select count(*) from public.web_requests where sender = p_sender and created_at > now() - interval '1 hour') >= 5
    or (select count(*) from public.web_requests where created_at > now() - interval '1 day') >= 80 then raise exception 'TOO_MANY'; end if;
  select id into v_lead from public.leads where right(regexp_replace(phone,'\D','','g'),10) = d order by created_at desc limit 1;
  if v_lead is null then
    insert into public.leads (business, contact, phone, email, city, source, notes, next_follow_up)
    values (left(p_business,200), left(p_name,200), left(p_phone,40), left(p_email,200), left(p_city,100), 'Website', left(p_notes,4000), today) returning id into v_lead;
  else
    update public.leads set email = coalesce(email, left(p_email,200)), city = coalesce(city, left(p_city,100)),
      notes = left(concat_ws(E'\n', notes, 'Website, ' || to_char(today,'YYYY-MM-DD') || ': ' || p_notes), 8000), next_follow_up = today where id = v_lead;
  end if;
  insert into public.web_requests (lead_id, sender, details, reply_to, business) values (v_lead, p_sender, p_details, p_email, left(p_business,200)) returning id into v;
  return v;
end $$;
revoke execute on function save_web_request(text,text,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function save_web_request(text,text,text,text,text,text,text,text) to service_role;

-- Where the alert emails go. Kept here, not in the code, because this repository can be public.
alter table settings add column alert_email text check (alert_email ~ '^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$');
