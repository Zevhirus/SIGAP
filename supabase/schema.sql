-- =====================================================================
-- SI HADIR - Skema Database Supabase (PostgreSQL)
-- Jalankan seluruh file ini di Supabase SQL Editor (sekali jalan).
-- Isi: ekstensi, tabel, fungsi, trigger, RLS, storage, data master awal.
-- VERSI PRODUKSI: tanpa akun/jadwal demo. Admin pertama dibuat lewat
-- supabase/bootstrap_admin.sql. Data demo ada di supabase/seed_demo.sql (jangan dipakai di produksi).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. TABEL MASTER
-- ---------------------------------------------------------------------
create table if not exists public.regions (
  id             serial primary key,
  name           text not null unique,
  timezone       text not null default 'Asia/Makassar',
  office_lat     double precision,
  office_lng     double precision,
  radius_meters  integer not null default 200
);

create table if not exists public.sites (
  id         serial primary key,
  name       text not null,
  region_id  integer references public.regions(id),
  is_active  boolean not null default true
);

create table if not exists public.work_settings (
  id                      serial primary key,
  region_id               integer references public.regions(id), -- null = default semua wilayah
  start_time              time not null default '08:00',
  end_time                time not null default '17:00',
  late_tolerance_minutes  integer not null default 15,
  logbook_deadline_hours  integer not null default 24,
  escalation_hours        integer not null default 24
);

create table if not exists public.holidays (
  id            serial primary key,
  holiday_date  date not null unique,
  description   text
);

create table if not exists public.request_types (
  id         serial primary key,
  code       text not null unique,       -- izin / sakit / cuti
  label      text not null,
  for_roles  text[] not null default '{pegawai_on_call,peserta_magang}',
  is_active  boolean not null default true
);

-- ---------------------------------------------------------------------
-- 2. PROFIL (terhubung ke auth.users)
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id                uuid primary key references auth.users(id) on delete cascade,
  user_code         text not null unique,
  full_name         text not null,
  email             text not null,
  role              text not null check (role in
                      ('pegawai_on_call','supervisor','peserta_magang','pembimbing','admin_hr')),
  region_id         integer references public.regions(id),
  supervisor_id     uuid references public.profiles(id),
  division          text,
  institution       text,
  internship_start  date,
  internship_end    date,
  phone             text,
  is_active         boolean not null default true,
  created_at        timestamptz not null default now()
);
create index if not exists profiles_region_idx on public.profiles(region_id);
create index if not exists profiles_sup_idx on public.profiles(supervisor_id);

-- ---------------------------------------------------------------------
-- 3. JADWAL & ABSENSI
-- ---------------------------------------------------------------------
create table if not exists public.on_call_schedules (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles(id) on delete cascade,
  region_id      integer references public.regions(id),
  supervisor_id  uuid references public.profiles(id),
  duty_date      date not null,
  start_time     time not null default '08:00',
  end_time       time not null default '17:00',
  status         text not null default 'bertugas' check (status in ('bertugas','libur')),
  unique (user_id, duty_date)
);

create table if not exists public.attendances (
  id                     uuid primary key default gen_random_uuid(),
  user_id                uuid not null references public.profiles(id) on delete cascade,
  role_type              text not null check (role_type in ('on_call','magang')),
  region_id              integer references public.regions(id),
  attendance_date        date not null,
  location_type          text not null default 'kantor' check (location_type in ('kantor','site','wilayah')),
  site_name              text,
  clock_in_at            timestamptz,
  clock_in_lat           double precision,
  clock_in_lng           double precision,
  clock_in_accuracy      double precision,
  clock_in_photo_url     text,
  clock_out_at           timestamptz,
  clock_out_lat          double precision,
  clock_out_lng          double precision,
  clock_out_accuracy     double precision,
  clock_out_photo_url    text,
  status                 text not null default 'tepat_waktu'
                           check (status in ('tepat_waktu','terlambat','izin','sakit','cuti','alfa')),
  is_outside_schedule    boolean not null default false,
  schedule_confirm_status text not null default 'approved'
                           check (schedule_confirm_status in ('pending','approved','rejected')),
  is_flagged             boolean not null default false,
  flag_note              text,
  user_note              text,
  created_at             timestamptz not null default now(),
  unique (user_id, attendance_date)
);
create index if not exists att_date_idx on public.attendances(attendance_date);
create index if not exists att_region_idx on public.attendances(region_id);

