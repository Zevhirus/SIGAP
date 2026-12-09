-- SIGAP HC: penugasan supervisor per wilayah dan periode.
-- Jalankan di Supabase SQL Editor setelah migration dasar SIGAP HC.
begin;

create table if not exists public.region_supervisor_assignments (
  id uuid primary key default gen_random_uuid(),
  region_id integer not null references public.regions(id) on delete cascade,
  supervisor_id uuid not null references public.profiles(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  is_active boolean not null default true,
  assigned_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now(),
  constraint region_supervisor_assignment_dates check (end_date >= start_date)
);

create index if not exists region_supervisor_assignment_lookup_idx
  on public.region_supervisor_assignments(region_id, start_date, end_date)
  where is_active;

alter table public.region_supervisor_assignments enable row level security;

drop policy if exists region_supervisor_assignments_admin_all on public.region_supervisor_assignments;
create policy region_supervisor_assignments_admin_all
  on public.region_supervisor_assignments
  for all to authenticated
  using (public.is_admin())
  with check (
    public.is_admin()
    and exists (
      select 1 from public.profiles p
      where p.id = supervisor_id and p.role = 'supervisor' and p.is_active
    )
  );

drop policy if exists region_supervisor_assignments_supervisor_read on public.region_supervisor_assignments;
create policy region_supervisor_assignments_supervisor_read
  on public.region_supervisor_assignments
  for select to authenticated
  using (supervisor_id = auth.uid());

create or replace function public.is_region_supervisor_for_date(p_user uuid, p_date date)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
    from public.profiles me
    join public.profiles worker on worker.id = p_user
    where me.id = auth.uid()
      and me.is_active
      and me.role = 'supervisor'
      and worker.is_active
      and worker.role = 'pegawai_on_call'
      and exists (
        select 1 from public.region_supervisor_assignments rsa
        where rsa.region_id = worker.region_id
          and rsa.supervisor_id = me.id
          and rsa.is_active
          and p_date between rsa.start_date and rsa.end_date
      )
  )
  or (
    -- Kompatibilitas sementara: jika suatu wilayah belum punya penugasan,
    -- perilaku lama (SPV dengan region_id sama) tetap berjalan.
    exists (
      select 1 from public.profiles w
      where w.id = p_user and w.role = 'pegawai_on_call'
        and not exists (
          select 1 from public.region_supervisor_assignments rsa
          where rsa.region_id = w.region_id
            and rsa.is_active
            and p_date between rsa.start_date and rsa.end_date
        )
    )
    and exists (
      select 1 from public.profiles me
      join public.profiles worker on worker.id = p_user
      where me.id = auth.uid() and me.is_active and me.role = 'supervisor'
        and worker.is_active and worker.role = 'pegawai_on_call'
        and worker.region_id is not distinct from me.region_id
    )
  )
$$;

create or replace function public.is_my_region_member(p_user uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.is_region_supervisor_for_date(p_user, current_date)
$$;

create or replace function public.can_review_att_for_date(p_user uuid, p_date date)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.is_admin()
    or public.is_my_intern(p_user)
    or public.is_region_supervisor_for_date(p_user, p_date)
$$;

create or replace function public.can_review_att(p_user uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.can_review_att_for_date(p_user, current_date)
$$;

grant execute on function public.is_region_supervisor_for_date(uuid,date) to authenticated;
grant execute on function public.is_my_region_member(uuid) to authenticated;
grant execute on function public.can_review_att_for_date(uuid,date) to authenticated;
grant execute on function public.can_review_att(uuid) to authenticated;

commit;
