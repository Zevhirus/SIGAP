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
