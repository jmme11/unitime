-- Unitime: run this once in Supabase > SQL Editor

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null
);
create table groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text unique not null default substr(md5(random()::text), 1, 6),
  owner uuid not null default auth.uid() references profiles(id)
);
create table group_members (
  group_id uuid references groups on delete cascade,
  user_id uuid references profiles(id) on delete cascade default auth.uid(),
  primary key (group_id, user_id)
);
-- weekly recurring busy blocks. day: 0=Mon..6=Sun, hours are 24h (start < end)
create table blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  title text not null,
  day int not null check (day between 0 and 6),
  start_h int not null check (start_h between 0 and 23),
  end_h int not null check (end_h between 1 and 24),
  check (end_h > start_h)
);

-- Helper functions (security definer avoids RLS recursion)
create function my_group_ids() returns setof uuid
language sql security definer set search_path = public stable as
$$ select group_id from group_members where user_id = auth.uid() $$;

create function shares_group(other uuid) returns boolean
language sql security definer set search_path = public stable as
$$ select exists (
  select 1 from group_members a join group_members b using (group_id)
  where a.user_id = auth.uid() and b.user_id = other) $$;

-- Create a profile automatically when someone signs up
create function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- Creator joins their own group automatically
create function add_owner_member() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into group_members (group_id, user_id) values (new.id, new.owner);
  return new;
end $$;
create trigger on_group_created after insert on groups
  for each row execute function add_owner_member();

-- Join by invite code
create function join_group(code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare gid uuid;
begin
  select id into gid from groups where invite_code = lower(trim(code));
  if gid is null then raise exception 'Invalid invite code'; end if;
  insert into group_members (group_id, user_id) values (gid, auth.uid()) on conflict do nothing;
  return gid;
end $$;

-- Row Level Security
alter table profiles enable row level security;
alter table groups enable row level security;
alter table group_members enable row level security;
alter table blocks enable row level security;

create policy "profiles: read" on profiles for select to authenticated using (id = auth.uid() or shares_group(id));
create policy "profiles: edit own" on profiles for update to authenticated using (id = auth.uid());
create policy "groups: members read" on groups for select to authenticated using (id in (select my_group_ids()) or owner = auth.uid());
create policy "groups: create" on groups for insert to authenticated with check (owner = auth.uid());
create policy "members: read own groups" on group_members for select to authenticated using (group_id in (select my_group_ids()));
create policy "members: leave" on group_members for delete to authenticated using (user_id = auth.uid());
create policy "blocks: read self + groupmates" on blocks for select to authenticated using (user_id = auth.uid() or shares_group(user_id));
create policy "blocks: write own" on blocks for insert to authenticated with check (user_id = auth.uid());
create policy "blocks: delete own" on blocks for delete to authenticated using (user_id = auth.uid());

grant execute on function join_group(text) to authenticated;
