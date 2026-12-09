import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { currentYm, fmtDate, fmtTime, monthRange, locLabel, apprKey } from '../lib/utils'
import { useTz } from '../lib/hooks'
import { Badge, Empty, Modal, StorageImage } from '../components/ui'
import type { Attendance } from '../lib/types'

export default function Riwayat() {
  const { profile } = useAuth()
  const tz = useTz()
  const isIntern = profile!.role === 'peserta_magang'
  const [ym, setYm] = useState(currentYm(tz))
  const [sel, setSel] = useState<Attendance | null>(null)
  const { from, to } = monthRange(ym)

  const q = useQuery({
    queryKey: ['riwayat', profile!.id, ym],
    queryFn: async () => {
      const { data, error } = await supabase.from('attendances').select('*').eq('user_id', profile!.id)
        .gte('attendance_date', from).lte('attendance_date', to).order('attendance_date', { ascending: false })
      if (error) throw error
      return data as Attendance[]
    },
  })

  const rows = q.data ?? []
  const kantor = rows.filter((r) => r.clock_in_at && r.clock_in_approval !== 'rejected' && r.location_type === 'kantor').length
  const site = rows.filter((r) => r.clock_in_at && r.clock_in_approval !== 'rejected' && r.location_type === 'site').length

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Riwayat Kehadiran</h1>
        <input type="month" className="input !w-auto" value={ym} onChange={(e) => setYm(e.target.value)} />
      </div>

      {isIntern && (
        <div className="grid grid-cols-2 gap-3">
          <div className="card"><div className="text-xs text-slate-500">Total hari WFO</div><div className="text-2xl font-bold">{kantor}</div></div>
          <div className="card"><div className="text-xs text-slate-500">Total hari On Site</div><div className="text-2xl font-bold">{site}</div></div>
        </div>
      )}

      {rows.length === 0 && <Empty />}
      {rows.map((r) => (
        <button key={r.id} onClick={() => setSel(r)} className="card block w-full text-left hover:bg-slate-50">
          <div className="flex items-center justify-between">
            <div className="font-medium">{fmtDate(r.attendance_date)}</div>
            <Badge value={r.status} />
          </div>
          <div className="mt-1 flex gap-4 text-xs text-slate-500">
            <span>Masuk {fmtTime(r.clock_in_at, tz)}</span>
            <span>Pulang {fmtTime(r.clock_out_at, tz)}</span>
            <span>{locLabel(r.location_type)}{r.site_name ? `: ${r.site_name}` : ''}</span>
          </div>
        </button>
      ))}

      <Modal open={!!sel} onClose={() => setSel(null)} title={sel ? `Detail ${fmtDate(sel.attendance_date)}` : ''}>
        {sel && <AttendanceDetail a={sel} tz={tz} />}
      </Modal>
    </div>
  )
}

export function AttendanceDetail({ a, tz }: { a: Attendance; tz: string }) {
  return (
    <div className="space-y-3 text-sm">
      <div className="grid grid-cols-2 gap-2">
        <div><div className="text-xs text-slate-500">Masuk</div>{fmtTime(a.clock_in_at, tz)}</div>
        <div><div className="text-xs text-slate-500">Pulang</div>{fmtTime(a.clock_out_at, tz)}</div>
        <div><div className="text-xs text-slate-500">Status</div><Badge value={a.status} /></div>
        <div><div className="text-xs text-slate-500">Lokasi</div><span>{locLabel(a.location_type)}</span>{a.site_name ? ` – ${a.site_name}` : ''}</div>
      </div>
      <div>
        <div className="text-xs text-slate-500">Koordinat masuk</div>
        {a.clock_in_lat != null ? `${a.clock_in_lat.toFixed(6)}, ${a.clock_in_lng?.toFixed(6)} (±${Math.round(a.clock_in_accuracy ?? 0)} m)` : '-'}
      </div>
      <div>
        <div className="text-xs text-slate-500">Koordinat pulang</div>
        {a.clock_out_lat != null ? `${a.clock_out_lat.toFixed(6)}, ${a.clock_out_lng?.toFixed(6)} (±${Math.round(a.clock_out_accuracy ?? 0)} m)` : '-'}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <div className="text-xs text-slate-500">Persetujuan masuk</div>
          <Badge value={apprKey(a.clock_in_approval)} />
          {a.clock_in_review_note && <div className="mt-1 text-xs text-slate-600">{a.clock_in_review_note}</div>}
        </div>
        {a.clock_out_at && (
          <div>
            <div className="text-xs text-slate-500">Persetujuan pulang</div>
            <Badge value={apprKey(a.clock_out_approval)} />
            {a.clock_out_review_note && <div className="mt-1 text-xs text-slate-600">{a.clock_out_review_note}</div>}
          </div>
        )}
      </div>
      {a.user_note && <div><div className="text-xs text-slate-500">Catatan</div>{a.user_note}</div>}
      {a.is_flagged && <div className="rounded-lg bg-red-50 p-2 text-red-700">Ditandai bermasalah: {a.flag_note || '-'}</div>}
      {a.is_outside_schedule && <div className="rounded-lg bg-amber-50 p-2 text-amber-700">Di luar jadwal · konfirmasi: {a.schedule_confirm_status}</div>}
      <div>
        <div className="mb-1 text-xs text-slate-500">Selfie masuk</div>
        <StorageImage bucket="selfies" path={a.clock_in_photo_url} />
      </div>
      {a.clock_out_photo_url && (
        <div>
          <div className="mb-1 text-xs text-slate-500">Selfie pulang</div>
          <StorageImage bucket="selfies" path={a.clock_out_photo_url} />
        </div>
      )}
    </div>
  )
}