create table if not exists public.leave_requests (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references public.profiles(id) on delete cascade,
  request_category   text not null default 'perizinan' check (request_category in ('perizinan','koreksi_absen')),
  leave_type         text check (leave_type in ('izin','sakit','cuti')),
  start_date         date not null,
  end_date           date not null,
  reason             text not null,
  attachment_url     text,
  status             text not null default 'menunggu'
                       check (status in ('menunggu','disetujui','ditolak','dibatalkan')),
  reviewer_id        uuid references public.profiles(id),
  reviewer_capacity  text check (reviewer_capacity in ('supervisor','pembimbing','admin')),
  reviewer_note      text,
  is_escalated       boolean not null default false,
  reviewed_at        timestamptz,
  created_at         timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 4. LOGBOOK & PENILAIAN MAGANG
-- ---------------------------------------------------------------------
create table if not exists public.intern_logbooks (
  id             uuid primary key default gen_random_uuid(),
  intern_id      uuid not null references public.profiles(id) on delete cascade,
  supervisor_id  uuid references public.profiles(id),
  log_date       date not null,
  location_type  text not null check (location_type in ('Kantor','Site')),
  site_name      text,
  activity       text not null,
  work_output    text,
  status         text not null default 'menunggu' check (status in ('menunggu','disetujui','dikembalikan')),
  reviewer_note  text,
  updated_at     timestamptz not null default now(),
  unique (intern_id, log_date)
);

create table if not exists public.intern_evaluations (
  id                    uuid primary key default gen_random_uuid(),
  intern_id             uuid not null unique references public.profiles(id) on delete cascade,
  evaluator_id          uuid references public.profiles(id),
  discipline_note       text,
  initiative_note       text,
  logbook_quality_note  text,
  updated_at            timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 5. PENGUMUMAN, NOTIFIKASI, AUDIT
-- ---------------------------------------------------------------------
create table if not exists public.announcements (
  id          uuid primary key default gen_random_uuid(),
  region_id   integer references public.regions(id),
  author_id   uuid references public.profiles(id),
  title       text not null,
  body        text not null,
  created_at  timestamptz not null default now()
);

create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  title       text not null,
  body        text,
  link        text,
  is_read     boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists notif_user_idx on public.notifications(user_id, is_read);

create table if not exists public.audit_logs (
  id          uuid primary key default gen_random_uuid(),
  actor_id    uuid references public.profiles(id),
  action      text not null,           -- koreksi_absen / pindah_wilayah / ganti_atasan
  table_name  text not null,
  record_id   text,
  old_data    jsonb,
  new_data    jsonb,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 6. FUNGSI BANTU (SECURITY DEFINER agar RLS tidak rekursif)
-- ---------------------------------------------------------------------
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as
$$ select role from public.profiles where id = auth.uid() $$;

create or replace function public.my_region() returns integer
language sql stable security definer set search_path = public as
$$ select region_id from public.profiles where id = auth.uid() $$;

create or replace function public.my_supervisor() returns uuid
language sql stable security definer set search_path = public as
$$ select supervisor_id from public.profiles where id = auth.uid() $$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce((select role = 'admin_hr' from public.profiles where id = auth.uid()), false) $$;

-- apakah p_user berada di wilayah supervisor yang sedang login
create or replace function public.is_my_region_member(p_user uuid) returns boolean
language sql stable security definer set search_path = public as
$$
  select exists (
    select 1 from public.profiles me, public.profiles u
    where me.id = auth.uid() and me.role = 'supervisor'
      and u.id = p_user and u.role = 'pegawai_on_call'
      and u.region_id is not distinct from me.region_id
  )
$$;

-- apakah p_user adalah peserta bimbingan saya
create or replace function public.is_my_intern(p_user uuid) returns boolean
language sql stable security definer set search_path = public as
$$
  select exists (
    select 1 from public.profiles me, public.profiles u
    where me.id = auth.uid() and me.role in ('pembimbing','admin_hr')
      and u.id = p_user and u.role = 'peserta_magang'
      and u.supervisor_id = me.id
  )
$$;

-- Waktu server (untuk ditampilkan di UI)
create or replace function public.server_now() returns timestamptz
language sql stable as $$ select now() $$;

-- ---------------------------------------------------------------------
-- 7. RPC ABSEN MASUK / PULANG (timestamp dari server)
-- ---------------------------------------------------------------------
create or replace function public.do_clock_in(
  p_location_type text, p_site_name text,
  p_lat double precision, p_lng double precision, p_accuracy double precision,
  p_photo_url text, p_note text
) returns public.attendances
language plpgsql security definer set search_path = public as
$$
declare
  me public.profiles;
  tz text;
  ws public.work_settings;
  local_now timestamp;
  local_date date;
  scheduled boolean := true;
  sched public.on_call_schedules;
  st text := 'tepat_waktu';
  start_t time;
  row_out public.attendances;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null then raise exception 'Profil tidak ditemukan'; end if;
  if me.role not in ('pegawai_on_call','peserta_magang') then
    raise exception 'Peran ini tidak melakukan absen';
  end if;

  select timezone into tz from public.regions where id = me.region_id;
  tz := coalesce(tz, 'Asia/Makassar');
  local_now := now() at time zone tz;
  local_date := local_now::date;

  select * into ws from public.work_settings
   where region_id = me.region_id or region_id is null
   order by region_id nulls last limit 1;

  start_t := coalesce(ws.start_time, '08:00'::time);

  if me.role = 'pegawai_on_call' then
    select * into sched from public.on_call_schedules
     where user_id = me.id and duty_date = local_date;
    if sched.id is null or sched.status = 'libur' then scheduled := false; end if;
    if sched.id is not null then start_t := sched.start_time; end if;
  end if;

  if local_now::time > start_t + make_interval(mins => coalesce(ws.late_tolerance_minutes, 15)) then
    st := 'terlambat';
  end if;

  insert into public.attendances (
    user_id, role_type, region_id, attendance_date, location_type, site_name,
    clock_in_at, clock_in_lat, clock_in_lng, clock_in_accuracy, clock_in_photo_url,
    status, is_outside_schedule, schedule_confirm_status, user_note
  ) values (
    me.id,
    case when me.role = 'pegawai_on_call' then 'on_call' else 'magang' end,
    me.region_id, local_date,
    coalesce(p_location_type, case when me.role = 'pegawai_on_call' then 'wilayah' else 'kantor' end),
    p_site_name, now(), p_lat, p_lng, p_accuracy, p_photo_url,
    st, not scheduled, case when scheduled then 'approved' else 'pending' end, p_note
  ) returning * into row_out;

  -- Notifikasi ke supervisor bila absen di luar jadwal
  if not scheduled and me.supervisor_id is not null then
    insert into public.notifications(user_id, title, body, link)
    values (me.supervisor_id, 'Absen di luar jadwal',
            me.full_name || ' absen di luar jadwal dan menunggu konfirmasi.', '/persetujuan');
  end if;

  return row_out;
end;
$$;

create or replace function public.do_clock_out(
  p_lat double precision, p_lng double precision, p_accuracy double precision,
  p_photo_url text
) returns public.attendances
language plpgsql security definer set search_path = public as
$$
declare
  me public.profiles;
  tz text;
  local_date date;
  row_out public.attendances;
begin
  select * into me from public.profiles where id = auth.uid();
  select timezone into tz from public.regions where id = me.region_id;
  local_date := (now() at time zone coalesce(tz, 'Asia/Makassar'))::date;

  update public.attendances
     set clock_out_at = now(), clock_out_lat = p_lat, clock_out_lng = p_lng,
         clock_out_accuracy = p_accuracy, clock_out_photo_url = p_photo_url
   where user_id = me.id and attendance_date = local_date and clock_out_at is null
   returning * into row_out;

  if row_out.id is null then raise exception 'Belum absen masuk hari ini atau sudah absen pulang'; end if;
  return row_out;
end;
$$;

-- ---------------------------------------------------------------------
-- 8. TRIGGER NOTIFIKASI
-- ---------------------------------------------------------------------
create or replace function public.trg_leave_notify() returns trigger
language plpgsql security definer set search_path = public as
$$
declare u public.profiles; reviewer uuid;
begin
  if tg_op = 'INSERT' then
    select * into u from public.profiles where id = new.user_id;
    reviewer := u.supervisor_id;
    if reviewer is null and u.role = 'pegawai_on_call' then
      select id into reviewer from public.profiles
       where role = 'supervisor' and region_id = u.region_id limit 1;
    end if;
    if reviewer is not null then
      insert into public.notifications(user_id, title, body, link)
      values (reviewer, 'Pengajuan baru', u.full_name || ' mengajukan ' ||
              coalesce(new.leave_type, 'koreksi absen') || '.', '/persetujuan');
    end if;
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status
        and new.status in ('disetujui','ditolak') then
    insert into public.notifications(user_id, title, body, link)
    values (new.user_id, 'Pengajuan ' || new.status,
            coalesce(new.reviewer_note, 'Pengajuan Anda telah ' || new.status || '.'), '/pengajuan');
  elsif tg_op = 'UPDATE' and new.is_escalated and not old.is_escalated then
    insert into public.notifications(user_id, title, body, link)
    select id, 'Eskalasi pengajuan', 'Ada pengajuan yang dieskalasi.', '/persetujuan'
      from public.profiles where role = 'admin_hr' and is_active;
  end if;
  return new;
end;
$$;
drop trigger if exists leave_notify on public.leave_requests;
create trigger leave_notify after insert or update on public.leave_requests
  for each row execute function public.trg_leave_notify();

create or replace function public.trg_logbook_notify() returns trigger
language plpgsql security definer set search_path = public as
$$
declare u public.profiles;
begin
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.status = 'menunggu' and old.status <> 'menunggu') then
    select * into u from public.profiles where id = new.intern_id;
    if u.supervisor_id is not null then
      insert into public.notifications(user_id, title, body, link)
      values (u.supervisor_id, 'Logbook menunggu', u.full_name || ' mengirim logbook ' || new.log_date, '/persetujuan');
    end if;
  elsif tg_op = 'UPDATE' and new.status <> old.status and new.status in ('disetujui','dikembalikan') then
    insert into public.notifications(user_id, title, body, link)
    values (new.intern_id, 'Logbook ' || new.status, coalesce(new.reviewer_note, 'Logbook tanggal ' || new.log_date), '/logbook');
  end if;
  return new;
end;
$$;
drop trigger if exists logbook_notify on public.intern_logbooks;
create trigger logbook_notify after insert or update on public.intern_logbooks
  for each row execute function public.trg_logbook_notify();

-- Pengingat (dipanggil manual/cron, mis. pg_cron): absen pulang & logbook
create or replace function public.send_reminders() returns void
language plpgsql security definer set search_path = public as
$$
begin
  insert into public.notifications(user_id, title, body, link)
  select a.user_id, 'Pengingat absen pulang', 'Anda belum absen pulang hari ini.', '/absen'
    from public.attendances a
   where a.attendance_date = current_date and a.clock_in_at is not null and a.clock_out_at is null;

  insert into public.notifications(user_id, title, body, link)
  select a.user_id, 'Pengingat logbook', 'Anda belum mengisi logbook hari ini.', '/logbook'
    from public.attendances a
   where a.attendance_date = current_date and a.role_type = 'magang'
     and not exists (select 1 from public.intern_logbooks l
                      where l.intern_id = a.user_id and l.log_date = a.attendance_date);
end;
$$;

-- ---------------------------------------------------------------------
-- 9. TRIGGER AUDIT (khusus tindakan Admin/HR)
-- ---------------------------------------------------------------------
create or replace function public.trg_audit_attendance() returns trigger
language plpgsql security definer set search_path = public as
$$
begin
  if public.is_admin() then
    insert into public.audit_logs(actor_id, action, table_name, record_id, old_data, new_data)
    values (auth.uid(), 'koreksi_absen', 'attendances', new.id::text, to_jsonb(old), to_jsonb(new));
  end if;
  return new;
end;
$$;
drop trigger if exists audit_attendance on public.attendances;
create trigger audit_attendance after update on public.attendances
  for each row execute function public.trg_audit_attendance();

create or replace function public.trg_audit_profile() returns trigger
language plpgsql security definer set search_path = public as
$$
begin
  if public.is_admin() then
    if new.region_id is distinct from old.region_id then
      insert into public.audit_logs(actor_id, action, table_name, record_id, old_data, new_data)
      values (auth.uid(), 'pindah_wilayah', 'profiles', new.id::text,
              jsonb_build_object('region_id', old.region_id), jsonb_build_object('region_id', new.region_id));
    end if;
    if new.supervisor_id is distinct from old.supervisor_id then
      insert into public.audit_logs(actor_id, action, table_name, record_id, old_data, new_data)
      values (auth.uid(), 'ganti_atasan', 'profiles', new.id::text,
              jsonb_build_object('supervisor_id', old.supervisor_id), jsonb_build_object('supervisor_id', new.supervisor_id));
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists audit_profile on public.profiles;
create trigger audit_profile after update on public.profiles
  for each row execute function public.trg_audit_profile();

-- ---------------------------------------------------------------------
-- 10. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
alter table public.regions            enable row level security;
alter table public.sites              enable row level security;
alter table public.work_settings      enable row level security;
alter table public.holidays           enable row level security;
alter table public.request_types      enable row level security;
alter table public.profiles           enable row level security;
alter table public.on_call_schedules  enable row level security;
alter table public.attendances        enable row level security;
alter table public.leave_requests     enable row level security;
alter table public.intern_logbooks    enable row level security;
alter table public.intern_evaluations enable row level security;
alter table public.announcements      enable row level security;
alter table public.notifications      enable row level security;
alter table public.audit_logs         enable row level security;

-- Data master: semua user login boleh baca, hanya admin boleh ubah
do $$
declare t text;
begin
  foreach t in array array['regions','sites','work_settings','holidays','request_types'] loop
    execute format('drop policy if exists %I on public.%I', t||'_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (true)', t||'_read', t);
    execute format('drop policy if exists %I on public.%I', t||'_admin_write', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t||'_admin_write', t);
  end loop;
end $$;

-- profiles
drop policy if exists profiles_self_read on public.profiles;
create policy profiles_self_read on public.profiles for select to authenticated
  using (id = auth.uid()
      or public.is_admin()
      or public.is_my_region_member(id)
      or public.is_my_intern(id)
      or id = public.my_supervisor()
      or (role = 'supervisor' and region_id = public.my_region()));
drop policy if exists profiles_admin_write on public.profiles;
create policy profiles_admin_write on public.profiles for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
-- (Sengaja tanpa policy update mandiri: mencegah pengguna mengubah role/wilayah sendiri.)

-- on_call_schedules
drop policy if exists sched_own_read on public.on_call_schedules;
create policy sched_own_read on public.on_call_schedules for select to authenticated
  using (user_id = auth.uid() or public.is_admin() or public.is_my_region_member(user_id));
drop policy if exists sched_spv_write on public.on_call_schedules;
create policy sched_spv_write on public.on_call_schedules for all to authenticated
  using (public.is_admin() or public.is_my_region_member(user_id))
  with check (public.is_admin() or public.is_my_region_member(user_id));

-- attendances
drop policy if exists att_read on public.attendances;
create policy att_read on public.attendances for select to authenticated
  using (user_id = auth.uid() or public.is_admin()
      or public.is_my_region_member(user_id) or public.is_my_intern(user_id));
drop policy if exists att_insert_own on public.attendances;
-- Absen masuk hanya lewat RPC do_clock_in (waktu/status dari server); insert langsung hanya Admin/HR.
create policy att_insert_own on public.attendances for insert to authenticated
  with check (public.is_admin());
drop policy if exists att_update on public.attendances;
create policy att_update on public.attendances for update to authenticated
  using (public.is_admin() or public.is_my_region_member(user_id) or public.is_my_intern(user_id))
  with check (public.is_admin() or public.is_my_region_member(user_id) or public.is_my_intern(user_id));

-- leave_requests
drop policy if exists leave_read on public.leave_requests;
create policy leave_read on public.leave_requests for select to authenticated
  using (user_id = auth.uid() or public.is_admin()
      or public.is_my_region_member(user_id) or public.is_my_intern(user_id));
drop policy if exists leave_insert_own on public.leave_requests;
create policy leave_insert_own on public.leave_requests for insert to authenticated
  with check (user_id = auth.uid() and status = 'menunggu');
drop policy if exists leave_cancel_own on public.leave_requests;
create policy leave_cancel_own on public.leave_requests for update to authenticated
  using (user_id = auth.uid() and status = 'menunggu')
  with check (user_id = auth.uid() and status = 'dibatalkan');
drop policy if exists leave_review on public.leave_requests;
create policy leave_review on public.leave_requests for update to authenticated
  using (public.is_admin() or public.is_my_region_member(user_id) or public.is_my_intern(user_id))
  with check (public.is_admin() or public.is_my_region_member(user_id) or public.is_my_intern(user_id));

-- intern_logbooks
drop policy if exists log_read on public.intern_logbooks;
create policy log_read on public.intern_logbooks for select to authenticated
  using (intern_id = auth.uid() or public.is_admin() or public.is_my_intern(intern_id));
drop policy if exists log_insert_own on public.intern_logbooks;
create policy log_insert_own on public.intern_logbooks for insert to authenticated
  with check (intern_id = auth.uid());
drop policy if exists log_update_own on public.intern_logbooks;
create policy log_update_own on public.intern_logbooks for update to authenticated
  using (intern_id = auth.uid() and status = 'dikembalikan')
  with check (intern_id = auth.uid());
drop policy if exists log_review on public.intern_logbooks;
create policy log_review on public.intern_logbooks for update to authenticated
  using (public.is_admin() or public.is_my_intern(intern_id))
  with check (public.is_admin() or public.is_my_intern(intern_id));

-- intern_evaluations
drop policy if exists eval_read on public.intern_evaluations;
create policy eval_read on public.intern_evaluations for select to authenticated
  using (public.is_admin() or public.is_my_intern(intern_id));
drop policy if exists eval_write on public.intern_evaluations;
create policy eval_write on public.intern_evaluations for all to authenticated
  using (public.is_admin() or public.is_my_intern(intern_id))
  with check (public.is_admin() or public.is_my_intern(intern_id));

-- announcements
drop policy if exists ann_read on public.announcements;
create policy ann_read on public.announcements for select to authenticated
  using (public.is_admin() or region_id = public.my_region());
drop policy if exists ann_write on public.announcements;
create policy ann_write on public.announcements for insert to authenticated
  with check (public.is_admin() or (public.my_role() = 'supervisor' and region_id = public.my_region()));

-- notifications
drop policy if exists notif_own on public.notifications;
create policy notif_own on public.notifications for select to authenticated using (user_id = auth.uid());
drop policy if exists notif_own_update on public.notifications;
create policy notif_own_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- audit_logs: hanya admin
drop policy if exists audit_admin_read on public.audit_logs;
create policy audit_admin_read on public.audit_logs for select to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------
-- 11. STORAGE (bucket privat)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('selfies','selfies', false)
  on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('attachments','attachments', false)
  on conflict (id) do nothing;

-- Path file: <user_id>/<nama_file>
drop policy if exists "selfies_insert_own" on storage.objects;
create policy "selfies_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'selfies' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "selfies_read" on storage.objects;
create policy "selfies_read" on storage.objects for select to authenticated
  using (bucket_id = 'selfies' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.is_admin()
    or public.is_my_region_member(((storage.foldername(name))[1])::uuid)
    or public.is_my_intern(((storage.foldername(name))[1])::uuid)));

drop policy if exists "attach_insert_own" on storage.objects;
create policy "attach_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "attach_read" on storage.objects;
create policy "attach_read" on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.is_admin()
    or public.is_my_region_member(((storage.foldername(name))[1])::uuid)
    or public.is_my_intern(((storage.foldername(name))[1])::uuid)));

