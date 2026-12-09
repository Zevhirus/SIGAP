-- SIGAP HC: final routing fix for on-call attendance approval.
-- Run AFTER attendance_approval.sql, supervisor_assignments.sql, and fix_spv_attendance_routing.sql.
-- Safe to rerun. Does not delete or rewrite attendance records.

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
  if not public.can_review_att_for_date(a.user_id, a.attendance_date) then raise exception 'Anda tidak berwenang menilai absen ini'; end if;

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
  notify_spv_id uuid;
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

  if me.role = 'pegawai_on_call' then
    select sa.supervisor_id into notify_spv_id
      from public.supervisor_assignments sa
     where sa.user_id = me.id and sa.is_active
       and local_date between sa.start_date and sa.end_date
     order by sa.created_at desc limit 1;
  else
    notify_spv_id := me.supervisor_id;
  end if;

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

  if notify_spv_id is not null then
    insert into public.notifications(user_id, title, body, link)
    values (notify_spv_id, 'Absen masuk menunggu persetujuan',
            me.full_name || ' absen masuk pukul ' || to_char(local_now, 'HH24:MI') || ' (' ||
            case loc when 'kantor' then 'WFO' when 'site' then 'On Site' else 'Dinas Luar' end || ')' ||
            case when not scheduled then ', di luar jadwal' else '' end || '.',
            '/persetujuan');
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
  notify_spv_id uuid;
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

  if me.role = 'pegawai_on_call' then
    select sa.supervisor_id into notify_spv_id
      from public.supervisor_assignments sa
     where sa.user_id = me.id and sa.is_active
       and local_date between sa.start_date and sa.end_date
     order by sa.created_at desc limit 1;
  else
    notify_spv_id := me.supervisor_id;
  end if;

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

  if notify_spv_id is not null then
    insert into public.notifications(user_id, title, body, link)
    values (notify_spv_id, 'Absen pulang menunggu persetujuan',
            me.full_name || ' absen pulang pukul ' || to_char(local_now, 'HH24:MI') || '.', '/persetujuan');
  end if;

  return row_out;
end;
$$;

revoke execute on function public.review_attendance(uuid,text,boolean,text) from public, anon;
grant execute on function public.review_attendance(uuid,text,boolean,text) to authenticated;
revoke execute on function public.do_clock_in(text,text,double precision,double precision,double precision,text,text,integer) from public, anon;
grant execute on function public.do_clock_in(text,text,double precision,double precision,double precision,text,text,integer) to authenticated;
revoke execute on function public.do_clock_out(double precision,double precision,double precision,text) from public, anon;
grant execute on function public.do_clock_out(double precision,double precision,double precision,text) to authenticated;
