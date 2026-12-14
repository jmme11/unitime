-- Unitime chat: run in Supabase > SQL Editor AFTER schema.sql

create table messages (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null default auth.uid() references profiles(id) on delete cascade,
  recipient uuid not null references profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index messages_pair_idx on messages (sender, recipient, created_at);

alter table messages enable row level security;

-- you can read messages you sent or received
create policy "messages: read own" on messages for select to authenticated
  using (sender = auth.uid() or recipient = auth.uid());
-- you can only send as yourself, and only to someone you share a group with
create policy "messages: send to groupmates" on messages for insert to authenticated
  with check (sender = auth.uid() and shares_group(recipient));

-- push new rows to subscribed clients (Realtime still enforces the read policy above)
alter publication supabase_realtime add table messages;