-- Realtime untuk notifikasi
alter publication supabase_realtime add table public.notifications;

-- =====================================================================
-- 12. DATA MASTER AWAL (aman untuk produksi)
-- =====================================================================
insert into public.regions (name, timezone, office_lat, office_lng, radius_meters) values
  ('Makassar','Asia/Makassar', null, null, 200),
  ('Morowali','Asia/Makassar', null, null, 200),
  ('Kendari', 'Asia/Makassar', null, null, 200),
  ('Sorong',  'Asia/Jayapura', null, null, 200),
  ('Ternate', 'Asia/Jayapura', null, null, 200)
on conflict (name) do nothing;

insert into public.work_settings (region_id, start_time, end_time, late_tolerance_minutes)
select null, '08:00', '17:00', 15 where not exists (select 1 from public.work_settings);

insert into public.request_types (code, label) values
  ('izin','Izin'), ('sakit','Sakit'), ('cuti','Cuti')
on conflict (code) do nothing;

-- Fungsi seed: buat akun auth + identity + profil
create or replace function public.seed_user(
  p_code text, p_name text, p_role text, p_password text,
  p_region text default null, p_sup_code text default null,
  p_division text default null, p_institution text default null,
  p_start date default null, p_end date default null
) returns uuid
language plpgsql security definer set search_path = public, auth, extensions as
$$
declare
  uid uuid; em text := lower(p_code) || '@sihadir.internal';
  rid integer; sup uuid;
begin
  select id into uid from auth.users where email = em;
  if uid is null then
    uid := gen_random_uuid();
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, email_change, email_change_token_new, recovery_token)
    values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em,
      crypt(p_password, gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', p_name),
      now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), uid, uid::text,
      jsonb_build_object('sub', uid::text, 'email', em), 'email', now(), now(), now());
  end if;

  select id into rid from public.regions where name = p_region;
  select id into sup from public.profiles where user_code = p_sup_code;

  insert into public.profiles (id, user_code, full_name, email, role, region_id, supervisor_id,
                               division, institution, internship_start, internship_end)
  values (uid, p_code, p_name, em, p_role, rid, sup, p_division, p_institution, p_start, p_end)
  on conflict (id) do nothing;
  return uid;
end;
$$;

