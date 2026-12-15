-- Unitime live schedule editing: run in Supabase > SQL Editor AFTER schema.sql (and 002_chat.sql)

-- A slot can be switched off (e.g. class cancelled this week) without deleting it.
alter table blocks add column enabled boolean not null default true;
alter table blocks add column updated_at timestamptz not null default now();

-- Keep updated_at honest on every edit
create function touch_block() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
create trigger blocks_touch before update on blocks
  for each row execute function touch_block();

-- You can resize / rename / switch off your own slots, and nobody else's.
-- WITH CHECK stops you from handing a slot to another user_id.
create policy "blocks: update own" on blocks for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Push inserts, updates and deletes to subscribed clients.
-- Realtime applies the existing select policy ("own + groupmates") to inserts/updates,
-- so people only receive schedule changes from people they share a group with.
alter publication supabase_realtime add table blocks;
