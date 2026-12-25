-- One private link that makes the owner's account. The row is removed when the link is used.
create table owner_setup (
  code_hash text primary key,           -- the link's code is never stored, only this
  expires_at timestamptz not null default now() + interval '7 days'
);
alter table owner_setup enable row level security;
revoke all on owner_setup from public, anon, authenticated;
grant select, insert, delete on owner_setup to service_role;
