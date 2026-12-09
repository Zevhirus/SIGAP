import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { MapPin, Plus, Save, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useRegions } from '../lib/data'
import { getPosition } from '../lib/hooks'
import { PageTitle, Tabs } from '../components/ui'
import type { Region } from '../lib/types'

function useTable<T>(table: string, order = 'id') {
  return useQuery({
    queryKey: ['master', table],
    queryFn: async () => {
      const { data, error } = await supabase.from(table).select('*').order(order)
      if (error) throw error
      return data as T[]
    },
  })
}

export default function Master() {
  const [tab, setTab] = useState('wilayah')
  return (
    <div>
      <PageTitle title="Data Master" />
      <Tabs
        value={tab} onChange={setTab}
        tabs={[
          { key: 'wilayah', label: 'Wilayah & Kantor' },
          { key: 'site', label: 'Site / Proyek' },
          { key: 'jam', label: 'Jam Kerja' },
          { key: 'libur', label: 'Hari Libur' },
          { key: 'jenis', label: 'Jenis Pengajuan' },
        ]}
      />
      {tab === 'wilayah' && <Wilayah />}
      {tab === 'site' && <Sites />}
      {tab === 'jam' && <WorkSettings />}
      {tab === 'libur' && <Holidays />}
      {tab === 'jenis' && <RequestTypes />}
    </div>
  )
}

function Wilayah() {
  const qc = useQueryClient()
  const { data } = useRegions()
  const [draft, setDraft] = useState<Record<number, Region>>({})
  const [nw, setNw] = useState({ name: '', timezone: 'Asia/Makassar' })
  const rows = (data ?? []).map((r) => draft[r.id] ?? r)

  async function save(r: Region) {
    const { error } = await supabase.from('regions').update({
      name: r.name, timezone: r.timezone, office_lat: r.office_lat, office_lng: r.office_lng, radius_meters: r.radius_meters,
    }).eq('id', r.id)
    if (error) return alert(error.message)
    await qc.invalidateQueries()
    alert('Tersimpan')
  }
  async function create() {
    if (!nw.name.trim()) return
    const { error } = await supabase.from('regions').insert(nw)
    if (error) return alert(error.message)
    setNw({ name: '', timezone: 'Asia/Makassar' })
    await qc.invalidateQueries()
  }
  const set = (r: Region, patch: Partial<Region>) => setDraft({ ...draft, [r.id]: { ...r, ...patch } })
  const num = (v: string) => (v === '' ? null : Number(v))

  return (
    <div className="space-y-3">
      {rows.map((r) => (
        <div key={r.id} className="card grid grid-cols-2 gap-2 md:grid-cols-6">
          <div className="md:col-span-1"><label className="label">Nama</label><input className="input" value={r.name} onChange={(e) => set(r, { name: e.target.value })} /></div>
          <div><label className="label">Zona waktu</label>
            <select className="input" value={r.timezone} onChange={(e) => set(r, { timezone: e.target.value })}>
              <option value="Asia/Jakarta">WIB (Asia/Jakarta)</option>
              <option value="Asia/Makassar">WITA (Asia/Makassar)</option>
              <option value="Asia/Jayapura">WIT (Asia/Jayapura)</option>
            </select></div>
          <div><label className="label">Latitude kantor</label><input className="input" type="number" step="any" value={r.office_lat ?? ''} onChange={(e) => set(r, { office_lat: num(e.target.value) })} /></div>
          <div><label className="label">Longitude kantor</label><input className="input" type="number" step="any" value={r.office_lng ?? ''} onChange={(e) => set(r, { office_lng: num(e.target.value) })} /></div>
          <div><label className="label">Radius (m)</label><input className="input" type="number" value={r.radius_meters} onChange={(e) => set(r, { radius_meters: Number(e.target.value) })} /></div>
          <div className="flex items-end"><button className="btn-primary w-full" onClick={() => save(r)}><Save size={14} /> Simpan</button></div>
        </div>
      ))}
      <div className="card flex flex-wrap items-end gap-2">
        <div><label className="label">Wilayah baru</label><input className="input" value={nw.name} onChange={(e) => setNw({ ...nw, name: e.target.value })} /></div>
        <div><label className="label">Zona waktu</label>
          <select className="input" value={nw.timezone} onChange={(e) => setNw({ ...nw, timezone: e.target.value })}>
            <option value="Asia/Jakarta">WIB</option><option value="Asia/Makassar">WITA</option><option value="Asia/Jayapura">WIT</option>
          </select></div>
        <button className="btn-secondary" onClick={create}><Plus size={14} /> Tambah</button>
      </div>
    </div>
  )
}