-- =====================================================================
-- 13. FUNGSI ADMIN (dipanggil dari aplikasi; hanya Admin/HR)
-- =====================================================================
create or replace function public.admin_create_user(
  p_code text, p_name text, p_role text, p_password text,
  p_region_id integer default null, p_sup_code text default null,
  p_division text default null, p_institution text default null,
  p_start date default null, p_end date default null, p_phone text default null
) returns uuid
language plpgsql security definer set search_path = public, auth, extensions as
$$
declare uid uuid; rname text;
begin
  if not public.is_admin() then raise exception 'Hanya Admin/HR yang dapat membuat akun'; end if;
  if p_role not in ('pegawai_on_call','supervisor','peserta_magang','pembimbing','admin_hr') then
    raise exception 'Peran tidak valid: %', p_role;
  end if;
  if length(coalesce(p_password,'')) < 5 then raise exception 'Kata sandi minimal 5 karakter'; end if;
  if exists (select 1 from public.profiles where user_code = p_code) then
    raise exception 'ID/NIP % sudah terdaftar', p_code;
  end if;
  select name into rname from public.regions where id = p_region_id;
  uid := public.seed_user(p_code, p_name, p_role, p_password, rname, p_sup_code,
                          p_division, p_institution, p_start, p_end);
  update public.profiles set phone = p_phone where id = uid;
  return uid;
end;
$$;

create or replace function public.admin_reset_password(p_user uuid, p_password text)
returns void
language plpgsql security definer set search_path = public, auth, extensions as
$$
begin
  if not public.is_admin() then raise exception 'Hanya Admin/HR yang dapat mereset kata sandi'; end if;
  if length(coalesce(p_password,'')) < 5 then raise exception 'Kata sandi minimal 5 karakter'; end if;
  update auth.users set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now()
   where id = p_user;
end;
$$;

-- Keamanan: fungsi internal tidak boleh dipanggil langsung dari klien
revoke execute on function public.seed_user(text,text,text,text,text,text,text,text,date,date) from public, anon, authenticated;
revoke execute on function public.send_reminders() from public, anon, authenticated;
revoke execute on function public.admin_create_user(text,text,text,text,integer,text,text,text,date,date,text) from public, anon;
revoke execute on function public.admin_reset_password(uuid,text) from public, anon;
grant execute on function public.admin_create_user(text,text,text,text,integer,text,text,text,date,date,text) to authenticated;
grant execute on function public.admin_reset_password(uuid,text) to authenticated;

-- =====================================================================
-- 14. PATCH KEAMANAN (sama dengan supabase/security_patch.sql)
-- =====================================================================
-- =====================================================================
-- SI HADIR - PATCH KEAMANAN (idempotent; aman dijalankan berulang kali)
-- Jalankan di Supabase SQL Editor SETELAH schema.sql.
-- Untuk database yang sudah berjalan: cukup jalankan file ini sekali.
-- (Isi file ini juga sudah ditambahkan di akhir schema.sql untuk instalasi baru.)
--
-- Yang diperbaiki:
--  1. Akun nonaktif masih bisa akses API  -> dicek di server + di-ban di Auth
--  2. Peserta magang bisa menyetujui logbook sendiri (RLS terlalu longgar)
--  3. Pengajuan bisa diisi kolom reviewer/lampiran milik orang lain
--  4. Supervisor bisa mengubah kolom absensi apa pun -> dibatasi kolomnya
--  5. Validasi server untuk absen (lokasi, path foto, radius kantor)
--  6. Fungsi RPC bisa dipanggil anon -> dicabut
--  7. Bucket storage tanpa batas ukuran/tipe file
--  8. Kata sandi minimal 5 karakter, validasi kode pengguna
--  9. Proteksi agar admin aktif terakhir tidak bisa dinonaktifkan/diturunkan
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Fungsi bantu RLS: hanya akun AKTIF yang dianggap punya peran
-- ---------------------------------------------------------------------
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as
$$ select role from public.profiles where id = auth.uid() and is_active $$;

create or replace function public.my_region() returns integer
language sql stable security definer set search_path = public as
$$ select region_id from public.profiles where id = auth.uid() and is_active $$;

create or replace function public.my_supervisor() returns uuid
language sql stable security definer set search_path = public as
$$ select supervisor_id from public.profiles where id = auth.uid() and is_active $$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce((select role = 'admin_hr' and is_active from public.profiles where id = auth.uid()), false) $$;

create or replace function public.is_active_user() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce((select is_active from public.profiles where id = auth.uid()), false) $$;

create or replace function public.is_my_region_member(p_user uuid) returns boolean
language sql stable security definer set search_path = public as
$$
  select exists (
    select 1 from public.profiles me, public.profiles u
    where me.id = auth.uid() and me.is_active and me.role = 'supervisor'
      and u.id = p_user and u.role = 'pegawai_on_call'
      and u.region_id is not distinct from me.region_id
  )
$$;

create or replace function public.is_my_intern(p_user uuid) returns boolean
language sql stable security definer set search_path = public as
$$
  select exists (
    select 1 from public.profiles me, public.profiles u
    where me.id = auth.uid() and me.is_active and me.role in ('pembimbing','admin_hr')
      and u.id = p_user and u.role = 'peserta_magang'
      and u.supervisor_id = me.id
  )
$$;

-- ---------------------------------------------------------------------
-- 2. Nonaktifkan akun = ban di Supabase Auth + cabut sesi
-- ---------------------------------------------------------------------
create or replace function public.trg_profile_active_sync() returns trigger
language plpgsql security definer set search_path = public, auth as
$$
begin
  if new.is_active is distinct from old.is_active then
    if not new.is_active then
      update auth.users set banned_until = 'infinity' where id = new.id;
      if to_regclass('auth.sessions') is not null then
        execute 'delete from auth.sessions where user_id = $1' using new.id;
      end if;
    else
      update auth.users set banned_until = null where id = new.id;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists profile_active_sync on public.profiles;
create trigger profile_active_sync after update of is_active on public.profiles
  for each row execute function public.trg_profile_active_sync();

-- Admin aktif terakhir tidak boleh dinonaktifkan / diturunkan perannya
create or replace function public.trg_protect_last_admin() returns trigger
language plpgsql security definer set search_path = public as
$$
begin
  if old.role = 'admin_hr' and old.is_active
     and (new.role <> 'admin_hr' or not new.is_active)
     and not exists (select 1 from public.profiles
                      where role = 'admin_hr' and is_active and id <> old.id) then
    raise exception 'Tidak bisa menonaktifkan/mengubah Admin/HR aktif terakhir';
  end if;
  return new;
end;
$$;
drop trigger if exists protect_last_admin on public.profiles;
create trigger protect_last_admin before update on public.profiles
  for each row execute function public.trg_protect_last_admin();

-- ---------------------------------------------------------------------
-- 3. Pembatas kolom: pengguna biasa/reviewer hanya boleh mengubah kolom tertentu
--    (hanya berlaku untuk request lewat API; RPC security definer & SQL Editor tidak terpengaruh)
-- ---------------------------------------------------------------------
create or replace function public.trg_restrict_cols() returns trigger
language plpgsql set search_path = public as
$$
declare allowed text[] := tg_argv;
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if public.is_admin() then return new; end if;
  if (to_jsonb(new) - allowed) is distinct from (to_jsonb(old) - allowed) then
    raise exception 'Perubahan kolom ini tidak diizinkan';
  end if;
  return new;
end;
$$;

drop trigger if exists restrict_cols_att on public.attendances;
create trigger restrict_cols_att before update on public.attendances
  for each row execute function public.trg_restrict_cols('schedule_confirm_status','is_flagged','flag_note');

drop trigger if exists restrict_cols_leave on public.leave_requests;
create trigger restrict_cols_leave before update on public.leave_requests
  for each row execute function public.trg_restrict_cols('status','reviewer_id','reviewer_capacity','reviewer_note','reviewed_at','is_escalated');

drop trigger if exists restrict_cols_notif on public.notifications;
create trigger restrict_cols_notif before update on public.notifications
  for each row execute function public.trg_restrict_cols('is_read');

-- ---------------------------------------------------------------------
-- 4. Perketat policy RLS
-- ---------------------------------------------------------------------
-- Pengajuan: pemohon tidak boleh mengisi kolom reviewer; lampiran harus di folder sendiri
drop policy if exists leave_insert_own on public.leave_requests;
create policy leave_insert_own on public.leave_requests for insert to authenticated
  with check (
    user_id = auth.uid() and public.is_active_user()
    and status = 'menunggu'
    and reviewer_id is null and reviewer_capacity is null and reviewer_note is null
    and reviewed_at is null and not is_escalated
    and (attachment_url is null or attachment_url like auth.uid()::text || '/%')
  );

drop policy if exists leave_cancel_own on public.leave_requests;
create policy leave_cancel_own on public.leave_requests for update to authenticated
  using (user_id = auth.uid() and status = 'menunggu' and public.is_active_user())
  with check (user_id = auth.uid() and status = 'dibatalkan');

