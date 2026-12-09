import { LogOut } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useSupervisor } from '../lib/hooks'
import { fmtDate } from '../lib/utils'
import { ROLE_LABEL } from '../lib/types'

function Row({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="flex justify-between border-b border-slate-100 py-2 text-sm last:border-0">
      <span className="text-slate-500">{label}</span>
      <span className="text-right font-medium">{value || '-'}</span>
    </div>
  )
}

export default function Profil() {
  const { profile, region, signOut } = useAuth()
  const sup = useSupervisor()
  const p = profile!
  const isIntern = p.role === 'peserta_magang'

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="text-xl font-semibold">Profil</h1>
      <div className="card">
        <Row label="Nama" value={p.full_name} />
        <Row label="Peran" value={ROLE_LABEL[p.role]} />
        <Row label={p.role === 'pegawai_on_call' ? 'NIP' : 'ID'} value={p.user_code} />
        <Row label="Wilayah" value={region?.name} />
        {p.division && <Row label="Divisi" value={p.division} />}
        {(p.role === 'pegawai_on_call' || isIntern) && (
          <Row label={isIntern ? 'Pembimbing' : 'Supervisor'} value={sup.data?.full_name} />
        )}
        {isIntern && (
          <>
            <Row label="Asal instansi/kampus" value={p.institution} />
            <Row label="Mulai magang" value={p.internship_start ? fmtDate(p.internship_start) : null} />
            <Row label="Selesai magang" value={p.internship_end ? fmtDate(p.internship_end) : null} />
          </>
        )}
      </div>

      <button className="btn-danger w-full" onClick={() => void signOut()}><LogOut size={16} /> Logout</button>
    </div>
  )
}
