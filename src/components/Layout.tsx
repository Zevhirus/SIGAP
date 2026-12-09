import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  Home, Camera, History, FileText, User, LayoutDashboard, Eye, CheckSquare, Users, BarChart3,
  BookOpen, UserCog, Database, GraduationCap, LogOut, CalendarCheck, CalendarRange,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { ROLE_LABEL, type Role } from '../lib/types'
import NotificationBell from './NotificationBell'
import BrandMarks from './BrandMarks'

interface NavItem { to: string; label: string; icon: LucideIcon }

const NAV: Record<Role, NavItem[]> = {
  pegawai_on_call: [
    { to: '/', label: 'Beranda', icon: Home },
    { to: '/absen', label: 'Absen', icon: Camera },
    { to: '/riwayat', label: 'Riwayat', icon: History },
    { to: '/pengajuan', label: 'Pengajuan', icon: FileText },
    { to: '/profil', label: 'Profil', icon: User },
  ],
  peserta_magang: [
    { to: '/', label: 'Beranda', icon: Home },
    { to: '/absen', label: 'Absen', icon: Camera },
    { to: '/riwayat', label: 'Riwayat', icon: History },
    { to: '/pengajuan', label: 'Pengajuan', icon: FileText },
    { to: '/logbook', label: 'Logbook', icon: BookOpen },
    { to: '/profil', label: 'Profil', icon: User },
  ],
  supervisor: [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/pantau', label: 'Pantau Kehadiran', icon: Eye },
    { to: '/persetujuan', label: 'Persetujuan', icon: CheckSquare },
    { to: '/anggota', label: 'Anggota Tim', icon: Users },
    { to: '/rekap', label: 'Rekap & Laporan', icon: BarChart3 },
    { to: '/profil', label: 'Profil', icon: User },
  ],
  pembimbing: [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/pantau', label: 'Pantau Kehadiran', icon: Eye },
    { to: '/persetujuan', label: 'Persetujuan', icon: CheckSquare },
    { to: '/anggota', label: 'Peserta Magang', icon: GraduationCap },
    { to: '/rekap', label: 'Rekap', icon: BarChart3 },
    { to: '/profil', label: 'Profil', icon: User },
  ],
  admin_hr: [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/pantau', label: 'Pantau Kehadiran', icon: Eye },
    { to: '/persetujuan', label: 'Persetujuan', icon: CheckSquare },
    { to: '/anggota', label: 'Peserta Magang', icon: GraduationCap },
    { to: '/akun', label: 'Manajemen Akun', icon: UserCog },
    { to: '/penugasan-spv', label: 'Penugasan SPV', icon: CalendarRange },
    { to: '/master', label: 'Data Master', icon: Database },
    { to: '/rekap', label: 'Rekap & Laporan', icon: BarChart3 },
    { to: '/profil', label: 'Profil', icon: User },
  ],
}

function initials(name: string) {
  return name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')
}

function Logo() {
  return <BrandMarks compact />
}

export default function Layout() {
  const { profile, region, signOut } = useAuth()
  const nav = useNavigate()
  if (!profile) return null
  const items = NAV[profile.role]
  const fieldRole = profile.role === 'pegawai_on_call' || profile.role === 'peserta_magang'

  return (
    <div className="min-h-screen md:flex">
      {/* Sidebar desktop (peran manajemen) */}
      {!fieldRole && (
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-slate-200/70 bg-white/80 p-4 backdrop-blur md:flex">
          <div className="px-2 pb-6 pt-2"><Logo /></div>
          <nav className="flex-1 space-y-1 overflow-y-auto">
            {items.map((i) => (
              <NavLink
                key={i.to} to={i.to} end={i.to === '/'}
                className={({ isActive }) => `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${isActive ? 'bg-brand-50 font-semibold text-brand-600' : 'font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900'}`}
              >
                {({ isActive }) => (
                  <>
                    <i.icon size={18} className={isActive ? 'text-brand-500' : 'text-slate-400 group-hover:text-slate-600'} />
                    {i.label}
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          {/* Kartu akun: satu-satunya blok berwarna penuh di sidebar */}
          <div className="mt-4 rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 p-4 text-white shadow-glow">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/20 text-sm font-bold">{initials(profile.full_name)}</div>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">{profile.full_name}</div>
                <div className="truncate text-xs text-white/75">{ROLE_LABEL[profile.role]}{region ? ` · ${region.name}` : ''}</div>
              </div>
            </div>
            <button onClick={() => void signOut()} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-white py-2 text-sm font-semibold text-brand-600 transition hover:bg-brand-50">
              <LogOut size={15} /> Keluar
            </button>
          </div>
        </aside>
      )}

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex items-center justify-between border-b border-slate-200/70 bg-white/80 px-4 py-2.5 backdrop-blur md:px-8">
          <div className={fieldRole ? '' : 'md:hidden'}>
            <Logo />
          </div>
          {!fieldRole && <div className="hidden text-sm font-medium text-slate-500 md:block">{ROLE_LABEL[profile.role]}</div>}
          <div className="flex items-center gap-2">
            <NotificationBell />
            <button
              onClick={() => nav('/profil')}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-brand-400 to-brand-600 text-xs font-bold text-white shadow-glow"
              aria-label="Profil"
            >
              {initials(profile.full_name)}
            </button>
          </div>
        </header>

        <main className={`flex-1 p-4 ${fieldRole ? 'mx-auto w-full max-w-xl pb-28' : 'pb-28 md:p-8 md:pb-8'}`}>
          <Outlet />
        </main>

        {/* Bottom nav mobile: bar melayang */}
        <nav className={`fixed inset-x-3 bottom-3 z-40 flex overflow-x-auto rounded-2xl border border-slate-200/70 bg-white/90 p-1.5 shadow-pop backdrop-blur ${fieldRole ? 'mx-auto max-w-xl' : 'md:hidden'}`}>
          {items.map((i) => (
            <NavLink
              key={i.to} to={i.to} end={i.to === '/'}
              className={({ isActive }) => `flex min-w-16 flex-1 flex-col items-center gap-0.5 rounded-xl px-2 py-1.5 text-[11px] font-medium transition ${isActive ? 'bg-brand-50 text-brand-600' : 'text-slate-500'}`}
            >
              <i.icon size={20} /> {i.label.split(' ')[0]}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  )
}
