import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, CalendarClock, MapPin, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAllProfiles, useRegions } from '../lib/data'
import { PageTitle, Badge } from '../components/ui'

interface RegionAssignment {
  id: string
  region_id: number
  supervisor_id: string
  start_date: string
  end_date: string
  is_active: boolean
  region?: { name: string } | null
  supervisor?: { full_name: string; user_code: string } | null
}

export default function PenugasanSpv() {
  const qc = useQueryClient()
  const profiles = useAllProfiles()
  const regions = useRegions()
  const [open, setOpen] = useState(false)
  const [regionId, setRegionId] = useState('')
  const [supervisor, setSupervisor] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const assignments = useQuery({
    queryKey: ['region-supervisor-assignments'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('region_supervisor_assignments')
        .select('*, region:regions!region_supervisor_assignments_region_id_fkey(name), supervisor:profiles!region_supervisor_assignments_supervisor_id_fkey(full_name,user_code)')
        .order('start_date', { ascending: false })
      if (error) throw error
      return data as RegionAssignment[]
    },
  })

  const all = profiles.data ?? []
  const supervisors = all.filter(p => p.role === 'supervisor' && p.is_active)
  const regionRows = regions.data ?? []

  async function save(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!regionId || !supervisor || !start || !end) return setError('Semua kolom wajib diisi.')
    if (end < start) return setError('Tanggal akhir tidak boleh sebelum tanggal mulai.')
    setBusy(true)
    const { error } = await supabase.from('region_supervisor_assignments').insert({
      region_id: Number(regionId), supervisor_id: supervisor, start_date: start, end_date: end, is_active: true,
    })
    setBusy(false)
    if (error) return setError(error.message)
    setOpen(false)
    setRegionId(''); setSupervisor(''); setStart(''); setEnd('')
    await qc.invalidateQueries({ queryKey: ['region-supervisor-assignments'] })
    await qc.invalidateQueries()
  }

  async function deactivate(id: string) {
    if (!confirm('Nonaktifkan penugasan SPV wilayah ini? Pegawai di wilayah tersebut tidak lagi diarahkan ke penugasan ini.')) return
    const { error } = await supabase.from('region_supervisor_assignments').update({ is_active: false }).eq('id', id)
    if (error) return alert(error.message)
    await qc.invalidateQueries({ queryKey: ['region-supervisor-assignments'] })
    await qc.invalidateQueries()
  }

  return <div>
    <PageTitle title="Penugasan SPV per Wilayah" right={<button className="btn-primary" onClick={() => { setError(''); setOpen(v => !v) }}><Plus size={16}/> Tambah SPV Wilayah</button>} />
    <div className="mb-4 rounded-xl border border-sky-100 bg-sky-50 p-3 text-sm text-sky-900">
      <div className="flex items-center gap-2 font-semibold"><MapPin size={16}/> Satu wilayah memiliki SPV penanggung jawab</div>
      <p className="mt-1">Pegawai on call otomatis mengikuti SPV berdasarkan wilayah pada profilnya. Persetujuan clock in dan clock out mengikuti periode penugasan.</p>
    </div>
    {open && <form onSubmit={save} className="card mb-4 space-y-3">
      <div className="grid gap-3 md:grid-cols-2">
        <div><label className="label">Wilayah *</label><select className="input" value={regionId} onChange={e => setRegionId(e.target.value)} required><option value="">Pilih wilayah</option>{regionRows.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
        <div><label className="label">SPV Penanggung Jawab *</label><select className="input" value={supervisor} onChange={e => setSupervisor(e.target.value)} required><option value="">Pilih SPV</option>{supervisors.map(p => <option key={p.id} value={p.id}>{p.full_name} ({p.user_code}){p.region_id ? ` — wilayah profil ${regionRows.find(r => r.id === p.region_id)?.name ?? p.region_id}` : ''}</option>)}</select></div>
        <div><label className="label">Tanggal Mulai *</label><input type="date" className="input" value={start} onChange={e => setStart(e.target.value)} required/></div>
        <div><label className="label">Tanggal Akhir *</label><input type="date" className="input" value={end} onChange={e => setEnd(e.target.value)} min={start || undefined} required/></div>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2"><button className="btn-primary" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan Penugasan Wilayah'}</button><button type="button" className="btn-secondary" onClick={() => setOpen(false)}>Batal</button></div>
    </form>}
    {assignments.isLoading ? <p className="text-sm text-slate-400">Memuat penugasan…</p> : assignments.error ? <div className="card text-sm text-red-600">{assignments.error.message}. Jalankan migration region_supervisor_assignments.sql terlebih dahulu.</div> : <div className="card overflow-x-auto !p-0"><table className="w-full"><thead className="border-b bg-slate-50"><tr><th className="th">Wilayah</th><th className="th">SPV Penanggung Jawab</th><th className="th">Periode</th><th className="th">Status</th><th className="th">Aksi</th></tr></thead><tbody>{(assignments.data ?? []).map(a => <tr key={a.id} className="border-b last:border-0"><td className="td font-medium">{a.region?.name ?? `Wilayah #${a.region_id}`}</td><td className="td"><div>{a.supervisor?.full_name ?? 'Akun tidak ditemukan'}</div><div className="text-xs text-slate-500">{a.supervisor?.user_code}</div></td><td className="td text-sm">{a.start_date} – {a.end_date}</td><td className="td"><Badge value={a.is_active ? 'disetujui' : 'dibatalkan'}/></td><td className="td">{a.is_active && <button className="text-xs text-red-600" onClick={() => void deactivate(a.id)}><Trash2 size={14} className="inline"/> Nonaktifkan</button>}</td></tr>)}</tbody></table>{(assignments.data ?? []).length === 0 && <div className="p-6 text-center text-sm text-slate-500">Belum ada penugasan SPV per wilayah.</div>}</div>}
    <div className="mt-3 flex items-start gap-2 rounded-xl bg-sky-50 p-3 text-xs text-sky-800"><CalendarClock size={16} className="mt-0.5 shrink-0"/>Periode berlaku inklusif: tanggal mulai dan tanggal akhir ikut dihitung. Nonaktifkan penugasan lama sebelum menetapkan pengganti untuk wilayah yang sama.</div>
  </div>
}
