-- =====================================================================
-- SI HADIR - DATA DEMO (HANYA UNTUK STAGING / UJI COBA)
-- JANGAN dijalankan di database produksi. Butuh schema.sql sudah terpasang.
-- Seluruh kata sandi di bawah bersifat publik.
-- =====================================================================
update public.regions set office_lat = -5.1477, office_lng = 119.4327 where name = 'Makassar' and office_lat is null;
insert into public.sites (name, region_id)
select s.n, r.id from (values
  ('Site Proyek Makassar A','Makassar'), ('Site Proyek Makassar B','Makassar'),
  ('Site Morowali','Morowali'), ('Site Kendari','Kendari'),
  ('Site Sorong','Sorong'), ('Site Ternate','Ternate')) s(n, rn)
join public.regions r on r.name = s.rn
where not exists (select 1 from public.sites x where x.name = s.n);

do $$
begin
  -- Admin/HR (Makassar)
  perform public.seed_user('ADM001','Ariyani Arifin','admin_hr','Admin@12345','Makassar',null,'Admin/HR - SDM');

  -- Supervisor
  perform public.seed_user('1854422','Hendra Saputra','supervisor','SPV@123','Morowali');
  perform public.seed_user('2840232','Suraddi Kaddi','supervisor','SPV@123','Morowali');
  perform public.seed_user('1863822','Arie Prawira Kusuma','supervisor','SPV@123','Kendari');
  perform public.seed_user('2820097','Abdul Latief','supervisor','SPV@123','Kendari');
  perform public.seed_user('1915709','Muhammad Rafsyanjani','supervisor','SPV@123','Sorong');
  perform public.seed_user('1956770','Jack Axel Hesdi Bangun','supervisor','SPV@123','Sorong');
  perform public.seed_user('18336682','Andi Pangnguriseng','supervisor','SPV@123','Ternate');
  perform public.seed_user('2890465','Rijal Samad','supervisor','SPV@123','Ternate');

  -- Pembimbing magang (Makassar)
  perform public.seed_user('PMB-KEU','Pembimbing Keuangan','pembimbing','Pembimbing@123','Makassar',null,'Keuangan');
  perform public.seed_user('PMB-HR','Pembimbing HR','pembimbing','Pembimbing@123','Makassar',null,'HR');
  perform public.seed_user('PMB-PENG','Pembimbing Pengadaan','pembimbing','Pembimbing@123','Makassar',null,'Pengadaan');
  perform public.seed_user('PMB-M1','Mentor 1','pembimbing','Pembimbing@123','Makassar',null,'Mentor 1');
  perform public.seed_user('PMB-M2','Mentor 2','pembimbing','Pembimbing@123','Makassar',null,'Mentor 2');
  perform public.seed_user('PMB-M3','Mentor 3','pembimbing','Pembimbing@123','Makassar',null,'Mentor 3');
  perform public.seed_user('PMB-M4','Mentor 4','pembimbing','Pembimbing@123','Makassar',null,'Mentor 4');

  -- Pegawai on call (atasan = supervisor wilayah)
  perform public.seed_user('9100001','Budi Santoso','pegawai_on_call','Pegawai@12345','Morowali','1854422');
  perform public.seed_user('9100002','Rina Marlina','pegawai_on_call','Pegawai@12345','Morowali','2840232');
  perform public.seed_user('9200001','Dedi Kurniawan','pegawai_on_call','Pegawai@12345','Kendari','1863822');
  perform public.seed_user('9200002','Sari Wulandari','pegawai_on_call','Pegawai@12345','Kendari','2820097');
  perform public.seed_user('9300001','Yohanes Mambrasar','pegawai_on_call','Pegawai@12345','Sorong','1915709');
  perform public.seed_user('9300002','Maria Kogoya','pegawai_on_call','Pegawai@12345','Sorong','1956770');
  perform public.seed_user('9400001','Ikbal Hasan','pegawai_on_call','Pegawai@12345','Ternate','18336682');
  perform public.seed_user('9400002','Nur Aisyah','pegawai_on_call','Pegawai@12345','Ternate','2890465');

  -- Peserta magang (Makassar)
  perform public.seed_user('MGG001','Andi Fadhil','peserta_magang','Magang@12345','Makassar','PMB-KEU','Keuangan','Universitas Hasanuddin', current_date - 60, current_date + 60);
  perform public.seed_user('MGG002','Nurul Hidayah','peserta_magang','Magang@12345','Makassar','PMB-HR','HR','Universitas Negeri Makassar', current_date - 30, current_date + 90);
  perform public.seed_user('MGG003','Rizky Pratama','peserta_magang','Magang@12345','Makassar','PMB-PENG','Pengadaan','Politeknik Negeri Ujung Pandang', current_date - 20, current_date + 10);
  perform public.seed_user('MGG004','Salsabila Putri','peserta_magang','Magang@12345','Makassar','PMB-M1','Keuangan','UIN Alauddin Makassar', current_date - 45, current_date + 45);
  perform public.seed_user('MGG005','Aldi Firmansyah','peserta_magang','Magang@12345','Makassar','ADM001','Admin/HR - SDM','Universitas Muslim Indonesia', current_date - 15, current_date + 75);
  perform public.seed_user('MGG006','Dewi Anggraeni','peserta_magang','Magang@12345','Makassar','ADM001','Admin/HR - SDM','STIE Nobel Indonesia', current_date - 10, current_date + 20);
end $$;

-- Contoh jadwal on call 14 hari ke depan
insert into public.on_call_schedules (user_id, region_id, supervisor_id, duty_date, start_time, end_time, status)
select p.id, p.region_id, p.supervisor_id, d::date, '08:00', '17:00',
       case when extract(isodow from d) = 7 then 'libur' else 'bertugas' end
from public.profiles p, generate_series(current_date - 7, current_date + 14, interval '1 day') d
where p.role = 'pegawai_on_call'
on conflict (user_id, duty_date) do nothing;

