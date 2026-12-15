-- Unitime friends: run in Supabase > SQL Editor AFTER schema.sql (and the other migrations)
-- Add a friend by email or friend code. They accept, then you can see each other's schedules and chat.

-- Every profile gets a short friend code (existing profiles are filled in too).
alter table profiles add column friend_code text unique default substr(md5(random()::text || clock_timestamp()::text), 1, 8);
update profiles set friend_code = substr(md5(random()::text || id::text), 1, 8) where friend_code is null;
alter table profiles alter column friend_code set not null;

create table friendships (
  id uuid primary key default gen_random_uuid(),
  requester uuid not null references profiles(id) on delete cascade,
  addressee uuid not null references profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  check (requester <> addressee)
);
-- one row per pair, whichever direction it was sent in
create unique index friendships_pair_idx on friendships (least(requester, addressee), greatest(requester, addressee));

alter table friendships enable row level security;
create policy "friendships: read own" on friendships for select to authenticated
  using (requester = auth.uid() or addressee = auth.uid());
-- either side can cancel, decline or remove. No insert/update policy: those go through the functions below.
create policy "friendships: delete own" on friendships for delete to authenticated
  using (requester = auth.uid() or addressee = auth.uid());

-- Send a request by email or friend code. If they already asked you, this accepts it.
create function send_friend_request(handle text) returns text
language plpgsql security definer set search_path = public, auth as $$
declare target uuid; me uuid := auth.uid(); h text := lower(trim(handle)); ex friendships%rowtype;
begin
  if me is null then raise exception 'Please sign in first.'; end if;
  if h like '%@%' then select id into target from auth.users where lower(email) = h;
  else select id into target from profiles where friend_code = h; end if;
  if target is null then raise exception 'No user found with that code or email.'; end if;
  if target = me then raise exception 'That''s your own code.'; end if;
  select * into ex from friendships where (requester = me and addressee = target) or (requester = target and addressee = me);
  if found then
    if ex.status = 'accepted' then raise exception 'You''re already friends.'; end if;
    if ex.requester = me then raise exception 'Request already sent.'; end if;
    update friendships set status = 'accepted' where id = ex.id;
    return 'accepted';
  end if;
  insert into friendships (requester, addressee) values (me, target);
  return 'sent';
end $$;

-- Only the person who received a request can accept it.
create function accept_friend_request(fid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update friendships set status = 'accepted' where id = fid and addressee = auth.uid() and status = 'pending';
  if not found then raise exception 'Request not found.'; end if;
end $$;

grant execute on function send_friend_request(text) to authenticated;
grant execute on function accept_friend_request(uuid) to authenticated;

-- Anyone with a request row between you (pending or accepted) can see each other's name.
create function is_linked(other uuid) returns boolean
language sql security definer set search_path = public stable as
$$ select exists (select 1 from friendships where (requester = auth.uid() and addressee = other) or (addressee = auth.uid() and requester = other)) $$;
drop policy "profiles: read" on profiles;
create policy "profiles: read" on profiles for select to authenticated
  using (id = auth.uid() or shares_group(id) or is_linked(id));

-- shares_group() now also counts ACCEPTED friends. It already gates reading schedules (blocks)
-- and sending chat messages, so accepted friends can chat and see each other's schedules.
create or replace function shares_group(other uuid) returns boolean
language sql security definer set search_path = public stable as
$$ select exists (
     select 1 from group_members a join group_members b using (group_id)
     where a.user_id = auth.uid() and b.user_id = other)
   or exists (
     select 1 from friendships
     where status = 'accepted'
       and ((requester = auth.uid() and addressee = other) or (addressee = auth.uid() and requester = other))) $$;

alter publication supabase_realtime add table friendships;
