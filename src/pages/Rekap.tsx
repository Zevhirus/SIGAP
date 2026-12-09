import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FileSpreadsheet, FileText } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { useAllProfiles, useAttendanceRange, useLogbooks, useRegions, useSubjects } from '../lib/data'
import { useTz } from '../lib/hooks'
import { Empty, PageTitle, Tabs } from '../components/ui'
import { currentYm, fmtDate, fmtTime, monthRange, STATUS_LABEL } from '../lib/utils'
import { logbookPct, personRecap, regionName } from '../lib/recap'
import { exportExcel, exportPdf, type Row } from '../lib/export'
import type { Profile } from '../lib/types'

interface Evaluation {
  intern_id: string
  discipline_note: string | null
  initiative_note: string | null
  logbook_quality_note: string | null
}

function ExportBar({ name, title, rows, subtitle }: { name: string; title: string; rows: Row[]; subtitle?: string }) {
  return (
    <div className="flex gap-2">
      <button className="btn-secondary" disabled={!rows.length} onClick={() => exportExcel(name, rows)}><FileSpreadsheet size={16} /> Excel</button>
      <button className="btn-secondary" disabled={!rows.length} onClick={() => exportPdf(name, title, rows, subtitle)}><FileText size={16} /> PDF</button>
    </div>
  )
}

