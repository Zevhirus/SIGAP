import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './lib/auth'
import Layout from './components/Layout'
import Login from './pages/Login'
const Home = lazy(() => import('./pages/Home'))
const Absen = lazy(() => import('./pages/Absen'))
const Riwayat = lazy(() => import('./pages/Riwayat'))
const Pengajuan = lazy(() => import('./pages/Pengajuan'))
const Logbook = lazy(() => import('./pages/Logbook'))
const Profil = lazy(() => import('./pages/Profil'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Pantau = lazy(() => import('./pages/Pantau'))
const Persetujuan = lazy(() => import('./pages/Persetujuan'))
const Anggota = lazy(() => import('./pages/Anggota'))
const Rekap = lazy(() => import('./pages/Rekap'))
const Akun = lazy(() => import('./pages/Akun'))
const Master = lazy(() => import('./pages/Master'))
const PenugasanSpv = lazy(() => import('./pages/PenugasanSpv'))

export default function App() {
  const { session, profile, loading } = useAuth()

  if (loading) return <div className="flex min-h-screen items-center justify-center text-slate-400">Memuat…</div>
  if (!session) return <Login />
  if (!profile) return <div className="p-6 text-center text-sm text-slate-500">Profil tidak ditemukan. Hubungi Admin/HR.</div>
  if (!profile.is_active) return <div className="p-6 text-center text-sm text-red-600">Akun Anda dinonaktifkan. Hubungi Admin/HR.</div>

  const field = profile.role === 'pegawai_on_call' || profile.role === 'peserta_magang'
  const isIntern = profile.role === 'peserta_magang'
  const isAdmin = profile.role === 'admin_hr'

  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-slate-400">Memuat…</div>}>
    <Routes>
      <Route element={<Layout />}>
        <Route index element={field ? <Home /> : <Dashboard />} />
        <Route path="profil" element={<Profil />} />
        {field && (
          <>
            <Route path="absen" element={<Absen />} />
            <Route path="riwayat" element={<Riwayat />} />
            <Route path="pengajuan" element={<Pengajuan />} />
            {isIntern && <Route path="logbook" element={<Logbook />} />}
          </>
        )}
        {!field && (
          <>
            <Route path="pantau" element={<Pantau />} />
            <Route path="persetujuan" element={<Persetujuan />} />
            <Route path="anggota" element={<Anggota />} />
            <Route path="rekap" element={<Rekap />} />
            {isAdmin && <Route path="akun" element={<Akun />} />}
            {isAdmin && <Route path="master" element={<Master />} />}
            {isAdmin && <Route path="penugasan-spv" element={<PenugasanSpv />} />}
          </>
        )}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
    </Suspense>
  )
}
