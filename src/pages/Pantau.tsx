import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Flag } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { useAttendanceRange, useRegions, useSubjects } from '../lib/data'
import { useToday, useTz } from '../lib/hooks'
import { Badge, Empty, Modal, PageTitle } from '../components/ui'
import { fmtTime, locLabel } from '../lib/utils'
import { AttendanceDetail } from './Riwayat'
import type { Attendance, Profile } from '../lib/types'

export default function Pantau() {
  const { profile } = useAuth()
  const qc = useQueryClient()
  const tz = useTz()
  const today = useToday()
  const role = profile!.role
  const isAdmin = role === 'admin_hr'

  const [date, setDate] = useState(today)
  const [status, setStatus] = useState('')
  const [loc, setLoc] = useState('')
  const [regionId, setRegionId] = useState('')
  const [roleF, setRoleF] = useState('')
  const [mine, setMine] = useState(false)
  const [sel, setSel] = useState<{ p: Profile; a: Attendance | null } | null>(null)
  const [note, setNote] = useState('')

  const subj = useSubjects()
  const att = useAttendanceRange(date, date)
  const regions = useRegions()

  const byUser = new Map((att.data ?? []).map((a) => [a.user_id, a]))
  let rows = (subj.data ?? []).map((p) => ({ p, a: byUser.get(p.id) ?? null }))
  if (isAdmin) {
    if (regionId) rows = rows.filter((r) => String(r.p.region_id) === regionId)
    if (roleF) rows = rows.filter((r) => r.p.role === roleF)
    if (mine) rows = rows.filter((r) => r.p.supervisor_id === profile!.id)
  }
  if (status) rows = rows.filter((r) => (status === 'belum' ? !r.a?.clock_in_at && !r.a : r.a?.status === status))
  if (loc) rows = rows.filter((r) => r.a?.location_type === loc)

  async function flag(on: boolean) {
    if (!sel?.a) return
    const { error } = await supabase.from('attendances').update({ is_flagged: on, flag_note: on ? note : null }).eq('id', sel.a.id)
    if (error) return alert(error.message)
    setSel(null); setNote('')
    await qc.invalidateQueries({ queryKey: ['att-range'] })
  }

  return (
    <div>
      <PageTitle title="Pantau Kehadiran" />
      <div className="card mb-3 grid grid-cols-2 gap-2 md:grid-cols-6">
        <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Semua status</option>
          <option value="tepat_waktu">Tepat waktu</option>
          <option value="terlambat">Terlambat</option>
          <option value="izin">Izin</option>
          <option value="sakit">Sakit</option>
          <option value="cuti">Cuti</option>
          <option value="alfa">Tidak masuk dengan izin</option>
        </select>
        {(role === 'pembimbing' || isAdmin) && (
          <select className="input" value={loc} onChange={(e) => setLoc(e.target.value)}>
            <option value="">Semua lokasi</option>
            <option value="kantor">WFO</option>
            <option value="site">On Site</option>
            <option value="wilayah">Dinas Luar</option>
          </select>
        )}
        {isAdmin && (
          <>
            <select className="input" value={regionId} onChange={(e) => setRegionId(e.target.value)}>
              <option value="">Semua wilayah</option>
              {(regions.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <select className="input" value={roleF} onChange={(e) => setRoleF(e.target.value)}>
              <option value="">Semua peran</option>
              <option value="pegawai_on_call">On Call</option>
              <option value="peserta_magang">Magang</option>
            </select>
            <button className={mine ? 'btn-primary' : 'btn-secondary'} onClick={() => setMine((m) => !m)}>Peserta binaan saya</button>
          </>
        )}
      </div>

      <div className="card overflow-x-auto !p-0">
        <table className="w-full">
          <thead className="border-b bg-slate-50">
            <tr><th className="th">Nama</th><th className="th">Masuk</th><th className="th">Pulang</th><th className="th">Lokasi</th><th className="th">Status</th><th className="th"></th></tr>
          </thead>
          <tbody>
            {rows.map(({ p, a }) => (
              <tr key={p.id} className="cursor-pointer border-b last:border-0 hover:bg-slate-50" onClick={() => { setSel({ p, a }); setNote(a?.flag_note ?? '') }}>
                <td className="td"><div className="font-medium">{p.full_name}</div><div className="text-xs text-slate-400">{p.user_code}</div></td>
                <td className="td">{fmtTime(a?.clock_in_at, tz)}</td>
                <td className="td">{fmtTime(a?.clock_out_at, tz)}</td>
                <td className="td">{locLabel(a?.location_type)}{a?.site_name ? ` – ${a.site_name}` : ''}</td>
                <td className="td">{a ? <Badge value={a.status} /> : <span className="text-xs text-slate-400">Belum absen</span>}</td>
                <td className="td">{a?.is_flagged && <Flag size={16} className="text-red-600" />}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <Empty />}
      </div>

      <Modal open={!!sel} onClose={() => setSel(null)} title={sel?.p.full_name ?? ''}>
        {sel && !sel.a && <div className="text-sm text-slate-500">Belum ada data absen pada tanggal ini.</div>}
        {sel?.a && (
          <div className="space-y-3">
            <AttendanceDetail a={sel.a} tz={tz} />
            <div>
              <label className="label">Catatan / alasan tandai bermasalah</label>
              <textarea className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <div className="flex gap-2">
              <button className="btn-danger flex-1" onClick={() => flag(true)}><Flag size={14} /> Tandai bermasalah</button>
              {sel.a.is_flagged && <button className="btn-secondary" onClick={() => flag(false)}>Hapus tanda</button>}
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