-- Logbook: peserta hanya boleh mengirim berstatus 'menunggu' (tidak bisa menyetujui sendiri)
drop policy if exists log_insert_own on public.intern_logbooks;
create policy log_insert_own on public.intern_logbooks for insert to authenticated
  with check (
    intern_id = auth.uid() and public.is_active_user()
    and public.my_role() = 'peserta_magang'
    and status = 'menunggu' and reviewer_note is null
    and supervisor_id is not distinct from public.my_supervisor()
  );

drop policy if exists log_update_own on public.intern_logbooks;
create policy log_update_own on public.intern_logbooks for update to authenticated
  using (intern_id = auth.uid() and status = 'dikembalikan' and public.is_active_user())
  with check (intern_id = auth.uid() and status = 'menunggu');

-- Jadwal on-call: akun aktif saja
drop policy if exists sched_spv_write on public.on_call_schedules;
create policy sched_spv_write on public.on_call_schedules for all to authenticated
  using (public.is_admin() or public.is_my_region_member(user_id))
  with check (public.is_admin() or public.is_my_region_member(user_id));

-- Batas panjang teks (NOT VALID: tidak mengganggu data lama)
do $$
begin
  begin
    alter table public.leave_requests add constraint leave_dates_ok check (end_date >= start_date) not valid;
  exception when duplicate_object then null; end;
  begin
    alter table public.leave_requests add constraint leave_reason_len check (length(reason) <= 1000) not valid;
  exception when duplicate_object then null; end;
  begin
    alter table public.intern_logbooks add constraint log_activity_len check (length(activity) <= 3000 and length(coalesce(work_output,'')) <= 3000) not valid;
  exception when duplicate_object then null; end;
  begin
    alter table public.announcements add constraint ann_len check (length(title) <= 200 and length(body) <= 5000) not valid;
  exception when duplicate_object then null; end;
  begin
    alter table public.attendances add constraint att_note_len check (length(coalesce(user_note,'')) <= 500 and length(coalesce(site_name,'')) <= 200) not valid;
  exception when duplicate_object then null; end;
end $$;

-- ---------------------------------------------------------------------
-- 5. Absen: validasi server-side (+ penandaan otomatis di luar radius kantor)
-- ---------------------------------------------------------------------
create or replace function public.haversine_m(lat1 double precision, lng1 double precision,
                                              lat2 double precision, lng2 double precision)
returns double precision language sql immutable as
$$
  select 2 * 6371000 * asin(sqrt(
    sin(radians(lat2 - lat1) / 2) ^ 2 +
    cos(radians(lat1)) * cos(radians(lat2)) * sin(radians(lng2 - lng1) / 2) ^ 2))
$$;

create or replace function public.do_clock_in(
  p_location_type text, p_site_name text,
  p_lat double precision, p_lng double precision, p_accuracy double precision,
  p_photo_url text, p_note text
) returns public.attendances
language plpgsql security definer set search_path = public as
$$
declare
  me public.profiles;
  reg public.regions;
  tz text;
  ws public.work_settings;
  local_now timestamp;
  local_date date;
  scheduled boolean := true;
  sched public.on_call_schedules;
  st text := 'tepat_waktu';
  start_t time;
  loc text;
  dist double precision;
  flagged boolean := false;
  fnote text := null;
  row_out public.attendances;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null then raise exception 'Profil tidak ditemukan'; end if;
  if not me.is_active then raise exception 'Akun dinonaktifkan'; end if;
  if me.role not in ('pegawai_on_call','peserta_magang') then
    raise exception 'Peran ini tidak melakukan absen';
  end if;

  -- validasi input
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Koordinat GPS tidak valid';
  end if;
  if p_photo_url is null or p_photo_url not like me.id::text || '/%' then
    raise exception 'Foto selfie tidak valid';
  end if;
  loc := coalesce(p_location_type, case when me.role = 'pegawai_on_call' then 'wilayah' else 'kantor' end);
  if loc not in ('kantor','site','wilayah') then raise exception 'Jenis lokasi tidak valid'; end if;
  if length(coalesce(p_note,'')) > 500 or length(coalesce(p_site_name,'')) > 200 then
    raise exception 'Catatan/nama site terlalu panjang';
  end if;

  select * into reg from public.regions where id = me.region_id;
  tz := coalesce(reg.timezone, 'Asia/Makassar');
  local_now := now() at time zone tz;
  local_date := local_now::date;

  select * into ws from public.work_settings
   where region_id = me.region_id or region_id is null
   order by region_id nulls last limit 1;

  start_t := coalesce(ws.start_time, '08:00'::time);

  if me.role = 'pegawai_on_call' then
    select * into sched from public.on_call_schedules
     where user_id = me.id and duty_date = local_date;
    if sched.id is null or sched.status = 'libur' then scheduled := false; end if;
    if sched.id is not null then start_t := sched.start_time; end if;
  end if;

  if local_now::time > start_t + make_interval(mins => coalesce(ws.late_tolerance_minutes, 15)) then
    st := 'terlambat';
  end if;

  -- cek radius kantor di server (hanya bila koordinat kantor sudah diisi)
  if loc = 'kantor' and reg.office_lat is not null and reg.office_lng is not null then
    dist := public.haversine_m(p_lat, p_lng, reg.office_lat, reg.office_lng);
    if dist > coalesce(reg.radius_meters, 200) then
      flagged := true;
      fnote := 'Otomatis: di luar radius kantor (' || round(dist)::int || ' m dari titik kantor)';
    end if;
  end if;

  insert into public.attendances (
    user_id, role_type, region_id, attendance_date, location_type, site_name,
    clock_in_at, clock_in_lat, clock_in_lng, clock_in_accuracy, clock_in_photo_url,
    status, is_outside_schedule, schedule_confirm_status, user_note, is_flagged, flag_note
  ) values (
    me.id,
    case when me.role = 'pegawai_on_call' then 'on_call' else 'magang' end,
    me.region_id, local_date, loc, p_site_name,
    now(), p_lat, p_lng, p_accuracy, p_photo_url,
    st, not scheduled, case when scheduled then 'approved' else 'pending' end, p_note, flagged, fnote
  ) returning * into row_out;

  if not scheduled and me.supervisor_id is not null then
    insert into public.notifications(user_id, title, body, link)
    values (me.supervisor_id, 'Absen di luar jadwal',
            me.full_name || ' absen di luar jadwal dan menunggu konfirmasi.', '/persetujuan');
  end if;

  return row_out;
end;
$$;

create or replace function public.do_clock_out(
  p_lat double precision, p_lng double precision, p_accuracy double precision,
  p_photo_url text
) returns public.attendances
language plpgsql security definer set search_path = public as
$$
declare
  me public.profiles;
  tz text;
  local_date date;
  row_out public.attendances;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null then raise exception 'Profil tidak ditemukan'; end if;
  if not me.is_active then raise exception 'Akun dinonaktifkan'; end if;
  if me.role not in ('pegawai_on_call','peserta_magang') then
    raise exception 'Peran ini tidak melakukan absen';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Koordinat GPS tidak valid';
  end if;
  if p_photo_url is null or p_photo_url not like me.id::text || '/%' then
    raise exception 'Foto selfie tidak valid';
  end if;

  select timezone into tz from public.regions where id = me.region_id;
  local_date := (now() at time zone coalesce(tz, 'Asia/Makassar'))::date;

  update public.attendances
     set clock_out_at = now(), clock_out_lat = p_lat, clock_out_lng = p_lng,
         clock_out_accuracy = p_accuracy, clock_out_photo_url = p_photo_url
   where user_id = me.id and attendance_date = local_date and clock_out_at is null
   returning * into row_out;

  if row_out.id is null then raise exception 'Belum absen masuk hari ini atau sudah absen pulang'; end if;
  return row_out;
end;
$$;

-- ---------------------------------------------------------------------
-- 6. Fungsi admin: kata sandi kuat, validasi kode, cabut sesi saat reset
-- ---------------------------------------------------------------------
create or replace function public.admin_create_user(
  p_code text, p_name text, p_role text, p_password text,
  p_region_id integer default null, p_sup_code text default null,
  p_division text default null, p_institution text default null,
  p_start date default null, p_end date default null, p_phone text default null
) returns uuid
language plpgsql security definer set search_path = public, auth, extensions as
$$
declare uid uuid; rname text;
begin
  if not public.is_admin() then raise exception 'Hanya Admin/HR yang dapat membuat akun'; end if;
  if p_role not in ('pegawai_on_call','supervisor','peserta_magang','pembimbing','admin_hr') then
    raise exception 'Peran tidak valid: %', p_role;
  end if;
  if p_code is null or p_code !~ '^[A-Za-z0-9._-]{3,40}$' then
    raise exception 'ID/NIP hanya boleh huruf, angka, titik, garis bawah, strip (3-40 karakter)';
  end if;
  if length(coalesce(p_name,'')) not between 1 and 150 then raise exception 'Nama tidak valid'; end if;
  if length(coalesce(p_password,'')) < 5 then raise exception 'Kata sandi minimal 5 karakter'; end if;
  if exists (select 1 from public.profiles where lower(user_code) = lower(p_code)) then
    raise exception 'ID/NIP % sudah terdaftar', p_code;
  end if;
  select name into rname from public.regions where id = p_region_id;
  uid := public.seed_user(p_code, p_name, p_role, p_password, rname, p_sup_code,
                          p_division, p_institution, p_start, p_end);
  update public.profiles set phone = p_phone where id = uid;
  return uid;
