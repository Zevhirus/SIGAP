import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { useAttendanceRange, useLeaves, useLogbooks, useSubjects } from '../lib/data'
import { Badge, Empty, Modal, PageTitle, StorageImage, StorageLink, Tabs } from '../components/ui'
import { fmtDate, fmtTime, locLabel, apprKey } from '../lib/utils'
import { useTz } from '../lib/hooks'
import type { Attendance, LeaveRequest, Logbook } from '../lib/types'

export default function Persetujuan() {
  const { profile } = useAuth()
  const role = profile!.role
  const isAdmin = role === 'admin_hr'
  const subj = useSubjects()
  const leaves = useLeaves()
  const logs = useLogbooks()

  const baseTabs =
    role === 'supervisor'
      ? [{ key: 'absen', label: 'Absen' }, { key: 'izin', label: 'Izin/Sakit/Cuti' }, { key: 'koreksi', label: 'Koreksi Absen' }, { key: 'luar', label: 'Di Luar Jadwal' }]
      : role === 'pembimbing'
        ? [{ key: 'absen', label: 'Absen' }, { key: 'izin', label: 'Izin/Sakit' }, { key: 'koreksi', label: 'Koreksi Absen' }, { key: 'logbook', label: 'Logbook' }]
        : [{ key: 'absen', label: 'Absen' }, { key: 'magang', label: 'Magang (binaan saya)' }, { key: 'logbook', label: 'Logbook binaan' }, { key: 'eskalasi', label: 'Eskalasi' }]

  const [tab, setTab] = useState(baseTabs[0].key)
  const [sub, setSub] = useState<'menunggu' | 'disetujui' | 'ditolak'>('menunggu')

  const byId = new Map((subj.data ?? []).map((p) => [p.id, p]))
  const all = leaves.data ?? []

  let list: LeaveRequest[] = all
  if (tab === 'izin') list = all.filter((l) => l.request_category === 'perizinan')
  if (tab === 'koreksi') list = all.filter((l) => l.request_category === 'koreksi_absen')
  if (tab === 'magang') list = all.filter((l) => byId.get(l.user_id)?.role === 'peserta_magang' && l.profiles?.supervisor_id === profile!.id)
  if (tab === 'eskalasi') list = all.filter((l) => byId.get(l.user_id)?.role === 'pegawai_on_call' && (l.is_escalated || l.status !== 'menunggu'))
  const filtered = list.filter((l) => (sub === 'ditolak' ? l.status === 'ditolak' || l.status === 'dibatalkan' : l.status === sub))

  return (
    <div>
      <PageTitle title="Persetujuan" />
      <Tabs tabs={baseTabs} value={tab} onChange={setTab} />

      {tab === 'absen' && <AttendanceApproval />}
      {tab === 'luar' && <OutsideSchedule />}
      {tab === 'logbook' && <LogbookReview logs={logs.data ?? []} />}

      {tab !== 'luar' && tab !== 'logbook' && tab !== 'absen' && (
        <>
          <div className="mb-3 flex gap-2">
            {(['menunggu', 'disetujui', 'ditolak'] as const).map((s) => (
              <button key={s} onClick={() => setSub(s)} className={sub === s ? 'btn-primary !py-1' : 'btn-secondary !py-1'}>
                {s[0].toUpperCase() + s.slice(1)}
              </button>
            ))}
          </div>
          {tab === 'eskalasi' && (
            <p className="mb-2 text-xs text-slate-500">Pengajuan on call yang dieskalasi (melewati batas waktu / supervisor berhalangan). Admin dapat menandai pengajuan menunggu sebagai eskalasi dari kartu di bawah.</p>
          )}
          {filtered.length === 0 && <Empty />}
          <div className="space-y-2">
            {filtered.map((l) => <LeaveCard key={l.id} l={l} isAdmin={isAdmin} escalTab={tab === 'eskalasi'} onDone={() => leaves.refetch()} />)}
          </div>
          {tab === 'eskalasi' && sub === 'menunggu' && <EscalatableList all={all} byId={byId} onDone={() => leaves.refetch()} />}
        </>
      )}
    </div>
  )
}

