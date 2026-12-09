-- SI HADIR: ubah validasi password minimum menjadi 5 karakter.
-- Jalankan sekali di Supabase SQL Editor pada database yang sudah terpasang.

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
