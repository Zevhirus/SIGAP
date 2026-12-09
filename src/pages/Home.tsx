import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { LogIn, LogOut, BookOpen, Megaphone } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { useSupervisor, useToday, useTodayAttendance, useTz } from '../lib/hooks'
import { Badge, LiveClock } from '../components/ui'
import { fmtTime, monthRange, apprKey } from '../lib/utils'
import type { Attendance } from '../lib/types'

export default function Home() {
  const { profile, region } = useAuth()
  const tz = useTz()
  const today = useToday()
  const isIntern = profile!.role === 'peserta_magang'
  const att = useTodayAttendance()
  const sup = useSupervisor()
  const { from, to } = monthRange(today.slice(0, 7))

  const month = useQuery({
    queryKey: ['att-month', profile!.id, today.slice(0, 7)],
    queryFn: async () => {
      const { data } = await supabase.from('attendances').select('*').eq('user_id', profile!.id)
        .gte('attendance_date', from).lte('attendance_date', to)
      return (data as Attendance[]) ?? []
    },
  })

  const schedule = useQuery({
    queryKey: ['sched-today', profile!.id, today],
    enabled: !isIntern,
    queryFn: async () => {
      const { data } = await supabase.from('on_call_schedules').select('*').eq('user_id', profile!.id).eq('duty_date', today).maybeSingle()
      return data as { start_time: string; end_time: string; status: string } | null
    },
  })

  const ann = useQuery({
    queryKey: ['ann', profile!.region_id],
    enabled: !isIntern,
    queryFn: async () => {
      const { data } = await supabase.from('announcements').select('*').eq('region_id', profile!.region_id!)
        .order('created_at', { ascending: false }).limit(3)
      return (data as { id: string; title: string; body: string; created_at: string }[]) ?? []
    },
  })

  const a = att.data
  const present = (month.data ?? []).filter((x) => x.clock_in_at && x.clock_in_approval !== 'rejected')
  const hadirKantor = present.filter((x) => x.location_type === 'kantor').length
  const hadirSite = present.filter((x) => x.location_type === 'site').length

  // absen yang ditolak SPV dianggap belum terkirim sehingga bisa dikirim ulang
  const inRej = a?.clock_in_approval === 'rejected'
  const outRej = a?.clock_out_approval === 'rejected'
  const state = !a?.clock_in_at || inRej ? 'belum' : !a.clock_out_at || outRej ? 'masuk' : 'pulang'

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-slate-500">Halo,</p>
        <h1 className="text-2xl font-bold">{profile!.full_name}</h1>
        <p className="text-sm text-slate-500">
          {isIntern ? `ID Magang ${profile!.user_code}` : `NIP ${profile!.user_code}`} · {region?.name}
          {isIntern && sup.data ? ` · Pembimbing: ${sup.data.full_name}` : ''}
        </p>
      </div>

      <LiveClock tz={tz} />

      {!isIntern && (
        <div className="card">
          <div className="text-xs text-slate-500">Jadwal tugas hari ini</div>
          {schedule.data ? (
            <div className="mt-1 flex items-center justify-between">
              <span className="font-medium">{schedule.data.start_time.slice(0, 5)} – {schedule.data.end_time.slice(0, 5)}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${schedule.data.status === 'bertugas' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                {schedule.data.status === 'bertugas' ? 'Bertugas' : 'Libur'}
              </span>
            </div>
          ) : (
            <div className="mt-1 text-sm text-slate-500">Belum ada jadwal</div>
          )}
        </div>
      )}

      <div className="card">
        <div className="text-xs text-slate-500">Status hari ini</div>
        <div className="mt-1 text-sm">
          {state === 'belum' && <span className="font-medium text-slate-700">{inRej ? 'Absen masuk ditolak, kirim ulang' : 'Belum absen'}</span>}
          {state === 'masuk' && <span className="font-medium text-emerald-700">Sudah masuk pukul {fmtTime(a!.clock_in_at, tz)} <Badge value={a!.status} /></span>}
          {state === 'pulang' && <span className="font-medium text-brand-600">Sudah pulang pukul {fmtTime(a!.clock_out_at, tz)}</span>}
        </div>
        {a?.clock_in_at && (
          <div className="mt-2 space-y-1 text-xs text-slate-600">
            <div className="flex items-center gap-2">Persetujuan masuk <Badge value={apprKey(a.clock_in_approval)} /></div>
            {a.clock_out_at && <div className="flex items-center gap-2">Persetujuan pulang <Badge value={apprKey(a.clock_out_approval)} /></div>}
            {inRej && <div className="rounded-lg bg-red-50 p-2 text-red-700">Absen masuk ditolak: {a.clock_in_review_note || '-'}</div>}
            {outRej && <div className="rounded-lg bg-red-50 p-2 text-red-700">Absen pulang ditolak: {a.clock_out_review_note || '-'}</div>}
          </div>
        )}
        {state !== 'pulang' && (
          <Link to="/absen" className={`mt-3 flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-lg font-bold text-white transition active:scale-[.98] ${state === 'belum' ? 'bg-gradient-to-b from-brand-500 to-brand-600 shadow-glow' : 'bg-gradient-to-b from-orange-400 to-orange-500 shadow-lg shadow-orange-500/30'}`}>
            {state === 'belum' ? <><LogIn /> Absen Masuk</> : <><LogOut /> Absen Pulang</>}
          </Link>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        {isIntern ? (
          <>
            <div className="card"><div className="text-xs text-slate-500">Hadir WFO (bulan ini)</div><div className="text-2xl font-bold">{hadirKantor}</div></div>
            <div className="card"><div className="text-xs text-slate-500">Hadir On Site (bulan ini)</div><div className="text-2xl font-bold">{hadirSite}</div></div>
          </>
        ) : (
          <>
            <div className="card"><div className="text-xs text-slate-500">Jam masuk hari ini</div><div className="text-2xl font-bold">{fmtTime(a?.clock_in_at, tz)}</div></div>
            <div className="card"><div className="text-xs text-slate-500">Hari hadir bulan ini</div><div className="text-2xl font-bold">{present.length}</div></div>
          </>
        )}
      </div>

      {isIntern && (
        <Link to="/logbook" className="card flex items-center gap-3 transition hover:border-brand-200 hover:bg-brand-50/50">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><BookOpen size={20} /></span>
          <div>
            <div className="font-medium">Logbook Harian</div>
            <div className="text-xs text-slate-500">Isi atau periksa status logbook Anda</div>
          </div>
        </Link>
      )}

      {!isIntern && (
        <div>
          <div className="mb-2 flex items-center gap-1 text-sm font-semibold"><Megaphone size={16} /> Pengumuman</div>
          {(ann.data ?? []).length === 0 && <div className="card text-sm text-slate-400">Belum ada pengumuman</div>}
          {(ann.data ?? []).map((n) => (
            <div key={n.id} className="card mb-2">
              <div className="font-medium">{n.title}</div>
              <div className="text-sm text-slate-600">{n.body}</div>
              <div className="mt-1 text-[11px] text-slate-400">{new Date(n.created_at).toLocaleString('id-ID')}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