function Table({ rows }: { rows: Row[] }) {
  if (!rows.length) return <Empty />
  const cols = Object.keys(rows[0])
  return (
    <div className="card overflow-x-auto !p-0">
      <table className="w-full">
        <thead className="border-b bg-slate-50"><tr>{cols.map((c) => <th key={c} className="th">{c}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-b last:border-0">{cols.map((c) => <td key={c} className="td">{r[c] ?? ''}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}

export default function Rekap() {
  const { profile } = useAuth()
  if (profile!.role === 'supervisor') return <SupervisorRekap />
  if (profile!.role === 'pembimbing') return <InternRekap title="Rekap" />
  return <AdminRekap />
}

/* ---------- Supervisor: per pegawai & per tanggal ---------- */
function SupervisorRekap() {
  const tz = useTz()
  const { region } = useAuth()
  const [ym, setYm] = useState(currentYm(tz))
  const [view, setView] = useState('pegawai')
  const { from, to } = monthRange(ym)
  const subj = useSubjects()
  const att = useAttendanceRange(from, to)
  const people = subj.data ?? []
  const ids = new Set(people.map((p) => p.id))
  const data = (att.data ?? []).filter((a) => ids.has(a.user_id))

  const perPegawai: Row[] = people.map((p) => {
    const r = personRecap(p, data)
    return { Nama: p.full_name, NIP: p.user_code, Hadir: r.hadir, Terlambat: r.terlambat, Izin: r.izin, 'Tidak masuk dengan izin': r.alfa }
  })
  const perTanggal: Row[] = [...data].sort((a, b) => a.attendance_date.localeCompare(b.attendance_date)).map((a) => ({
    Tanggal: a.attendance_date, Nama: a.profiles?.full_name ?? '', NIP: a.profiles?.user_code ?? '',
    Masuk: fmtTime(a.clock_in_at, tz), Pulang: fmtTime(a.clock_out_at, tz), Status: STATUS_LABEL[a.status],
  }))
  const rows = view === 'pegawai' ? perPegawai : perTanggal

  return (
    <div>
      <PageTitle title="Rekap & Laporan" subtitle={`Wilayah ${region?.name ?? ''}`}
        right={<div className="flex items-center gap-2"><input type="month" className="input !w-auto" value={ym} onChange={(e) => setYm(e.target.value)} /><ExportBar name={`rekap-${view}-${ym}`} title={`Rekap ${view === 'pegawai' ? 'per Pegawai' : 'per Tanggal'} ${ym}`} subtitle={`Wilayah ${region?.name ?? ''}`} rows={rows} /></div>} />
      <Tabs tabs={[{ key: 'pegawai', label: 'Per Pegawai' }, { key: 'tanggal', label: 'Per Tanggal' }]} value={view} onChange={setView} />
      <Table rows={rows} />
    </div>
  )
}

/* ---------- Rekap magang + penilaian (Pembimbing & Admin) ---------- */
function InternRekap({ title }: { title: string }) {
  const tz = useTz()
  const qc = useQueryClient()
  const [ym, setYm] = useState(currentYm(tz))
  const [from, setFrom] = useState(monthRange(ym).from)
  const [to, setTo] = useState(monthRange(ym).to)
  const [selId, setSelId] = useState('')
  const subj = useSubjects()
  const att = useAttendanceRange(from, to)
  const logs = useLogbooks()
  const evals = useQuery({
    queryKey: ['evals'],
    queryFn: async () => ((await supabase.from('intern_evaluations').select('*')).data as Evaluation[]) ?? [],
  })
  const { profile } = useAuth()

  const interns = (subj.data ?? []).filter((p) => p.role === 'peserta_magang')
  const view = selId ? interns.filter((p) => p.id === selId) : interns
  const rows: Row[] = view.map((p) => {
    const r = personRecap(p, att.data ?? [])
    const ev = evals.data?.find((e) => e.intern_id === p.id)
    return {
      Nama: p.full_name, ID: p.user_code, Instansi: p.institution ?? '', WFO: r.kantor, 'On Site': r.site, 'Dinas Luar': r.wilayah, Izin: r.izin, 'Tidak masuk dengan izin': r.alfa,
      'Logbook disetujui (%)': logbookPct(p, logs.data ?? []),
      Disiplin: ev?.discipline_note ?? '', Inisiatif: ev?.initiative_note ?? '', 'Kualitas Logbook': ev?.logbook_quality_note ?? '',
    }
  })

  const ev = selId ? evals.data?.find((e) => e.intern_id === selId) : undefined
  const [d, setD] = useState('')
  const [i, setI] = useState('')
  const [l, setL] = useState('')
  const [loadedFor, setLoadedFor] = useState('')
  if (selId && loadedFor !== selId && evals.data) {
    setD(ev?.discipline_note ?? ''); setI(ev?.initiative_note ?? ''); setL(ev?.logbook_quality_note ?? ''); setLoadedFor(selId)
  }

  async function saveEval() {
    const { error } = await supabase.from('intern_evaluations').upsert(
      { intern_id: selId, evaluator_id: profile!.id, discipline_note: d, initiative_note: i, logbook_quality_note: l, updated_at: new Date().toISOString() },
      { onConflict: 'intern_id' },
    )
    if (error) return alert(error.message)
    await qc.invalidateQueries({ queryKey: ['evals'] })
    alert('Catatan penilaian tersimpan')
  }

  return (
    <div>
      <PageTitle title={title}
        right={<ExportBar name={`rekap-magang-${from}_${to}`} title="Rekap & Penilaian Magang" subtitle={`${fmtDate(from)} – ${fmtDate(to)}`} rows={rows} />} />
      <div className="card mb-3 grid grid-cols-2 gap-2 md:grid-cols-4">
        <div><label className="label">Dari</label><input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
        <div><label className="label">Sampai</label><input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        <div className="col-span-2">
          <label className="label">Peserta</label>
          <select className="input" value={selId} onChange={(e) => { setSelId(e.target.value); setLoadedFor('') }}>
            <option value="">Seluruh peserta</option>
            {interns.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </select>
        </div>
      </div>
      <Table rows={rows.map(({ Disiplin, Inisiatif, 'Kualitas Logbook': _k, ...rest }) => rest)} />

      {selId && (
        <div className="card mt-4 space-y-2">
          <div className="text-sm font-semibold">Catatan penilaian</div>
          <div><label className="label">Disiplin</label><textarea className="input" rows={2} value={d} onChange={(e) => setD(e.target.value)} /></div>
          <div><label className="label">Inisiatif</label><textarea className="input" rows={2} value={i} onChange={(e) => setI(e.target.value)} /></div>
          <div><label className="label">Kualitas logbook</label><textarea className="input" rows={2} value={l} onChange={(e) => setL(e.target.value)} /></div>
          <button className="btn-primary" onClick={saveEval}>Simpan penilaian</button>
        </div>
      )}
    </div>
  )
}

/* ---------- Admin: dua tab ---------- */
function AdminRekap() {
  const tz = useTz()
  const [tab, setTab] = useState('cabang')
  const [ym, setYm] = useState(currentYm(tz))
  const { from, to } = monthRange(ym)
  const regions = useRegions()
  const profiles = useAllProfiles()
  const att = useAttendanceRange(from, to)

  const all = profiles.data ?? []
  const byId = new Map(all.map((p) => [p.id, p]))
  const onCall = all.filter((p) => p.role === 'pegawai_on_call')
  const data = (att.data ?? []).filter((a) => a.role_type === 'on_call')

  const perWilayah: Row[] = (regions.data ?? []).filter((r) => r.name !== 'Makassar').map((r) => {
    const members = onCall.filter((p) => p.region_id === r.id)
    const sums = members.map((p) => personRecap(p, data))
    const sum = (k: 'hadir' | 'terlambat' | 'izin' | 'alfa') => sums.reduce((s, x) => s + x[k], 0)
    return { Wilayah: r.name, Pegawai: members.length, Hadir: sum('hadir'), Terlambat: sum('terlambat'), Izin: sum('izin'), 'Tidak masuk dengan izin': sum('alfa') }
  })

  const supers = all.filter((p) => p.role === 'supervisor')
  const perSupervisor: Row[] = supers.map((s) => {
    const members = onCall.filter((p) => p.supervisor_id === s.id)
    const sums = members.map((p) => personRecap(p, data))
    const sum = (k: 'hadir' | 'terlambat' | 'izin' | 'alfa') => sums.reduce((a, x) => a + x[k], 0)
    return { Supervisor: s.full_name, Wilayah: regionName(regions.data, s.region_id), Pegawai: members.length, Hadir: sum('hadir'), Terlambat: sum('terlambat'), Izin: sum('izin'), 'Tidak masuk dengan izin': sum('alfa') }
  })
  void byId

  const exportRows = [...perWilayah.map((r) => ({ Jenis: 'Wilayah', ...r })) as Row[]]

  return (
    <div>
      <Tabs tabs={[{ key: 'cabang', label: 'Rekap Cabang' }, { key: 'magang', label: 'Rekap & Penilaian Magang' }]} value={tab} onChange={setTab} />
      {tab === 'cabang' ? (
        <>
          <PageTitle title="Rekap Cabang" subtitle={`Periode ${ym}`}
            right={<div className="flex items-center gap-2"><input type="month" className="input !w-auto" value={ym} onChange={(e) => setYm(e.target.value)} /><ExportBar name={`rekap-cabang-${ym}`} title={`Rekap Cabang ${ym}`} rows={exportRows.map(({ Jenis: _j, ...r }) => r)} /></div>} />
          <div className="mb-2 text-sm font-semibold">Per wilayah</div>
          <Table rows={perWilayah} />
          <div className="mb-2 mt-4 flex items-center justify-between text-sm font-semibold">
            <span>Per supervisor</span>
            <ExportBar name={`rekap-supervisor-${ym}`} title={`Rekap per Supervisor ${ym}`} rows={perSupervisor} />
          </div>
          <Table rows={perSupervisor} />
        </>
      ) : (
        <InternRekap title="Rekap & Penilaian Magang" />
      )}
    </div>
  )
}

export type { Profile }