end;
$$;

create or replace function public.admin_reset_password(p_user uuid, p_password text)
returns void
language plpgsql security definer set search_path = public, auth, extensions as
$$
begin
  if not public.is_admin() then raise exception 'Hanya Admin/HR yang dapat mereset kata sandi'; end if;
  if length(coalesce(p_password,'')) < 5 then raise exception 'Kata sandi minimal 5 karakter'; end if;
  update auth.users set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now()
   where id = p_user;
  -- paksa login ulang di semua perangkat
  if to_regclass('auth.sessions') is not null then
    execute 'delete from auth.sessions where user_id = $1' using p_user;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Hak eksekusi fungsi: anon TIDAK boleh memanggil apa pun
-- ---------------------------------------------------------------------
revoke execute on function public.seed_user(text,text,text,text,text,text,text,text,date,date) from public, anon, authenticated;
revoke execute on function public.send_reminders() from public, anon, authenticated;

revoke execute on function public.admin_create_user(text,text,text,text,integer,text,text,text,date,date,text) from public, anon;
revoke execute on function public.admin_reset_password(uuid,text) from public, anon;
grant  execute on function public.admin_create_user(text,text,text,text,integer,text,text,text,date,date,text) to authenticated;
grant  execute on function public.admin_reset_password(uuid,text) to authenticated;

revoke execute on function public.do_clock_in(text,text,double precision,double precision,double precision,text,text) from public, anon;
revoke execute on function public.do_clock_out(double precision,double precision,double precision,text) from public, anon;
grant  execute on function public.do_clock_in(text,text,double precision,double precision,double precision,text,text) to authenticated;
grant  execute on function public.do_clock_out(double precision,double precision,double precision,text) to authenticated;

revoke execute on function public.server_now() from public, anon;
revoke execute on function public.my_role() from public, anon;
revoke execute on function public.my_region() from public, anon;
revoke execute on function public.my_supervisor() from public, anon;
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.is_active_user() from public, anon;
revoke execute on function public.is_my_region_member(uuid) from public, anon;
revoke execute on function public.is_my_intern(uuid) from public, anon;
grant  execute on function public.server_now() to authenticated;
grant  execute on function public.my_role() to authenticated;
grant  execute on function public.my_region() to authenticated;
grant  execute on function public.my_supervisor() to authenticated;
grant  execute on function public.is_admin() to authenticated;
grant  execute on function public.is_active_user() to authenticated;
grant  execute on function public.is_my_region_member(uuid) to authenticated;
grant  execute on function public.is_my_intern(uuid) to authenticated;
revoke execute on function public.haversine_m(double precision,double precision,double precision,double precision) from public, anon;
grant  execute on function public.haversine_m(double precision,double precision,double precision,double precision) to authenticated;

-- ---------------------------------------------------------------------
-- 8. Storage: batas ukuran & tipe file, hanya akun aktif yang boleh unggah
-- ---------------------------------------------------------------------
update storage.buckets set file_size_limit = 2 * 1024 * 1024,
       allowed_mime_types = array['image/jpeg'] where id = 'selfies';
update storage.buckets set file_size_limit = 5 * 1024 * 1024,
       allowed_mime_types = array['image/jpeg','image/png','image/webp','application/pdf'] where id = 'attachments';

drop policy if exists "selfies_insert_own" on storage.objects;
create policy "selfies_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'selfies' and (storage.foldername(name))[1] = auth.uid()::text and public.is_active_user());

drop policy if exists "attach_insert_own" on storage.objects;
create policy "attach_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text and public.is_active_user());

-- =====================================================================
-- 15. ABSEN LAPANGAN: WFO / On Site / Dinas Luar (sama dengan supabase/field_attendance.sql)
-- =====================================================================
-- =====================================================================
-- SI HADIR - ABSEN LAPANGAN: WFO / On Site / Dinas Luar
-- Jalankan di Supabase SQL Editor SETELAH schema.sql + security_patch.sql
-- (aman diulang; untuk instalasi baru sudah ikut di akhir schema.sql).
--
-- Logika:
--  * WFO (kantor)      : GPS dicek terhadap titik & radius kantor wilayah.
--  * On Site (site)    : pilih site terdaftar (punya titik & radius) -> dicek radius.
--                        Site belum terdaftar -> nama + catatan wajib, otomatis
--                        ditandai "perlu verifikasi" untuk supervisor/pembimbing.
--  * Dinas Luar (wilayah): keliling/perjalanan tanpa lokasi tetap -> catatan tujuan wajib.
--  Semua mode tetap wajib GPS + selfie. Di luar radius = absen TETAP tercatat
--  tetapi ditandai (is_flagged) agar bisa ditinjau, bukan ditolak.
--  Akurasi GPS rendah diberi kelonggaran (maks. 100 m) agar tidak salah tandai.
-- =====================================================================

-- 1. Koordinat & radius per site
alter table public.sites add column if not exists lat double precision;
alter table public.sites add column if not exists lng double precision;
alter table public.sites add column if not exists radius_meters integer not null default 300;

do $$
begin
  begin
    alter table public.sites add constraint sites_geo_ok check (
      (lat is null or lat between -90 and 90) and (lng is null or lng between -180 and 180)
      and radius_meters between 20 and 5000) not valid;
  exception when duplicate_object then null; end;
end $$;

-- 2. Absensi mencatat site yang dipilih
alter table public.attendances add column if not exists site_id integer references public.sites(id) on delete set null;

-- 3. Fungsi absen masuk (menambah parameter p_site_id)
drop function if exists public.do_clock_in(text,text,double precision,double precision,double precision,text,text);

create or replace function public.do_clock_in(
  p_location_type text, p_site_name text,
  p_lat double precision, p_lng double precision, p_accuracy double precision,
  p_photo_url text, p_note text,
  p_site_id integer default null
) returns public.attendances
language plpgsql security definer set search_path = public as
$$
declare
  me public.profiles;
  reg public.regions;
  st_site public.sites;
  tz text;
  ws public.work_settings;
  local_now timestamp;
  local_date date;
  scheduled boolean := true;
  sched public.on_call_schedules;
  st text := 'tepat_waktu';
  start_t time;
  loc text;
  sname text := null;
  sid integer := null;
  dist double precision;
  slack double precision := least(greatest(coalesce(p_accuracy, 0), 0), 100);
  flagged boolean := false;
  fnote text := null;
  row_out public.attendances;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null then raise exception 'Profil tidak ditemukan'; end if;
  if not me.is_active then raise exception 'Akun dinonaktifkan'; end if;
  if me.role not in ('pegawai_on_call','peserta_magang') then
    raise exception 'Peran ini tidak melakukan absen';
  end if;

  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Koordinat GPS tidak valid';
  end if;
  if p_photo_url is null or p_photo_url not like me.id::text || '/%' then
    raise exception 'Foto selfie tidak valid';
  end if;
  loc := coalesce(p_location_type, case when me.role = 'pegawai_on_call' then 'wilayah' else 'kantor' end);
  if loc not in ('kantor','site','wilayah') then raise exception 'Jenis lokasi tidak valid'; end if;
  if length(coalesce(p_note,'')) > 500 or length(coalesce(p_site_name,'')) > 200 then
    raise exception 'Catatan/nama site terlalu panjang';
  end if;

  select * into reg from public.regions where id = me.region_id;

  -- ---- aturan per mode ----
  if loc = 'kantor' then
    if reg.office_lat is not null and reg.office_lng is not null then
      dist := public.haversine_m(p_lat, p_lng, reg.office_lat, reg.office_lng);
      if dist - slack > coalesce(reg.radius_meters, 200) then
        flagged := true;
        fnote := 'WFO di luar radius kantor (' || round(dist)::int || ' m dari titik kantor)';
      end if;
    end if;

  elsif loc = 'site' then
    if p_site_id is not null then
      select * into st_site from public.sites
       where id = p_site_id and is_active and (region_id is null or region_id is not distinct from me.region_id);
      if st_site.id is null then raise exception 'Site tidak ditemukan atau tidak aktif'; end if;
      sid := st_site.id;
      sname := st_site.name;
      if st_site.lat is not null and st_site.lng is not null then
        dist := public.haversine_m(p_lat, p_lng, st_site.lat, st_site.lng);
        if dist - slack > st_site.radius_meters then
          flagged := true;
          fnote := 'On Site di luar radius ' || st_site.name || ' (' || round(dist)::int || ' m dari titik site)';
        end if;
      end if;
    else
      sname := btrim(coalesce(p_site_name, ''));
      if length(sname) < 3 then raise exception 'Nama site wajib diisi (min. 3 karakter)'; end if;
      if length(btrim(coalesce(p_note, ''))) < 5 then raise exception 'Catatan wajib diisi untuk lokasi site yang belum terdaftar'; end if;
      flagged := true;
      fnote := 'Site belum terdaftar: ' || sname || ' (perlu verifikasi)';
    end if;

  else -- wilayah / dinas luar
    if length(btrim(coalesce(p_note, ''))) < 5 then
      raise exception 'Tujuan / aktivitas dinas luar wajib diisi pada catatan';
    end if;
  end if;

  tz := coalesce(reg.timezone, 'Asia/Makassar');
  local_now := now() at time zone tz;
  local_date := local_now::date;

  select * into ws from public.work_settings
   where region_id = me.region_id or region_id is null
   order by region_id nulls last limit 1;
  start_t := coalesce(ws.start_time, '08:00'::time);

  if me.role = 'pegawai_on_call' then
    select * into sched from public.on_call_schedules
     where user_id = me.id and duty_date = local_date;
    if sched.id is null or sched.status = 'libur' then scheduled := false; end if;
    if sched.id is not null then start_t := sched.start_time; end if;
  end if;

  if local_now::time > start_t + make_interval(mins => coalesce(ws.late_tolerance_minutes, 15)) then
    st := 'terlambat';
  end if;

  insert into public.attendances (
    user_id, role_type, region_id, attendance_date, location_type, site_name, site_id,
    clock_in_at, clock_in_lat, clock_in_lng, clock_in_accuracy, clock_in_photo_url,
    status, is_outside_schedule, schedule_confirm_status, user_note, is_flagged, flag_note
  ) values (
    me.id,
    case when me.role = 'pegawai_on_call' then 'on_call' else 'magang' end,
    me.region_id, local_date, loc, sname, sid,
    now(), p_lat, p_lng, p_accuracy, p_photo_url,
    st, not scheduled, case when scheduled then 'approved' else 'pending' end, p_note, flagged, fnote
  ) returning * into row_out;

  if not scheduled and me.supervisor_id is not null then
    insert into public.notifications(user_id, title, body, link)
    values (me.supervisor_id, 'Absen di luar jadwal',
            me.full_name || ' absen di luar jadwal dan menunggu konfirmasi.', '/persetujuan');
  end if;

  return row_out;
