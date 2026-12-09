import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { useAttendanceRange, useLogbooks, useSubjects } from '../lib/data'
import { useTz } from '../lib/hooks'
import { Empty, PageTitle } from '../components/ui'
import { currentYm, fmtDate, monthRange } from '../lib/utils'
import { logbookPct, personRecap } from '../lib/recap'

interface Evaluation {
  intern_id: string
  discipline_note: string | null
  initiative_note: string | null
  logbook_quality_note: string | null
}

export default function Anggota() {
  const { profile } = useAuth()
  const tz = useTz()
  const isSpv = profile!.role === 'supervisor'
  const [ym, setYm] = useState(currentYm(tz))
  const { from, to } = monthRange(ym)
  const subj = useSubjects()
  const att = useAttendanceRange(from, to)
  const logs = useLogbooks()
  const evals = useQuery({
    queryKey: ['evals'],
    enabled: !isSpv,
    queryFn: async () => {
      const { data } = await supabase.from('intern_evaluations').select('*')
      return (data as Evaluation[]) ?? []
    },
  })

  const people = (subj.data ?? []).filter((p) => (isSpv ? p.role === 'pegawai_on_call' : p.role === 'peserta_magang'))

  return (
    <div>
      <PageTitle
        title={isSpv ? 'Anggota Tim' : 'Peserta Magang'}
        subtitle={isSpv ? 'Daftar pegawai on call di wilayah Anda (hanya baca)' : 'Ringkasan peserta (hanya baca)'}
        right={<input type="month" className="input !w-auto" value={ym} onChange={(e) => setYm(e.target.value)} />}
      />
      {people.length === 0 && <Empty />}
      <div className="card overflow-x-auto !p-0">
        {isSpv ? (
          <table className="w-full">
            <thead className="border-b bg-slate-50">
              <tr><th className="th">Nama</th><th className="th">NIP</th><th className="th">Kontak</th><th className="th">Hadir</th><th className="th">Terlambat</th><th className="th">Izin</th><th className="th">Tidak masuk dengan izin</th></tr>
            </thead>
            <tbody>
              {people.map((p) => {
                const r = personRecap(p, att.data ?? [])
                return (
                  <tr key={p.id} className="border-b last:border-0">
                    <td className="td font-medium">{p.full_name}</td><td className="td">{p.user_code}</td><td className="td">{p.phone ?? '-'}</td>
                    <td className="td">{r.hadir}</td><td className="td">{r.terlambat}</td><td className="td">{r.izin}</td><td className="td">{r.alfa}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : (
          <table className="w-full">
            <thead className="border-b bg-slate-50">
              <tr><th className="th">Nama</th><th className="th">ID</th><th className="th">Instansi</th><th className="th">Periode</th><th className="th">Kantor</th><th className="th">Site</th><th className="th">Izin</th><th className="th">Tidak masuk dengan izin</th><th className="th">Logbook ✓</th>{profile!.role === 'admin_hr' && <th className="th">Penilaian</th>}</tr>
            </thead>
            <tbody>
              {people.map((p) => {
                const r = personRecap(p, att.data ?? [])
                const ev = evals.data?.find((e) => e.intern_id === p.id)
                return (
                  <tr key={p.id} className="border-b align-top last:border-0">
                    <td className="td font-medium">{p.full_name}</td><td className="td">{p.user_code}</td><td className="td">{p.institution ?? '-'}</td>
                    <td className="td whitespace-nowrap text-xs">{fmtDate(p.internship_start)} – {fmtDate(p.internship_end)}</td>
                    <td className="td">{r.kantor}</td><td className="td">{r.site}</td><td className="td">{r.izin}</td><td className="td">{r.alfa}</td>
                    <td className="td">{logbookPct(p, logs.data ?? [])}%</td>
                    {profile!.role === 'admin_hr' && (
                      <td className="td min-w-48 text-xs text-slate-600">
                        {ev ? <>D: {ev.discipline_note || '-'}<br />I: {ev.initiative_note || '-'}<br />L: {ev.logbook_quality_note || '-'}</> : '-'}
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