function capacityOf(role: string, isIntern: boolean): 'supervisor' | 'pembimbing' | 'admin' {
  if (role === 'supervisor') return 'supervisor'
  if (role === 'pembimbing') return 'pembimbing'
  return isIntern ? 'pembimbing' : 'admin'
}

function LeaveCard({ l, isAdmin, escalTab, onDone }: { l: LeaveRequest; isAdmin: boolean; escalTab: boolean; onDone: () => void }) {
  const { profile } = useAuth()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const isIntern = l.profiles?.role === 'peserta_magang'

  async function decide(status: 'disetujui' | 'ditolak') {
    const { error } = await supabase.from('leave_requests').update({
      status, reviewer_id: profile!.id, reviewer_capacity: capacityOf(profile!.role, isIntern),
      reviewer_note: note || null, reviewed_at: new Date().toISOString(),
    }).eq('id', l.id)
    if (error) return alert(error.message)
    setOpen(false)
    onDone()
  }

  return (
    <div className="card space-y-1">
      <div className="flex items-center justify-between">
        <div>
          <div className="font-medium">{l.profiles?.full_name} <span className="text-xs text-slate-400">{l.profiles?.user_code}</span></div>
          <div className="text-xs capitalize text-slate-500">{l.leave_type ?? 'Koreksi absen'} · {fmtDate(l.start_date)} – {fmtDate(l.end_date)}</div>
        </div>
        <div className="flex items-center gap-1">
          {l.is_escalated && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-700">Eskalasi</span>}
          <Badge value={l.status} />
        </div>
      </div>
      <div className="text-sm">{l.reason}</div>
      <StorageLink path={l.attachment_url} />
      {l.reviewer_note && <div className="rounded bg-slate-50 p-2 text-xs">Catatan: {l.reviewer_note} {l.reviewer_capacity && `(${l.reviewer_capacity})`}</div>}
      {l.status === 'menunggu' && <button className="btn-primary !py-1 text-xs" onClick={() => setOpen(true)}>Tinjau</button>}
      <Modal open={open} onClose={() => setOpen(false)} title="Keputusan">
        <div className="space-y-3">
          <div className="text-sm">{l.profiles?.full_name} — {l.reason}</div>
          <StorageLink path={l.attachment_url} />
          <textarea className="input" rows={3} placeholder="Catatan (opsional)" value={note} onChange={(e) => setNote(e.target.value)} />
          {isAdmin && !escalTab && !isIntern && <div className="text-xs text-amber-600">Anda memutuskan sebagai admin (eskalasi).</div>}
          <div className="flex gap-2">
            <button className="btn-success flex-1" onClick={() => decide('disetujui')}>Setujui</button>
            <button className="btn-danger flex-1" onClick={() => decide('ditolak')}>Tolak</button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

/** Admin: daftar pengajuan on call menunggu yang belum dieskalasi, bisa ditandai eskalasi. */
function EscalatableList({ all, byId, onDone }: { all: LeaveRequest[]; byId: Map<string, { role: string }>; onDone: () => void }) {
  const pending = all.filter((l) => l.status === 'menunggu' && !l.is_escalated && byId.get(l.user_id)?.role === 'pegawai_on_call')
  const old = pending.filter((l) => Date.now() - new Date(l.created_at).getTime() > 24 * 3600 * 1000)
  if (old.length === 0) return null
  return (
    <div className="mt-4">
      <div className="mb-2 text-sm font-semibold">Melewati batas waktu 24 jam (belum diputuskan supervisor)</div>
      <div className="space-y-2">
        {old.map((l) => (
          <div key={l.id} className="card flex items-center justify-between">
            <div className="text-sm">{l.profiles?.full_name} · {l.leave_type} · {fmtDate(l.start_date)}</div>
            <button className="btn-secondary !py-1 text-xs" onClick={async () => {
              const { error } = await supabase.from('leave_requests').update({ is_escalated: true }).eq('id', l.id)
              if (error) alert(error.message); else onDone()
            }}>Eskalasi</button>
          </div>
        ))}
      </div>
    </div>
  )
}

interface ApprTask { a: Attendance; part: 'in' | 'out'; status: 'pending' | 'approved' | 'rejected'; at: string }

function AttendanceApproval() {
  const tz = useTz()
  const qc = useQueryClient()
  const { profile } = useAuth()
  const [view, setView] = useState<'menunggu' | 'diputuskan'>('menunggu')
  const [rej, setRej] = useState<ApprTask | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const from = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10)
  const to = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  const { data, isLoading } = useAttendanceRange(from, to)

  const tasks: ApprTask[] = []
  for (const a of data ?? []) {
    if (a.user_id === profile!.id) continue
    if (a.clock_in_at) tasks.push({ a, part: 'in', status: a.clock_in_approval ?? (a.role_type === 'on_call' ? 'pending' : 'approved'), at: a.clock_in_at })
    if (a.clock_out_at) tasks.push({ a, part: 'out', status: a.clock_out_approval ?? (a.role_type === 'on_call' ? 'pending' : 'approved'), at: a.clock_out_at })
  }
  const pending = tasks.filter((t) => t.status === 'pending').sort((x, y) => x.at.localeCompare(y.at))
  const decided = tasks.filter((t) => t.status !== 'pending').sort((x, y) => y.at.localeCompare(x.at)).slice(0, 100)
  const list = view === 'menunggu' ? pending : decided

  async function decide(t: ApprTask, approve: boolean, note?: string) {
    setBusy(`${t.a.id}-${t.part}`)
    const { error } = await supabase.rpc('review_attendance', { p_id: t.a.id, p_part: t.part, p_approve: approve, p_note: note ?? null })
    setBusy(null)
    if (error) return alert(error.message)
    setRej(null); setWhy('')
    await qc.invalidateQueries()
  }

  return (
    <div>
      <div className="mb-3 flex gap-2">
        <button onClick={() => setView('menunggu')} className={view === 'menunggu' ? 'btn-primary !py-1' : 'btn-secondary !py-1'}>Menunggu ({pending.length})</button>
        <button onClick={() => setView('diputuskan')} className={view === 'diputuskan' ? 'btn-primary !py-1' : 'btn-secondary !py-1'}>Sudah diputuskan</button>
      </div>
      <p className="mb-3 text-xs text-slate-500">Absen masuk dan absen pulang dinilai terpisah. Menolak wajib disertai alasan; pegawai akan diminta mengirim ulang. 14 hari terakhir.</p>

      {isLoading && <div className="text-sm text-slate-400">Memuat…</div>}
      {!isLoading && list.length === 0 && <Empty text={view === 'menunggu' ? 'Tidak ada absen yang menunggu persetujuan' : 'Belum ada keputusan'} />}

      <div className="space-y-2">
        {list.map((t) => {
          const { a, part } = t
          const lat = part === 'in' ? a.clock_in_lat : a.clock_out_lat
          const lng = part === 'in' ? a.clock_in_lng : a.clock_out_lng
          const acc = part === 'in' ? a.clock_in_accuracy : a.clock_out_accuracy
          const photo = part === 'in' ? a.clock_in_photo_url : a.clock_out_photo_url
          const reviewNote = part === 'in' ? a.clock_in_review_note : a.clock_out_review_note
          const key = `${a.id}-${part}`
          return (
            <div key={key} className="card space-y-2">
              <div className="flex gap-3">
                <StorageImage bucket="selfies" path={photo ?? null} className="h-24 w-24 shrink-0 rounded-lg object-cover" />
                <div className="min-w-0 flex-1 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{a.profiles?.full_name}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{part === 'in' ? 'Masuk' : 'Pulang'}</span>
                    {t.status !== 'pending' && <Badge value={apprKey(t.status)} />}
                  </div>
                  <div className="text-xs text-slate-500">{fmtDate(a.attendance_date)} · pukul {fmtTime(t.at, tz)}</div>
                  <div className="text-xs text-slate-600">{locLabel(a.location_type)}{a.site_name ? ` – ${a.site_name}` : ''}{part === 'in' && a.status === 'terlambat' ? ' · terlambat' : ''}</div>
                  {lat != null && lng != null && (
                    <div className="text-xs text-slate-500">
                      ±{Math.round(acc ?? 0)} m · <a className="text-brand-600" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps?q=${lat},${lng}`}>lihat peta</a>
                    </div>
                  )}
                </div>
              </div>
              {part === 'in' && a.is_flagged && <div className="rounded-lg bg-red-50 p-2 text-xs text-red-700">Perlu diperiksa: {a.flag_note || 'ditandai'}</div>}
              {part === 'in' && a.is_outside_schedule && <div className="rounded-lg bg-amber-50 p-2 text-xs text-amber-700">Di luar jadwal</div>}
              {part === 'in' && a.user_note && <div className="text-xs text-slate-600">Catatan pegawai: {a.user_note}</div>}
              {t.status === 'pending' ? (
                <div className="flex gap-2">
                  <button className="btn-success flex-1 !py-2" disabled={busy === key} onClick={() => decide(t, true)}>Setujui</button>
                  <button className="btn-danger flex-1 !py-2" disabled={busy === key} onClick={() => { setRej(t); setWhy('') }}>Tolak</button>
                </div>
              ) : reviewNote ? <div className="text-xs text-slate-500">Catatan SPV: {reviewNote}</div> : null}
            </div>
          )
        })}
      </div>

      <Modal open={!!rej} onClose={() => setRej(null)} title={rej ? `Tolak absen ${rej.part === 'in' ? 'masuk' : 'pulang'}` : ''}>
        {rej && (
          <div className="space-y-3 text-sm">
            <div>{rej.a.profiles?.full_name} · {fmtDate(rej.a.attendance_date)} pukul {fmtTime(rej.at, tz)}</div>
            <div>
              <label className="label">Alasan penolakan *</label>
              <textarea className="input" rows={3} maxLength={500} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="mis. Lokasi tidak sesuai penugasan / foto tidak jelas" />
            </div>
            <div className="flex justify-end gap-2">
              <button className="btn-secondary" onClick={() => setRej(null)}>Batal</button>
              <button className="btn-danger" disabled={why.trim().length < 3 || busy != null} onClick={() => decide(rej, false, why.trim())}>Tolak absen</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}

function OutsideSchedule() {
  const tz = useTz()
  const qc = useQueryClient()
  const { data } = useAttendanceRange(new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10), new Date().toISOString().slice(0, 10))
  const rows = (data ?? []).filter((a) => a.is_outside_schedule)

  async function decide(a: Attendance, s: 'approved' | 'rejected') {
    const { error } = await supabase.from('attendances').update({ schedule_confirm_status: s }).eq('id', a.id)
    if (error) return alert(error.message)
    await qc.invalidateQueries({ queryKey: ['att-range'] })
  }

  if (rows.length === 0) return <Empty text="Tidak ada absen di luar jadwal" />
  return (
    <div className="space-y-2">
      {rows.map((a) => (
        <div key={a.id} className="card flex items-center justify-between">
          <div>
            <div className="font-medium">{a.profiles?.full_name}</div>
            <div className="text-xs text-slate-500">{fmtDate(a.attendance_date)} · masuk {fmtTime(a.clock_in_at, tz)}</div>
          </div>
          {a.schedule_confirm_status === 'pending' ? (
            <div className="flex gap-1">
              <button className="btn-success !py-1 text-xs" onClick={() => decide(a, 'approved')}>Setujui</button>
              <button className="btn-danger !py-1 text-xs" onClick={() => decide(a, 'rejected')}>Tolak</button>
            </div>
          ) : <span className="text-xs text-slate-500">{a.schedule_confirm_status}</span>}
        </div>
      ))}
    </div>
  )
}

function LogbookReview({ logs }: { logs: Logbook[] }) {
  const { profile } = useAuth()
  const subj = useSubjects()
  const qc = useQueryClient()
  const [status, setStatus] = useState<'menunggu' | 'disetujui' | 'dikembalikan'>('menunggu')
  const [sel, setSel] = useState<Logbook | null>(null)
  const [note, setNote] = useState('')

  const mineIds = new Set((subj.data ?? []).filter((p) => p.role === 'peserta_magang' && (profile!.role === 'pembimbing' || p.supervisor_id === profile!.id)).map((p) => p.id))
  const list = logs.filter((l) => mineIds.has(l.intern_id) && l.status === status)

  const attQ = useAttendanceRange(sel?.log_date ?? '1970-01-01', sel?.log_date ?? '1970-01-01')
  const attOnDate = (attQ.data ?? []).find((a) => a.user_id === sel?.intern_id)

  async function decide(s: 'disetujui' | 'dikembalikan') {
    if (s === 'dikembalikan' && !note.trim()) return alert('Catatan wajib diisi saat mengembalikan logbook')
    const { error } = await supabase.from('intern_logbooks').update({ status: s, reviewer_note: note || null, updated_at: new Date().toISOString() }).eq('id', sel!.id)
    if (error) return alert(error.message)
    setSel(null); setNote('')
    await qc.invalidateQueries({ queryKey: ['logbooks-all'] })
  }

  return (
    <div>
      <div className="mb-3 flex gap-2">
        {(['menunggu', 'disetujui', 'dikembalikan'] as const).map((s) => (
          <button key={s} onClick={() => setStatus(s)} className={status === s ? 'btn-primary !py-1' : 'btn-secondary !py-1'}>{s[0].toUpperCase() + s.slice(1)}</button>
        ))}
      </div>
      {list.length === 0 && <Empty />}
      <div className="space-y-2">
        {list.map((l) => (
          <button key={l.id} className="card block w-full text-left hover:bg-slate-50" onClick={() => { setSel(l); setNote(l.reviewer_note ?? '') }}>
            <div className="flex justify-between"><span className="font-medium">{l.profiles?.full_name}</span><span className="text-xs text-slate-500">{fmtDate(l.log_date)}</span></div>
            <div className="line-clamp-2 text-sm text-slate-600">{l.activity}</div>
          </button>
        ))}
      </div>
      <Modal open={!!sel} onClose={() => setSel(null)} title="Periksa Logbook">
        {sel && (
          <div className="space-y-3 text-sm">
            <div className="font-medium">{sel.profiles?.full_name} · {fmtDate(sel.log_date)} · {sel.location_type}{sel.site_name ? ` (${sel.site_name})` : ''}</div>
            <div className="rounded-lg bg-slate-50 p-2 text-xs">
              Status absen tanggal ini: {attOnDate ? <Badge value={attOnDate.status} /> : <span className="text-red-600">Tidak ada data absen</span>}
              {attOnDate && <span> · lokasi {locLabel(attOnDate.location_type)}</span>}
            </div>
            <div><div className="text-xs text-slate-500">Kegiatan</div>{sel.activity}</div>
            <div><div className="text-xs text-slate-500">Hasil kerja</div>{sel.work_output || '-'}</div>
            <textarea className="input" rows={2} placeholder="Catatan" value={note} onChange={(e) => setNote(e.target.value)} />
            {sel.status === 'menunggu' && (
              <div className="flex gap-2">
                <button className="btn-success flex-1" onClick={() => decide('disetujui')}>Setujui</button>
                <button className="btn-danger flex-1" onClick={() => decide('dikembalikan')}>Kembalikan</button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
