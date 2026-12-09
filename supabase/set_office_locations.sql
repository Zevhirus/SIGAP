-- =====================================================================
-- SI HADIR - KOORDINAT KANTOR UNTUK CEK RADIUS ABSEN
-- Jalankan di Supabase SQL Editor (aman diulang). Bisa juga diubah dari
-- menu Admin -> Data Master -> Wilayah & Kantor.
-- =====================================================================

-- Morowali: GWW7+96V, Bahomoleo, Bungku Tengah (pin Google Maps: PT Surveyor Indonesia RO Morowali)
update public.regions
   set office_lat = -2.4540125, office_lng = 121.9130469, radius_meters = 200
 where name = 'Morowali';

-- Kendari: Ruko Pergudangan Kendari Indah Blok A3-R3, Punggolaka, Puuwatu (pin Google Maps: PT Surveyor Indonesia)
update public.regions
   set office_lat = -3.9654059, office_lng = 122.500677, radius_meters = 200
 where name = 'Kendari';

-- Makassar: Jl. Kumala No.128, Jongaya, Tamalate (pin Google Maps: PT Surveyor Indonesia (Persero) Cabang Makassar)
update public.regions
   set office_lat = -5.1734449, office_lng = 119.417217, radius_meters = 200
 where name = 'Makassar';
