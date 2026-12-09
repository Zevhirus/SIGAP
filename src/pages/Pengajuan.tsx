import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { fmtDate } from '../lib/utils'
import { useToday } from '../lib/hooks'
import { Badge, Empty, Modal, StorageLink, Tabs } from '../components/ui'
import type { LeaveRequest } from '../lib/types'

const MAX_FILE_BYTES = 5 * 1024 * 1024
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']

export default function Pengajuan() {
  const { profile } = useAuth()
  const qc = useQueryClient()
  const today = useToday()
  const isIntern = profile!.role === 'peserta_magang'
  const types = isIntern ? (['izin', 'sakit'] as const) : (['izin', 'sakit', 'cuti'] as const)

  const [tab, setTab] = useState('menunggu')
  const [open, setOpen] = useState(false)
  const [cat, setCat] = useState<'perizinan' | 'koreksi_absen'>('perizinan')
  const [type, setType] = useState<'izin' | 'sakit' | 'cuti'>('izin')
  const [start, setStart] = useState(today)
  const [end, setEnd] = useState(today)
  const [reason, setReason] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const q = useQuery({
    queryKey: ['my-leaves', profile!.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('leave_requests').select('*').eq('user_id', profile!.id).order('created_at', { ascending: false })
      if (error) throw error
      return data as LeaveRequest[]
    },
  })
  const all = q.data ?? []
  const shown = all.filter((r) => (tab === 'menunggu' ? r.status === 'menunggu' : tab === 'disetujui' ? r.status === 'disetujui' : r.status === 'ditolak' || r.status === 'dibatalkan'))
  const count = (s: string[]) => all.filter((r) => s.includes(r.status)).length

  async function submit(e: FormEvent) {
    e.preventDefault()
    setErr(null)
    if (end < start) return setErr('Tanggal selesai tidak boleh sebelum tanggal mulai')
    setBusy(true)
    try {
      let path: string | null = null
      if (file) {
        if (file.size > MAX_FILE_BYTES) throw new Error('Ukuran lampiran maksimal 5 MB')
        if (!ALLOWED_TYPES.includes(file.type)) throw new Error('Lampiran harus berupa gambar (JPG/PNG/WebP) atau PDF')
        path = `${profile!.id}/${Date.now()}-${file.name.replace(/[^\w.\-]/g, '_')}`
        const up = await supabase.storage.from('attachments').upload(path, file, { contentType: file.type, upsert: false })
        if (up.error) throw up.error
      }
      const { error } = await supabase.from('leave_requests').insert({
        user_id: profile!.id, request_category: cat, leave_type: cat === 'perizinan' ? type : null,
        start_date: start, end_date: end, reason, attachment_url: path, status: 'menunggu',
      })
      if (error) throw error
      setOpen(false)
      setReason('')
      setFile(null)
      await qc.invalidateQueries({ queryKey: ['my-leaves'] })
    } catch (e2) {
      setErr((e2 as Error).message)
    }
    setBusy(false)
  }

  async function cancel(id: string) {
    if (!confirm('Batalkan pengajuan ini?')) return
    await supabase.from('leave_requests').update({ status: 'dibatalkan' }).eq('id', id)
    await qc.invalidateQueries({ queryKey: ['my-leaves'] })
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Pengajuan</h1>
        <button className="btn-primary" onClick={() => setOpen(true)}><Plus size={16} /> Ajukan</button>
      </div>

      <Tabs
        value={tab} onChange={setTab}
        tabs={[
          { key: 'menunggu', label: 'Menunggu', count: count(['menunggu']) },
          { key: 'disetujui', label: 'Disetujui', count: count(['disetujui']) },
          { key: 'ditolak', label: 'Ditolak', count: count(['ditolak', 'dibatalkan']) },
        ]}
      />

      {shown.length === 0 && <Empty />}
      {shown.map((r) => (
        <div key={r.id} className="card space-y-1">
          <div className="flex items-center justify-between">
            <div className="font-medium capitalize">{r.leave_type ?? 'Koreksi absen'}</div>
            <Badge value={r.status} />
          </div>
          <div className="text-xs text-slate-500">{fmtDate(r.start_date)} – {fmtDate(r.end_date)}</div>
          <div className="text-sm">{r.reason}</div>
          <StorageLink path={r.attachment_url} />
          {r.reviewer_note && (
            <div className="rounded-lg bg-slate-50 p-2 text-xs text-slate-600">
              Catatan {isIntern ? 'pembimbing' : 'supervisor'}: {r.reviewer_note}
            </div>
          )}
          {r.status === 'menunggu' && <button className="btn-secondary !py-1 text-xs" onClick={() => cancel(r.id)}>Batalkan</button>}
        </div>
      ))}

      <Modal open={open} onClose={() => setOpen(false)} title="Form Pengajuan">
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="label">Kategori</label>
            <select className="input" value={cat} onChange={(e) => setCat(e.target.value as typeof cat)}>
              <option value="perizinan">Perizinan</option>
              <option value="koreksi_absen">Koreksi absen</option>
            </select>
          </div>
          {cat === 'perizinan' && (
            <div>
              <label className="label">Jenis</label>
              <select className="input" value={type} onChange={(e) => setType(e.target.value as typeof type)}>
                {types.map((t) => <option key={t} value={t} className="capitalize">{t}</option>)}
              </select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <div><label className="label">Mulai</label><input type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} required /></div>
            <div><label className="label">Selesai</label><input type="date" className="input" value={end} min={start} onChange={(e) => setEnd(e.target.value)} required /></div>
          </div>
          <div><label className="label">Alasan</label><textarea className="input" rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} required /></div>
          <div><label className="label">Lampiran (surat dokter, dll.)</label><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" /></div>
          {err && <div className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</div>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? 'Mengirim…' : 'Kirim Pengajuan'}</button>
        </form>
      </Modal>
    </div>
  )
}
