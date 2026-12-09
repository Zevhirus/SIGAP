import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { fmtDate } from '../lib/utils'
import { useToday } from '../lib/hooks'
import { Badge, Empty, Tabs } from '../components/ui'
import type { Logbook as LB } from '../lib/types'

export default function Logbook() {
  const { profile } = useAuth()
  const qc = useQueryClient()
  const today = useToday()

  const [tab, setTab] = useState('semua')
  const [editing, setEditing] = useState<LB | null>(null)
  const [date, setDate] = useState(today)
  const [loc, setLoc] = useState<'Kantor' | 'Site'>('Kantor')
  const [site, setSite] = useState('')
  const [activity, setActivity] = useState('')
  const [output, setOutput] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const q = useQuery({
    queryKey: ['my-logbooks', profile!.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('intern_logbooks').select('*').eq('intern_id', profile!.id).order('log_date', { ascending: false })
      if (error) throw error
      return data as LB[]
    },
  })
  const all = q.data ?? []
  const shown = tab === 'semua' ? all : all.filter((l) => l.status === tab)

  function startEdit(l: LB) {
    setEditing(l)
    setDate(l.log_date)
    setLoc(l.location_type)
    setSite(l.site_name ?? '')
    setActivity(l.activity)
    setOutput(l.work_output ?? '')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function reset() {
    setEditing(null)
    setDate(today)
    setLoc('Kantor')
    setSite('')
    setActivity('')
    setOutput('')
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setErr(null)
    if (loc === 'Site' && !site.trim()) return setErr('Nama site wajib diisi')
    setBusy(true)
    const payload = {
      location_type: loc, site_name: loc === 'Site' ? site.trim() : null,
      activity, work_output: output || null, status: 'menunggu', updated_at: new Date().toISOString(),
    }
    const res = editing
      ? await supabase.from('intern_logbooks').update(payload).eq('id', editing.id)
      : await supabase.from('intern_logbooks').insert({ ...payload, intern_id: profile!.id, supervisor_id: profile!.supervisor_id, log_date: date })
    if (res.error) {
      setErr(res.error.code === '23505' ? 'Logbook untuk tanggal ini sudah ada' : res.error.message)
    } else {
      reset()
      await qc.invalidateQueries({ queryKey: ['my-logbooks'] })
    }
    setBusy(false)
  }

  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">Logbook Harian</h1>

      <form onSubmit={submit} className="card space-y-3">
        <div className="text-sm font-medium">{editing ? `Revisi logbook ${fmtDate(editing.log_date)}` : 'Isi logbook baru'}</div>
        {!editing && (
          <div><label className="label">Tanggal</label><input type="date" className="input" value={date} max={today} onChange={(e) => setDate(e.target.value)} required /></div>
        )}
        <div className="flex gap-2">
          {(['Kantor', 'Site'] as const).map((l) => (
            <button type="button" key={l} onClick={() => setLoc(l)} className={`flex-1 rounded-lg border px-3 py-2 text-sm ${loc === l ? 'border-brand-500 bg-brand-50 text-brand-600' : 'border-slate-300'}`}>{l}</button>
          ))}
        </div>
        {loc === 'Site' && <div><label className="label">Nama site</label><input className="input" value={site} onChange={(e) => setSite(e.target.value)} /></div>}
        <div><label className="label">Kegiatan</label><textarea className="input" rows={3} value={activity} onChange={(e) => setActivity(e.target.value)} required /></div>
        <div><label className="label">Hasil kerja</label><textarea className="input" rows={2} value={output} onChange={(e) => setOutput(e.target.value)} /></div>
        {err && <div className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</div>}
        <div className="flex gap-2">
          <button className="btn-primary flex-1" disabled={busy}>{editing ? 'Kirim Ulang' : 'Kirim Logbook'}</button>
          {editing && <button type="button" className="btn-secondary" onClick={reset}>Batal</button>}
        </div>
      </form>

      <Tabs
        value={tab} onChange={setTab}
        tabs={[
          { key: 'semua', label: 'Semua' },
          { key: 'menunggu', label: 'Menunggu' },
          { key: 'disetujui', label: 'Disetujui' },
          { key: 'dikembalikan', label: 'Dikembalikan' },
        ]}
      />
      {shown.length === 0 && <Empty />}
      {shown.map((l) => (
        <div key={l.id} className="card space-y-1">
          <div className="flex items-center justify-between">
            <div className="font-medium">{fmtDate(l.log_date)} · {l.location_type}{l.site_name ? ` (${l.site_name})` : ''}</div>
            <Badge value={l.status} />
          </div>
          <div className="text-sm">{l.activity}</div>
          {l.work_output && <div className="text-xs text-slate-500">Hasil: {l.work_output}</div>}
          {l.reviewer_note && <div className="rounded-lg bg-orange-50 p-2 text-xs text-orange-800">Catatan pembimbing: {l.reviewer_note}</div>}
          {l.status === 'dikembalikan' && <button className="btn-secondary !py-1 text-xs" onClick={() => startEdit(l)}>Revisi & kirim ulang</button>}
        </div>
      ))}
    </div>
  )
}