end;
$$;

revoke execute on function public.do_clock_in(text,text,double precision,double precision,double precision,text,text,integer) from public, anon;
grant  execute on function public.do_clock_in(text,text,double precision,double precision,double precision,text,text,integer) to authenticated;

-- =====================================================================
-- 16. PERSETUJUAN ABSEN OLEH SPV (sama dengan supabase/attendance_approval.sql)
-- =====================================================================
-- =====================================================================
-- SI HADIR - PERSETUJUAN ABSEN OLEH SPV (clock in & clock out)
-- Jalankan di Supabase SQL Editor SETELAH schema.sql + security_patch.sql
-- + field_attendance.sql (aman diulang; instalasi baru sudah ikut di schema.sql).
--
-- Alur:
--  1. Pegawai clock in  -> status persetujuan masuk = 'pending'  -> SPV setujui / tolak
--  2. Pegawai clock out -> status persetujuan pulang = 'pending' -> SPV setujui / tolak
--  * Tolak WAJIB disertai alasan. Setelah ditolak, pegawai dapat mengirim ulang.
--  * Clock in ditolak -> status hari itu menjadi 'alfa' sampai dikirim ulang.
--  * Clock out boleh dikirim walau clock in masih menunggu (pekerja lapangan tidak tertahan).
--  * Yang berwenang: SPV wilayah yang sama (pegawai on-call), pembimbing (peserta magang),
--    dan Admin/HR. Tidak bisa menyetujui absen sendiri.
--  * Data lama otomatis dianggap 'approved'.
-- =====================================================================

-- 1. Kolom persetujuan
alter table public.attendances add column if not exists clock_in_approval text not null default 'approved';
alter table public.attendances alter column clock_in_approval set default 'pending';
alter table public.attendances add column if not exists clock_in_reviewed_by uuid references public.profiles(id) on delete set null;
alter table public.attendances add column if not exists clock_in_reviewed_at timestamptz;
alter table public.attendances add column if not exists clock_in_review_note text;

alter table public.attendances add column if not exists clock_out_approval text;
alter table public.attendances add column if not exists clock_out_reviewed_by uuid references public.profiles(id) on delete set null;
alter table public.attendances add column if not exists clock_out_reviewed_at timestamptz;
alter table public.attendances add column if not exists clock_out_review_note text;

update public.attendances set clock_out_approval = 'approved'
 where clock_out_at is not null and clock_out_approval is null;

do $$
begin
  begin
    alter table public.attendances add constraint att_in_appr_chk check (clock_in_approval in ('pending','approved','rejected'));
  exception when duplicate_object then null; end;
  begin
    alter table public.attendances add constraint att_out_appr_chk check (clock_out_approval is null or clock_out_approval in ('pending','approved','rejected'));
  exception when duplicate_object then null; end;
  begin
    alter table public.attendances add constraint att_review_note_len check (length(coalesce(clock_in_review_note,'')) <= 500 and length(coalesce(clock_out_review_note,'')) <= 500);
  exception when duplicate_object then null; end;
end $$;

create index if not exists att_in_pending_idx  on public.attendances(attendance_date) where clock_in_approval = 'pending';
create index if not exists att_out_pending_idx on public.attendances(attendance_date) where clock_out_approval = 'pending';

