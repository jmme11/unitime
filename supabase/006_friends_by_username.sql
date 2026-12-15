-- Unitime: add friends by user name. Run in Supabase > SQL Editor AFTER 005_friends.sql.
-- Replaces send_friend_request so it looks people up by display name (case-insensitive).
create or replace function send_friend_request(handle text) returns text
language plpgsql security definer set search_path = public as $$
declare target uuid; n int; me uuid := auth.uid(); h text := lower(trim(both '@ ' from handle)); ex friendships%rowtype;
begin
  if me is null then raise exception 'Please sign in first.'; end if;
  select count(*) into n from profiles where lower(display_name) = h and id <> me;
  if n = 0 then
    if exists (select 1 from profiles where id = me and lower(display_name) = h) then raise exception 'That''s you!'; end if;
    raise exception 'No user found with that name.';
  elsif n > 1 then
    raise exception 'More than one person uses that name, so it can''t be added by name yet.';
  end if;
  select id into target from profiles where lower(display_name) = h and id <> me;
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
