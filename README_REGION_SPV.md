# Update SIGAP HC — Penugasan SPV per Wilayah

## Isi perubahan
- Menu Penugasan SPV di Admin Utama sekarang menetapkan SPV untuk satu wilayah dan periode.
- Data absensi tetap memakai relasi profil pemilik absensi secara eksplisit (`attendances_user_id_fkey`) untuk menghindari PGRST201.
- Migration membuat `region_supervisor_assignments` dan mengarahkan otorisasi approval berdasarkan wilayah serta tanggal absensi.
- Untuk wilayah yang belum memiliki penugasan baru, fungsi sementara mempertahankan perilaku lama berdasarkan `profiles.region_id` agar pengujian Morowali/Kendari yang sudah berjalan tidak langsung terputus.

## Cara menerapkan
1. Backup folder proyek dan database.
2. Salin `.env` dari proyek lama ke folder hasil ekstrak. Jangan bagikan `.env`.
3. Di Supabase SQL Editor, jalankan `supabase/region_supervisor_assignments.sql`.
4. Jalankan `npm install` bila diperlukan, lalu `npm run dev`.
5. Login sebagai Admin Utama, buka menu Penugasan SPV, lalu tambahkan penugasan untuk setiap wilayah beserta SPV dan periode.
6. Pastikan akun SPV memiliki role `supervisor` dan aktif, serta pegawai memiliki `region_id` sesuai wilayah kerja.

## Catatan
- Nonaktifkan penugasan lama sebelum mengganti SPV wilayah yang sama.
- Migration ini tidak otomatis membuat akun SPV atau mengubah `region_id` pegawai.
- Uji dengan satu pegawai dan satu SPV di setiap wilayah sebelum dipakai operasional.
- Belum diuji terhadap database Supabase pengguna; jalankan pada salinan/staging terlebih dahulu bila tersedia.
