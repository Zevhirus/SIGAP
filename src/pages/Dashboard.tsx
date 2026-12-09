import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertTriangle, Megaphone } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { useAttendanceRange, useLeaves, useLogbooks, useRegions, useSubjects } from '../lib/data'
import { useToday, useTz } from '../lib/hooks'
import { LiveClock, PageTitle, StatCard } from '../components/ui'
import { daysBetween } from '../lib/utils'
import type { Attendance, Profile } from '../lib/types'

function addDays(d: string, n: number) {
  const t = new Date(d + 'T00:00:00')
  t.setDate(t.getDate() + n)
  return t.toISOString().slice(0, 10)
}

function Action({ to, label, count }: { to: string; label: string; count: number }) {
  return (
    <Link to={to} className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-medium transition hover:border-brand-200 hover:bg-brand-50/60">
      <span>{label}</span>
      <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${count > 0 ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-500'}`}>{count}</span>
    </Link>
  )
}

export default function Dashboard() {
  const { profile } = useAuth()
  if (profile!.role === 'supervisor') return <SupervisorDash />
  if (profile!.role === 'pembimbing') return <PembimbingDash />
  return <AdminDash />
}

/* ---------------- Supervisor ---------------- */
function SupervisorDash() {
  const { profile, region } = useAuth()
  const tz = useTz()
  const today = useToday()
  const qc = useQueryClient()
  const subj = useSubjects()
  const att = useAttendanceRange(today, today)
  const leaves = useLeaves()

  const sched = useQuery({
    queryKey: ['sched-region', today],
    queryFn: async () => {
      const { data } = await supabase.from('on_call_schedules').select('user_id,status').eq('duty_date', today)
      return (data as { user_id: string; status: string }[]) ?? []
    },
  })
  const ann = useQuery({
    queryKey: ['ann-spv', profile!.region_id],
    queryFn: async () => {
      const { data } = await supabase.from('announcements').select('*').eq('region_id', profile!.region_id!).order('created_at', { ascending: false }).limit(3)
      return (data as { id: string; title: string; body: string; created_at: string }[]) ?? []
    },
  })

  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  async function send(e: FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('announcements').insert({ region_id: profile!.region_id, author_id: profile!.id, title, body })
    if (error) return alert(error.message)
    setTitle(''); setBody('')
    await qc.invalidateQueries({ queryKey: ['ann-spv'] })
  }

  const ids = new Set((subj.data ?? []).map((p) => p.id))
  const todayAtt = (att.data ?? []).filter((a) => ids.has(a.user_id))
  const bertugas = (sched.data ?? []).filter((s) => ids.has(s.user_id) && s.status === 'bertugas')
  const sudah = todayAtt.filter((a) => a.clock_in_at).length
  const terlambat = todayAtt.filter((a) => a.status === 'terlambat').length
  const izin = todayAtt.filter((a) => ['izin', 'sakit', 'cuti'].includes(a.status)).length
  const attIds = new Set(todayAtt.filter((a) => a.clock_in_at).map((a) => a.user_id))
  const belum = bertugas.filter((s) => !attIds.has(s.user_id)).length

  const pending = (leaves.data ?? []).filter((l) => l.status === 'menunggu' && ids.has(l.user_id)).length
  const flagged = todayAtt.filter((a) => a.is_flagged).length
  const outside = (att.data ?? []).filter((a) => ids.has(a.user_id) && a.is_outside_schedule && a.schedule_confirm_status === 'pending').length

  return (
    <div className="space-y-4">
      <PageTitle title={`Halo, ${profile!.full_name}`} subtitle={`Supervisor wilayah ${region?.name ?? ''}`} />
      <LiveClock tz={tz} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatCard label="Bertugas" value={bertugas.length} />
        <StatCard label="Sudah absen" value={sudah} tone="green" />
        <StatCard label="Terlambat" value={terlambat} tone="amber" />
        <StatCard label="Belum absen" value={belum} tone="red" />
        <StatCard label="Izin" value={izin} tone="blue" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="card space-y-2">
          <div className="text-sm font-semibold">Perlu tindakan</div>
          <Action to="/persetujuan" label="Pengajuan menunggu" count={pending} />
          <Action to="/pantau" label="Absen bermasalah hari ini" count={flagged} />
          <Action to="/persetujuan" label="Konfirmasi di luar jadwal" count={outside} />
        </div>
        <div className="card space-y-2">
          <div className="flex items-center gap-1 text-sm font-semibold"><Megaphone size={16} /> Kirim pengumuman</div>
          <form onSubmit={send} className="space-y-2">
            <input className="input" placeholder="Judul" value={title} onChange={(e) => setTitle(e.target.value)} required />
            <textarea className="input" rows={2} placeholder="Isi pengumuman" value={body} onChange={(e) => setBody(e.target.value)} required />
            <button className="btn-primary w-full">Kirim ke tim</button>
          </form>
        </div>
      </div>
      <div className="card">
        <div className="mb-2 text-sm font-semibold">Pengumuman terakhir</div>
        {(ann.data ?? []).length === 0 && <div className="text-sm text-slate-400">Belum ada</div>}
        {(ann.data ?? []).map((n) => (
          <div key={n.id} className="border-b py-2 last:border-0">
            <div className="text-sm font-medium">{n.title}</div>
            <div className="text-sm text-slate-600">{n.body}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

/* ---------------- Pembimbing ---------------- */
function PembimbingDash() {
  const { profile } = useAuth()
  const today = useToday()
  const subj = useSubjects()
  const att = useAttendanceRange(addDays(today, -3), today)
  const leaves = useLeaves()
  const logs = useLogbooks()
  return <InternBlock title={`Halo, ${profile!.full_name}`} today={today} interns={subj.data ?? []} att={att.data ?? []} leaves={leaves.data ?? []} logs={logs.data ?? []} />
}

function InternBlock({ title, today, interns, att, leaves, logs, onlyMine }: {
  title: string; today: string; interns: Profile[]; att: Attendance[]
  leaves: ReturnType<typeof useLeaves>['data']; logs: ReturnType<typeof useLogbooks>['data']; onlyMine?: string
}) {
  const list = interns.filter((p) => p.role === 'peserta_magang' && (!onlyMine || p.supervisor_id === onlyMine))
  const ids = new Set(list.map((p) => p.id))
  const todayAtt = att.filter((a) => a.attendance_date === today && ids.has(a.user_id))
  const kantor = todayAtt.filter((a) => a.clock_in_at && a.location_type === 'kantor').length
  const site = todayAtt.filter((a) => a.clock_in_at && a.location_type === 'site').length
  const present = new Set(todayAtt.filter((a) => a.clock_in_at).map((a) => a.user_id))
  const belum = list.filter((p) => !present.has(p.id)).length
  const terlambat = todayAtt.filter((a) => a.status === 'terlambat').length
  const izin = todayAtt.filter((a) => ['izin', 'sakit', 'cuti'].includes(a.status)).length

  const pendLogs = (logs ?? []).filter((l) => l.status === 'menunggu' && ids.has(l.intern_id)).length
  const pendLeaves = (leaves ?? []).filter((l) => l.status === 'menunggu' && l.request_category === 'perizinan' && ids.has(l.user_id)).length
  const pendKoreksi = (leaves ?? []).filter((l) => l.status === 'menunggu' && l.request_category === 'koreksi_absen' && ids.has(l.user_id)).length

  // logbook terlambat: hadir kemarin (atau sebelumnya) tapi tidak ada logbook untuk tanggal itu
  const logSet = new Set((logs ?? []).map((l) => `${l.intern_id}|${l.log_date}`))
  const missing = att.filter((a) => ids.has(a.user_id) && a.clock_in_at && a.attendance_date < today && !logSet.has(`${a.user_id}|${a.attendance_date}`))
  const missingNames = Array.from(new Set(missing.map((m) => m.profiles?.full_name ?? m.user_id)))

  const ending = list.filter((p) => p.internship_end && daysBetween(today, p.internship_end) >= 0 && daysBetween(today, p.internship_end) <= 14)

  return (
    <div className="space-y-4">
      <PageTitle title={title} subtitle={`${list.length} peserta bimbingan`} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatCard label="WFO" value={kantor} tone="green" />
        <StatCard label="On Site" value={site} tone="blue" />
        <StatCard label="Belum absen" value={belum} tone="red" />
        <StatCard label="Terlambat" value={terlambat} tone="amber" />
        <StatCard label="Izin" value={izin} />
      </div>
      <div className="card space-y-2">
        <div className="text-sm font-semibold">Perlu tindakan</div>
        <Action to="/persetujuan" label="Logbook menunggu pemeriksaan" count={pendLogs} />
        <Action to="/persetujuan" label="Pengajuan izin/sakit" count={pendLeaves} />
        <Action to="/persetujuan" label="Koreksi absen" count={pendKoreksi} />
      </div>
      {missingNames.length > 0 && (
        <div className="flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          <AlertTriangle size={18} className="shrink-0" />
          <div>Logbook belum diisi melewati batas waktu: {missingNames.join(', ')}</div>
        </div>
      )}
      {ending.length > 0 && (
        <div className="flex gap-2 rounded-lg bg-sky-50 p-3 text-sm text-sky-800">
          <AlertTriangle size={18} className="shrink-0" />
          <div>Masa magang hampir berakhir (≤ 14 hari): {ending.map((p) => `${p.full_name} (${p.internship_end})`).join(', ')}</div>
        </div>
      )}
    </div>
  )
}

/* ---------------- Admin/HR ---------------- */
function AdminDash() {
  const { profile } = useAuth()
  const today = useToday()
  const [range, setRange] = useState(7)
  const subj = useSubjects()
  const regions = useRegions()
  const att = useAttendanceRange(addDays(today, -Math.max(range, 3)), today)
  const leaves = useLeaves()
  const logs = useLogbooks()

  const people = subj.data ?? []
  const onCall = people.filter((p) => p.role === 'pegawai_on_call')
  const todayAtt = (att.data ?? []).filter((a) => a.attendance_date === today)

  const perRegion = (regions.data ?? []).filter((r) => r.name !== 'Makassar').map((r) => {
    const members = onCall.filter((p) => p.region_id === r.id)
    const ids = new Set(members.map((m) => m.id))
    const rows = todayAtt.filter((a) => ids.has(a.user_id) && a.clock_in_at)
    return { name: r.name, total: members.length, hadir: rows.length, terlambat: rows.filter((a) => a.status === 'terlambat').length }
  })

  const onCallIds = new Set(onCall.map((p) => p.id))
  const escalated = (leaves.data ?? []).filter((l) => l.status === 'menunggu' && onCallIds.has(l.user_id) && l.is_escalated).length
  const flagged = (att.data ?? []).filter((a) => a.is_flagged && a.attendance_date === today).length
  const endingAcc = people.filter((p) => p.internship_end && daysBetween(today, p.internship_end) >= 0 && daysBetween(today, p.internship_end) <= 14)

  // tren
  const trend: { tanggal: string; Hadir: number; Terlambat: number }[] = []
  for (let i = range - 1; i >= 0; i--) {
    const d = addDays(today, -i)
    const rows = (att.data ?? []).filter((a) => a.attendance_date === d && a.clock_in_at)
    trend.push({ tanggal: d.slice(5), Hadir: rows.length, Terlambat: rows.filter((r) => r.status === 'terlambat').length })
  }

  return (
    <div className="space-y-4">
      <PageTitle title={`Halo, ${profile!.full_name}`} subtitle="Admin/HR Cabang Makassar" />

      <div>
        <div className="mb-2 text-sm font-semibold">Pegawai On Call hari ini (per wilayah)</div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {perRegion.map((r) => (
            <div key={r.name} className="card">
              <div className="text-sm font-medium">{r.name}</div>
              <div className="mt-1 text-2xl font-bold text-emerald-600">{r.hadir}<span className="text-sm font-normal text-slate-400"> / {r.total}</span></div>
              <div className="text-xs text-amber-600">{r.terlambat} terlambat</div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="card space-y-2">
          <div className="text-sm font-semibold">Sebagai pembimbing (peserta binaan)</div>
          <Action to="/persetujuan" label="Izin peserta binaan" count={(leaves.data ?? []).filter((l) => l.status === 'menunggu' && l.request_category === 'perizinan' && l.profiles?.supervisor_id === profile!.id).length} />
          <Action to="/persetujuan" label="Koreksi absen binaan" count={(leaves.data ?? []).filter((l) => l.status === 'menunggu' && l.request_category === 'koreksi_absen' && l.profiles?.supervisor_id === profile!.id).length} />
          <Action to="/persetujuan" label="Logbook binaan menunggu" count={(logs.data ?? []).filter((l) => l.status === 'menunggu' && people.find((p) => p.id === l.intern_id)?.supervisor_id === profile!.id).length} />
        </div>
        <div className="card space-y-2">
          <div className="text-sm font-semibold">Sebagai admin</div>
          <Action to="/persetujuan" label="Eskalasi on call" count={escalated} />
          <Action to="/pantau" label="Absen bermasalah hari ini" count={flagged} />
          <Action to="/akun" label="Akun akan berakhir (≤ 14 hari)" count={endingAcc.length} />
        </div>
      </div>

      <InternBlock title="Peserta Magang (seluruhnya)" today={today} interns={people} att={att.data ?? []} leaves={leaves.data ?? []} logs={logs.data ?? []} />

      <div className="card">
        <div className="mb-2 flex items-center justify-between">
          <div className="text-sm font-semibold">Tren kehadiran</div>
          <select className="input !w-auto" value={range} onChange={(e) => setRange(Number(e.target.value))}>
            <option value={7}>7 hari</option>
            <option value={30}>30 hari</option>
          </select>
        </div>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={trend}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="tanggal" fontSize={11} />
              <YAxis allowDecimals={false} fontSize={11} />
              <Tooltip />
              <Legend />
              <Bar dataKey="Hadir" fill="#2563eb" />
              <Bar dataKey="Terlambat" fill="#f59e0b" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  )
}
