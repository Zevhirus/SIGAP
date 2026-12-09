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
