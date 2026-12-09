-- Penugasan SPV pegawai on call berdasarkan periode.
-- Jalankan sekali di Supabase SQL Editor setelah schema.sql.
create table if not exists public.supervisor_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  supervisor_id uuid not null references public.profiles(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  is_active boolean not null default true,
  assigned_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now(),
  constraint supervisor_assignment_dates check (end_date >= start_date),
  constraint supervisor_assignment_roles check (user_id <> supervisor_id)
);
create index if not exists supervisor_assignments_user_period_idx
  on public.supervisor_assignments(user_id, start_date, end_date) where is_active;
create index if not exists supervisor_assignments_supervisor_period_idx
  on public.supervisor_assignments(supervisor_id, start_date, end_date) where is_active;

alter table public.supervisor_assignments enable row level security;
drop policy if exists supervisor_assignments_admin_all on public.supervisor_assignments;
create policy supervisor_assignments_admin_all on public.supervisor_assignments
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Admin dapat mengatur penugasan; SPV hanya dapat melihat assignment miliknya.
drop policy if exists supervisor_assignments_supervisor_read on public.supervisor_assignments;
create policy supervisor_assignments_supervisor_read on public.supervisor_assignments
  for select to authenticated using (supervisor_id = auth.uid());

create or replace function public.can_review_att(p_user uuid) returns boolean
language sql stable security definer set search_path = public as
$$
  select public.is_admin()
    or public.is_my_intern(p_user)
    or exists (
      select 1
      from public.supervisor_assignments sa
      join public.profiles me on me.id = auth.uid() and me.role = 'supervisor'
      join public.profiles target on target.id = sa.user_id and target.role = 'pegawai_on_call'
      where sa.user_id = p_user
        and sa.supervisor_id = auth.uid()
        and sa.is_active
        and current_date between sa.start_date and sa.end_date
    )
$$;
revoke execute on function public.can_review_att(uuid) from public, anon;
grant execute on function public.can_review_att(uuid) to authenticated;
