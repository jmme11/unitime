-- Unitime 15-minute slots: run in Supabase > SQL Editor (after 003_live_editing.sql)
-- start_h / end_h become decimal hours: 9.25 = 9:15, 13.5 = 1:30pm.

-- Drop the old whole-hour check constraints (their names are auto-generated), then widen the columns.
do $$ declare c record; begin
  for c in select conname from pg_constraint where conrelid = 'public.blocks'::regclass and contype = 'c' loop
    execute format('alter table public.blocks drop constraint %I', c.conname);
  end loop;
end $$;

alter table blocks alter column start_h type numeric(4,2), alter column end_h type numeric(4,2);

alter table blocks add constraint blocks_day_ok check (day between 0 and 6);
alter table blocks add constraint blocks_range_ok check (start_h >= 0 and end_h <= 24 and end_h > start_h);
alter table blocks add constraint blocks_quarter_ok check (start_h * 4 = round(start_h * 4) and end_h * 4 = round(end_h * 4));