-- 2. Siapa yang berwenang menilai absen seorang pegawai
create or replace function public.can_review_att(p_user uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select public.is_admin() or public.is_my_region_member(p_user) or public.is_my_intern(p_user) $$;

-- 3. Setujui / tolak (satu pintu, security definer)
create or replace function public.review_attendance(
  p_id uuid, p_part text, p_approve boolean, p_note text default null
) returns public.attendances
language plpgsql security definer set search_path = public as
$$
declare
  a public.attendances;
  n text := nullif(btrim(coalesce(p_note, '')), '');
  part_label text;
begin
  if not public.is_active_user() then raise exception 'Akun dinonaktifkan'; end if;
  if p_part not in ('in','out') then raise exception 'Bagian absen tidak valid'; end if;
  if p_approve is null then raise exception 'Keputusan wajib diisi'; end if;
  if length(coalesce(n,'')) > 500 then raise exception 'Catatan maksimal 500 karakter'; end if;
  if not p_approve and length(coalesce(n,'')) < 3 then
    raise exception 'Alasan penolakan wajib diisi (min. 3 karakter)';
  end if;

  select * into a from public.attendances where id = p_id for update;
  if a.id is null then raise exception 'Data absensi tidak ditemukan'; end if;
  if a.user_id = auth.uid() then raise exception 'Tidak bisa menyetujui absen sendiri'; end if;
  if not public.can_review_att(a.user_id) then raise exception 'Anda tidak berwenang menilai absen ini'; end if;

  if p_part = 'in' then
    part_label := 'masuk';
    if a.clock_in_at is null or a.clock_in_approval <> 'pending' then
      raise exception 'Absen masuk ini tidak sedang menunggu persetujuan';
    end if;
    update public.attendances set
      clock_in_approval = case when p_approve then 'approved' else 'rejected' end,
      clock_in_reviewed_by = auth.uid(), clock_in_reviewed_at = now(), clock_in_review_note = n,
      status = case when p_approve then status else 'alfa' end,
      schedule_confirm_status = case when is_outside_schedule and schedule_confirm_status = 'pending'
                                     then case when p_approve then 'approved' else 'rejected' end
                                     else schedule_confirm_status end
     where id = p_id returning * into a;
  else
    part_label := 'pulang';
    if a.clock_out_at is null or a.clock_out_approval is distinct from 'pending' then
      raise exception 'Absen pulang ini tidak sedang menunggu persetujuan';
    end if;
    update public.attendances set
      clock_out_approval = case when p_approve then 'approved' else 'rejected' end,
      clock_out_reviewed_by = auth.uid(), clock_out_reviewed_at = now(), clock_out_review_note = n
     where id = p_id returning * into a;
  end if;

  insert into public.notifications(user_id, title, body, link)
  values (a.user_id,
          'Absen ' || part_label || case when p_approve then ' disetujui' else ' ditolak' end,
          case when p_approve then 'Absen ' || part_label || ' Anda telah disetujui.'
               else 'Absen ' || part_label || ' Anda ditolak: ' || n || '. Silakan kirim ulang.' end,
          case when p_approve then '/riwayat' else '/absen' end);
  return a;
end;
$$;

-- 4. Absen masuk: sekarang berstatus 'pending' + boleh kirim ulang bila ditolak
create or replace function public.do_clock_in(
  p_location_type text, p_site_name text,
  p_lat double precision, p_lng double precision, p_accuracy double precision,
  p_photo_url text, p_note text,
  p_site_id integer default null
) returns public.attendances
language plpgsql security definer set search_path = public as
$$
declare
  me public.profiles;
  reg public.regions;
  st_site public.sites;
  tz text;
  ws public.work_settings;
  local_now timestamp;
  local_date date;
  scheduled boolean := true;
  sched public.on_call_schedules;
  st text := 'tepat_waktu';
  start_t time;
  loc text;
  sname text := null;
  sid integer := null;
  dist double precision;
  slack double precision := least(greatest(coalesce(p_accuracy, 0), 0), 100);
  flagged boolean := false;
  fnote text := null;
  row_out public.attendances;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null then raise exception 'Profil tidak ditemukan'; end if;
  if not me.is_active then raise exception 'Akun dinonaktifkan'; end if;
  if me.role not in ('pegawai_on_call','peserta_magang') then
    raise exception 'Peran ini tidak melakukan absen';
  end if;

  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Koordinat GPS tidak valid';
  end if;
  if p_photo_url is null or p_photo_url not like me.id::text || '/%' then
    raise exception 'Foto selfie tidak valid';
  end if;
  loc := coalesce(p_location_type, case when me.role = 'pegawai_on_call' then 'wilayah' else 'kantor' end);
  if loc not in ('kantor','site','wilayah') then raise exception 'Jenis lokasi tidak valid'; end if;
  if length(coalesce(p_note,'')) > 500 or length(coalesce(p_site_name,'')) > 200 then
    raise exception 'Catatan/nama site terlalu panjang';
  end if;

  select * into reg from public.regions where id = me.region_id;

  if loc = 'kantor' then
    if reg.office_lat is not null and reg.office_lng is not null then
      dist := public.haversine_m(p_lat, p_lng, reg.office_lat, reg.office_lng);
      if dist - slack > coalesce(reg.radius_meters, 200) then
        flagged := true;
        fnote := 'WFO di luar radius kantor (' || round(dist)::int || ' m dari titik kantor)';
      end if;
    end if;

  elsif loc = 'site' then
    if p_site_id is not null then
      select * into st_site from public.sites
       where id = p_site_id and is_active and (region_id is null or region_id is not distinct from me.region_id);
      if st_site.id is null then raise exception 'Site tidak ditemukan atau tidak aktif'; end if;
      sid := st_site.id;
      sname := st_site.name;
      if st_site.lat is not null and st_site.lng is not null then
        dist := public.haversine_m(p_lat, p_lng, st_site.lat, st_site.lng);
        if dist - slack > st_site.radius_meters then
          flagged := true;
          fnote := 'On Site di luar radius ' || st_site.name || ' (' || round(dist)::int || ' m dari titik site)';
        end if;
      end if;
    else
      sname := btrim(coalesce(p_site_name, ''));
      if length(sname) < 3 then raise exception 'Nama site wajib diisi (min. 3 karakter)'; end if;
      if length(btrim(coalesce(p_note, ''))) < 5 then raise exception 'Catatan wajib diisi untuk lokasi site yang belum terdaftar'; end if;
      flagged := true;
      fnote := 'Site belum terdaftar: ' || sname || ' (perlu verifikasi)';
    end if;

  else
    if length(btrim(coalesce(p_note, ''))) < 5 then
      raise exception 'Tujuan / aktivitas dinas luar wajib diisi pada catatan';
    end if;
  end if;

  tz := coalesce(reg.timezone, 'Asia/Makassar');
  local_now := now() at time zone tz;
  local_date := local_now::date;

  select * into ws from public.work_settings
   where region_id = me.region_id or region_id is null
   order by region_id nulls last limit 1;
  start_t := coalesce(ws.start_time, '08:00'::time);

  if me.role = 'pegawai_on_call' then
    select * into sched from public.on_call_schedules
     where user_id = me.id and duty_date = local_date;
    if sched.id is null or sched.status = 'libur' then scheduled := false; end if;
    if sched.id is not null then start_t := sched.start_time; end if;
  end if;

  if local_now::time > start_t + make_interval(mins => coalesce(ws.late_tolerance_minutes, 15)) then
    st := 'terlambat';
  end if;

  insert into public.attendances (
    user_id, role_type, region_id, attendance_date, location_type, site_name, site_id,
    clock_in_at, clock_in_lat, clock_in_lng, clock_in_accuracy, clock_in_photo_url,
    status, is_outside_schedule, schedule_confirm_status, user_note, is_flagged, flag_note,
    clock_in_approval
  ) values (
    me.id,
    case when me.role = 'pegawai_on_call' then 'on_call' else 'magang' end,
    me.region_id, local_date, loc, sname, sid,
    now(), p_lat, p_lng, p_accuracy, p_photo_url,
    st, not scheduled, case when scheduled then 'approved' else 'pending' end, p_note, flagged, fnote,
    'pending'
  )
  on conflict (user_id, attendance_date) do update set
    location_type = excluded.location_type, site_name = excluded.site_name, site_id = excluded.site_id,
    clock_in_at = excluded.clock_in_at, clock_in_lat = excluded.clock_in_lat, clock_in_lng = excluded.clock_in_lng,
    clock_in_accuracy = excluded.clock_in_accuracy, clock_in_photo_url = excluded.clock_in_photo_url,
    status = excluded.status, is_outside_schedule = excluded.is_outside_schedule,
    schedule_confirm_status = excluded.schedule_confirm_status, user_note = excluded.user_note,
    is_flagged = excluded.is_flagged, flag_note = excluded.flag_note,
    clock_in_approval = 'pending', clock_in_reviewed_by = null, clock_in_reviewed_at = null, clock_in_review_note = null
  where public.attendances.clock_in_approval = 'rejected'
  returning * into row_out;

  if row_out.id is null then raise exception 'Anda sudah absen masuk hari ini'; end if;

  if me.supervisor_id is not null then
    insert into public.notifications(user_id, title, body, link)
    values (me.supervisor_id, 'Absen masuk menunggu persetujuan',
            me.full_name || ' absen masuk pukul ' || to_char(local_now, 'HH24:MI') || ' (' ||
            case loc when 'kantor' then 'WFO' when 'site' then 'On Site' else 'Dinas Luar' end || ')' ||
            case when not scheduled then ', di luar jadwal' else '' end || '.',
            '/persetujuan');
  end if;

  return row_out;
end;
$$;

-- 5. Absen pulang: berstatus 'pending' + boleh kirim ulang bila ditolak
create or replace function public.do_clock_out(
  p_lat double precision, p_lng double precision, p_accuracy double precision,
  p_photo_url text
) returns public.attendances
language plpgsql security definer set search_path = public as
$$
declare
  me public.profiles;
  tz text;
  local_now timestamp;
  local_date date;
  ex public.attendances;
  row_out public.attendances;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null then raise exception 'Profil tidak ditemukan'; end if;
  if not me.is_active then raise exception 'Akun dinonaktifkan'; end if;
  if me.role not in ('pegawai_on_call','peserta_magang') then
    raise exception 'Peran ini tidak melakukan absen';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Koordinat GPS tidak valid';
  end if;
  if p_photo_url is null or p_photo_url not like me.id::text || '/%' then
    raise exception 'Foto selfie tidak valid';
  end if;

  select timezone into tz from public.regions where id = me.region_id;
  local_now := now() at time zone coalesce(tz, 'Asia/Makassar');
  local_date := local_now::date;

  select * into ex from public.attendances where user_id = me.id and attendance_date = local_date;
  if ex.id is null or ex.clock_in_at is null then raise exception 'Belum absen masuk hari ini'; end if;
  if ex.clock_in_approval = 'rejected' then
    raise exception 'Absen masuk Anda ditolak. Kirim ulang absen masuk terlebih dahulu';
  end if;
  if ex.clock_out_at is not null and ex.clock_out_approval is distinct from 'rejected' then
    raise exception 'Absen pulang sudah dikirim hari ini';
  end if;

  update public.attendances
     set clock_out_at = now(), clock_out_lat = p_lat, clock_out_lng = p_lng,
         clock_out_accuracy = p_accuracy, clock_out_photo_url = p_photo_url,
         clock_out_approval = 'pending', clock_out_reviewed_by = null,
         clock_out_reviewed_at = null, clock_out_review_note = null
   where id = ex.id
   returning * into row_out;

  if me.supervisor_id is not null then
    insert into public.notifications(user_id, title, body, link)
    values (me.supervisor_id, 'Absen pulang menunggu persetujuan',
            me.full_name || ' absen pulang pukul ' || to_char(local_now, 'HH24:MI') || '.', '/persetujuan');
  end if;

  return row_out;
end;
$$;

-- 6. Hak eksekusi
revoke execute on function public.can_review_att(uuid) from public, anon;
grant  execute on function public.can_review_att(uuid) to authenticated;
revoke execute on function public.review_attendance(uuid,text,boolean,text) from public, anon;
grant  execute on function public.review_attendance(uuid,text,boolean,text) to authenticated;
