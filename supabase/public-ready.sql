-- PayDay: get the database ready for other people.
-- Run once in Supabase > SQL Editor. Safe to run again. It is all or nothing:
-- if any line fails, nothing changes. No rows are added or removed.
begin;

-- 1. Exact money. "real" keeps about 7 digits, so 1,234,567.89 was stored as 1,234,567.9.
--    The cast goes through text on purpose: real::numeric rounds to 6 digits.
do $$
declare c record;
begin
  for c in
    select table_name, column_name from information_schema.columns
    where table_schema = 'public' and data_type = 'real'
      and table_name in ('template_bills', 'template_debts', 'cycles', 'cycle_bills', 'cycle_debt_payments', 'cycle_debt_snapshots')
  loop
    execute format('alter table public.%I alter column %I drop default', c.table_name, c.column_name);
    execute format('alter table public.%I alter column %I type numeric(14,2) using %I::text::numeric', c.table_name, c.column_name, c.column_name);
    execute format('alter table public.%I alter column %I set default 0', c.table_name, c.column_name);
  end loop;
end $$;

-- 2. Only signed-in people, only their own rows.
do $$
declare t text;
begin
  foreach t in array array['preferences', 'template_bills', 'template_debts', 'cycles', 'cycle_bills', 'cycle_debt_payments', 'cycle_debt_snapshots', 'payslips']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', 'Own ' || t, t);
    execute format('create policy %I on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', 'Own ' || t, t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create index if not exists %I on public.%I (user_id)', t || '_user_idx', t);
  end loop;
end $$;
-- The keep-awake job reads this table signed out. It may ask, and always gets nothing.
grant select on public.preferences to anon;

create index if not exists cycle_bills_cycle_idx          on public.cycle_bills (cycle_id);
create index if not exists cycle_debt_payments_cycle_idx  on public.cycle_debt_payments (cycle_id);
create index if not exists cycle_debt_snapshots_cycle_idx on public.cycle_debt_snapshots (cycle_id);

-- 3. Bills and payments can only hang off your own payday.
do $$
declare t text;
begin
  foreach t in array array['cycle_bills', 'cycle_debt_payments', 'cycle_debt_snapshots']
  loop
    execute format('drop policy if exists "Own cycle only" on public.%I', t);
    execute format('create policy "Own cycle only" on public.%I as restrictive for all to authenticated using (true)
      with check (exists (select 1 from public.cycles c where c.id = cycle_id and c.user_id = (select auth.uid())))', t);
  end loop;
end $$;

-- 4. Payslips stay on people's devices now. Old uploads can be opened and deleted, not added to.
drop policy if exists "Own payslip files"        on storage.objects;
drop policy if exists "Read own payslip files"   on storage.objects;
drop policy if exists "Delete own payslip files" on storage.objects;
create policy "Read own payslip files" on storage.objects for select to authenticated
  using (bucket_id = 'payslips' and (select auth.uid())::text = (storage.foldername(name))[1]);
create policy "Delete own payslip files" on storage.objects for delete to authenticated
  using (bucket_id = 'payslips' and (select auth.uid())::text = (storage.foldername(name))[1]);

-- 5. Only a signed-in person can ask to delete an account (it only ever deletes their own).
revoke execute on function public.delete_account() from public, anon;
grant  execute on function public.delete_account() to authenticated;

notify pgrst, 'reload schema';
commit;