interface Site { id: number; name: string; region_id: number | null; is_active: boolean; lat: number | null; lng: number | null; radius_meters: number }
function Sites() {
  const qc = useQueryClient()
  const sites = useTable<Site>('sites')
  const regions = useRegions()
  const [name, setName] = useState('')
  const [regionId, setRegionId] = useState('')
  const [lat, setLat] = useState('')
  const [lng, setLng] = useState('')
  const [radius, setRadius] = useState('300')
  const [gpsBusy, setGpsBusy] = useState(false)
  const refresh = () => qc.invalidateQueries({ queryKey: ['master', 'sites'] })

  async function useMyLocation(apply: (la: number, ln: number) => void | Promise<void>) {
    setGpsBusy(true)
    try {
      const p = await getPosition()
      await apply(Number(p.coords.latitude.toFixed(7)), Number(p.coords.longitude.toFixed(7)))
    } catch (e) {
      alert(`Tidak bisa membaca lokasi: ${(e as Error).message}`)
    }
    setGpsBusy(false)
  }

  async function add() {
    if (!name.trim()) return
    const la = lat.trim() === '' ? null : Number(lat)
    const ln = lng.trim() === '' ? null : Number(lng)
    if ((la == null) !== (ln == null)) return alert('Isi lintang dan bujur sekaligus, atau kosongkan keduanya')
    if ((la != null && (Number.isNaN(la) || la < -90 || la > 90)) || (ln != null && (Number.isNaN(ln) || ln < -180 || ln > 180))) return alert('Koordinat tidak valid')
    const rad = Number(radius)
    if (!Number.isFinite(rad) || rad < 20 || rad > 5000) return alert('Radius harus 20 - 5000 meter')
    const { error } = await supabase.from('sites').insert({
      name: name.trim(), region_id: regionId ? Number(regionId) : null, lat: la, lng: ln, radius_meters: Math.round(rad),
    })
    if (error) return alert(error.message)
    setName(''); setLat(''); setLng(''); await refresh()
  }
  async function setPoint(s: Site, la: number, ln: number) {
    const { error } = await supabase.from('sites').update({ lat: la, lng: ln }).eq('id', s.id)
    if (error) alert(error.message)
    await refresh()
  }
  async function toggle(s: Site) {
    await supabase.from('sites').update({ is_active: !s.is_active }).eq('id', s.id)
    await refresh()
  }
  async function del(s: Site) {
    if (!confirm(`Hapus site ${s.name}?`)) return
    const { error } = await supabase.from('sites').delete().eq('id', s.id)
    if (error) alert(error.message)
    await refresh()
  }

  return (
    <div className="space-y-3">
      <div className="card space-y-3">
        <div className="flex flex-wrap items-end gap-2">
          <div><label className="label">Nama site / proyek</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div><label className="label">Wilayah</label>
            <select className="input" value={regionId} onChange={(e) => setRegionId(e.target.value)}><option value="">-</option>{(regions.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div><label className="label">Lintang</label><input className="input w-36" inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} placeholder="-5.1734449" /></div>
          <div><label className="label">Bujur</label><input className="input w-36" inputMode="decimal" value={lng} onChange={(e) => setLng(e.target.value)} placeholder="119.417217" /></div>
          <div><label className="label">Radius (m)</label><input className="input w-24" inputMode="numeric" value={radius} onChange={(e) => setRadius(e.target.value)} /></div>
          <button className="btn-secondary" disabled={gpsBusy} onClick={() => useMyLocation((la, ln) => { setLat(String(la)); setLng(String(ln)) })}><MapPin size={14} /> Pakai lokasi saya</button>
          <button className="btn-primary" onClick={add}><Plus size={14} /> Tambah</button>
        </div>
        <p className="text-xs text-slate-500">Titik koordinat dipakai untuk mengecek radius saat On Site. Tanpa koordinat, absen tetap bisa tetapi radius tidak dicek. Tip: salin koordinat dari Google Maps (klik kanan pada titik lokasi).</p>
      </div>
      <div className="card !p-0">
        {(sites.data ?? []).map((s) => (
          <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2 last:border-0">
            <div className="text-sm">
              <span className={s.is_active ? '' : 'text-slate-400 line-through'}>{s.name}</span>{' '}
              <span className="text-xs text-slate-400">· {regions.data?.find((r) => r.id === s.region_id)?.name ?? '-'}</span>
              <div className="text-xs text-slate-500">
                {s.lat != null && s.lng != null
                  ? <>{s.lat.toFixed(6)}, {s.lng.toFixed(6)} · radius {s.radius_meters} m · <a className="text-brand-600" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps?q=${s.lat},${s.lng}`}>peta</a></>
                  : <span className="text-amber-700">Titik belum diisi (radius tidak dicek)</span>}
              </div>
            </div>
            <div className="flex gap-3 text-xs">
              <button className="text-brand-600" disabled={gpsBusy} onClick={() => useMyLocation((la, ln) => setPoint(s, la, ln))}>Set titik dari lokasi saya</button>
              <button className="text-brand-600" onClick={() => toggle(s)}>{s.is_active ? 'Nonaktifkan' : 'Aktifkan'}</button>
              <button className="text-red-600" onClick={() => del(s)}><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

interface WS { id: number; region_id: number | null; start_time: string; end_time: string; late_tolerance_minutes: number; logbook_deadline_hours: number; escalation_hours: number }
function WorkSettings() {
  const qc = useQueryClient()
  const ws = useTable<WS>('work_settings')
  const regions = useRegions()
  const [draft, setDraft] = useState<Record<number, WS>>({})
  const rows = (ws.data ?? []).map((w) => draft[w.id] ?? w)
  const set = (w: WS, patch: Partial<WS>) => setDraft({ ...draft, [w.id]: { ...w, ...patch } })

  async function save(w: WS) {
    const { error } = await supabase.from('work_settings').update({
      start_time: w.start_time, end_time: w.end_time, late_tolerance_minutes: w.late_tolerance_minutes,
      logbook_deadline_hours: w.logbook_deadline_hours, escalation_hours: w.escalation_hours,
    }).eq('id', w.id)
    if (error) return alert(error.message)
    await qc.invalidateQueries({ queryKey: ['master', 'work_settings'] })
    alert('Tersimpan')
  }
  async function addRegion(regionId: number) {
    const { error } = await supabase.from('work_settings').insert({ region_id: regionId })
    if (error) return alert(error.message)
    await qc.invalidateQueries({ queryKey: ['master', 'work_settings'] })
  }
  const used = new Set((ws.data ?? []).map((w) => w.region_id))

  return (
    <div className="space-y-3">
      {rows.map((w) => (
        <div key={w.id} className="card">
          <div className="mb-2 text-sm font-semibold">{w.region_id ? regions.data?.find((r) => r.id === w.region_id)?.name : 'Default (semua wilayah)'}</div>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
            <div><label className="label">Jam masuk</label><input type="time" className="input" value={w.start_time.slice(0, 5)} onChange={(e) => set(w, { start_time: e.target.value })} /></div>
            <div><label className="label">Jam pulang</label><input type="time" className="input" value={w.end_time.slice(0, 5)} onChange={(e) => set(w, { end_time: e.target.value })} /></div>
            <div><label className="label">Toleransi (menit)</label><input type="number" className="input" value={w.late_tolerance_minutes} onChange={(e) => set(w, { late_tolerance_minutes: Number(e.target.value) })} /></div>
            <div><label className="label">Batas logbook (jam)</label><input type="number" className="input" value={w.logbook_deadline_hours} onChange={(e) => set(w, { logbook_deadline_hours: Number(e.target.value) })} /></div>
            <div><label className="label">Eskalasi (jam)</label><input type="number" className="input" value={w.escalation_hours} onChange={(e) => set(w, { escalation_hours: Number(e.target.value) })} /></div>
            <div className="flex items-end"><button className="btn-primary w-full" onClick={() => save(w)}><Save size={14} /> Simpan</button></div>
          </div>
        </div>
      ))}
      <div className="card flex flex-wrap items-center gap-2 text-sm">
        <span className="text-slate-500">Atur khusus wilayah:</span>
        {(regions.data ?? []).filter((r) => !used.has(r.id)).map((r) => (
          <button key={r.id} className="btn-secondary !py-1 text-xs" onClick={() => addRegion(r.id)}>+ {r.name}</button>
        ))}
      </div>
    </div>
  )
}

interface Holiday { id: number; holiday_date: string; description: string | null }
function Holidays() {
  const qc = useQueryClient()
  const hs = useTable<Holiday>('holidays', 'holiday_date')
  const [date, setDate] = useState('')
  const [desc, setDesc] = useState('')
  const refresh = () => qc.invalidateQueries({ queryKey: ['master', 'holidays'] })

  async function add() {
    if (!date) return
    const { error } = await supabase.from('holidays').insert({ holiday_date: date, description: desc || null })
    if (error) return alert(error.message)
    setDate(''); setDesc(''); await refresh()
  }
  async function del(h: Holiday) {
    await supabase.from('holidays').delete().eq('id', h.id)
    await refresh()
  }

  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-end gap-2">
        <div><label className="label">Tanggal</label><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="grow"><label className="label">Keterangan</label><input className="input" value={desc} onChange={(e) => setDesc(e.target.value)} /></div>
        <button className="btn-primary" onClick={add}><Plus size={14} /> Tambah</button>
      </div>
      <div className="card !p-0">
        {(hs.data ?? []).map((h) => (
          <div key={h.id} className="flex items-center justify-between border-b px-3 py-2 text-sm last:border-0">
            <span>{h.holiday_date} · {h.description ?? '-'}</span>
            <button className="text-red-600" onClick={() => del(h)}><Trash2 size={14} /></button>
          </div>
        ))}
      </div>
    </div>
  )
}

interface RT { id: number; code: string; label: string; is_active: boolean }
function RequestTypes() {
  const qc = useQueryClient()
  const rts = useTable<RT>('request_types')
  const [code, setCode] = useState('')
  const [label, setLabel] = useState('')
  const refresh = () => qc.invalidateQueries({ queryKey: ['master', 'request_types'] })

  async function add() {
    if (!code.trim() || !label.trim()) return
    const { error } = await supabase.from('request_types').insert({ code: code.trim().toLowerCase(), label: label.trim() })
    if (error) return alert(error.message)
    setCode(''); setLabel(''); await refresh()
  }
  async function toggle(r: RT) {
    await supabase.from('request_types').update({ is_active: !r.is_active }).eq('id', r.id)
    await refresh()
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-500">Catatan: kolom <code>leave_type</code> pada pengajuan dibatasi ke izin / sakit / cuti. Jenis baru memerlukan penyesuaian constraint di database.</p>
      <div className="card flex flex-wrap items-end gap-2">
        <div><label className="label">Kode</label><input className="input" value={code} onChange={(e) => setCode(e.target.value)} /></div>
        <div><label className="label">Label</label><input className="input" value={label} onChange={(e) => setLabel(e.target.value)} /></div>
        <button className="btn-primary" onClick={add}><Plus size={14} /> Tambah</button>
      </div>
      <div className="card !p-0">
        {(rts.data ?? []).map((r) => (
          <div key={r.id} className="flex items-center justify-between border-b px-3 py-2 text-sm last:border-0">
            <span className={r.is_active ? '' : 'text-slate-400 line-through'}>{r.label} <span className="text-xs text-slate-400">({r.code})</span></span>
            <button className="text-xs text-brand-600" onClick={() => toggle(r)}>{r.is_active ? 'Nonaktifkan' : 'Aktifkan'}</button>
          </div>
        ))}
      </div>
    </div>
  )
}
