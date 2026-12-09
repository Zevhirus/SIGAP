-- =====================================================================
-- SI HADIR - BUAT ADMIN/HR PERTAMA (jalankan SEKALI setelah schema.sql)
-- 1. Ganti 3 nilai di bawah (ID, nama, kata sandi >= 5 karakter).
-- 2. Jalankan di Supabase SQL Editor.
-- 3. Setelah itu HAPUS/jangan simpan kata sandi ini di mana pun.
-- Admin berikutnya & semua akun lain dibuat dari menu Admin -> Akun.
-- =====================================================================
do $$
declare
  v_code text := 'GANTI_ID_ADMIN';              -- ID/NIP login, mis. ADM001
  v_name text := 'GANTI NAMA LENGKAP';          -- nama tampil
  v_pass text := 'GANTI_PASSWORD_MIN_5';  -- min. 5 karakter, unik
begin
  if v_code like 'GANTI%' or v_name like 'GANTI%' or v_pass like 'GANTI%' then
    raise exception 'Ganti dulu ketiga nilai GANTI_* di atas sebelum menjalankan skrip ini';
  end if;
  if v_code !~ '^[A-Za-z0-9._-]{3,40}$' then
    raise exception 'ID hanya boleh huruf, angka, titik, garis bawah, strip (3-40 karakter)';
  end if;
  if length(v_pass) < 5 then
    raise exception 'Kata sandi minimal 5 karakter';
  end if;
  perform public.seed_user(v_code, v_name, 'admin_hr', v_pass, 'Makassar', null, 'Admin/HR');
end $$;
