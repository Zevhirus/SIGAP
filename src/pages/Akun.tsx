import { useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Download, Plus, Upload } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAllProfiles, useRegions } from '../lib/data'
import { Badge, Modal, PageTitle } from '../components/ui'
import { ROLE_LABEL, type Profile, type Role } from '../lib/types'
import { exportExcel, readExcelFile } from '../lib/export'
import { regionName } from '../lib/recap'

const ROLES = Object.keys(ROLE_LABEL) as Role[]
const TEMPLATE_COLS = ['user_code', 'full_name', 'role', 'password', 'region', 'supervisor_code', 'division', 'institution', 'internship_start', 'internship_end', 'phone']

interface FormState {
  code: string; name: string; role: Role; password: string; regionId: string; supCode: string
  division: string; institution: string; start: string; end: string; phone: string
}
const EMPTY: FormState = { code: '', name: '', role: 'pegawai_on_call', password: '', regionId: '', supCode: '', division: '', institution: '', start: '', end: '', phone: '' }

const MIN_PW = 5

export default function Akun() {
  const qc = useQueryClient()
  const profiles = useAllProfiles()
  const regions = useRegions()
  const [q, setQ] = useState('')
  const [roleF, setRoleF] = useState('')
  const [add, setAdd] = useState(false)
  const [form, setForm] = useState<FormState>(EMPTY)
  const [edit, setEdit] = useState<Profile | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [importMsg, setImportMsg] = useState<string | null>(null)

  const all = profiles.data ?? []
  const list = all.filter((p) =>
    (!roleF || p.role === roleF) &&
    (!q || p.full_name.toLowerCase().includes(q.toLowerCase()) || p.user_code.toLowerCase().includes(q.toLowerCase())))

  const refresh = () => qc.invalidateQueries()

  async function createUser(f: FormState) {
    const { error } = await supabase.rpc('admin_create_user', {
      p_code: f.code.trim(), p_name: f.name.trim(), p_role: f.role, p_password: f.password,
      p_region_id: f.regionId ? Number(f.regionId) : null, p_sup_code: f.supCode.trim() || null,
      p_division: f.division || null, p_institution: f.institution || null,
      p_start: f.start || null, p_end: f.end || null, p_phone: f.phone || null,
    })
    return error
  }

  async function submitAdd(e: FormEvent) {
    e.preventDefault()
    if (form.password.length < MIN_PW) {
      setErr(`Kata sandi minimal ${MIN_PW} karakter`)
      return
    }
    setBusy(true); setErr(null)
    const error = await createUser(form)
    setBusy(false)
    if (error) return setErr(error.message)
    setAdd(false); setForm(EMPTY)
    await refresh()
  }

  async function saveEdit(e: FormEvent) {
    e.preventDefault()
    if (!edit) return
    setBusy(true); setErr(null)
    const { error } = await supabase.from('profiles').update({
      full_name: edit.full_name, role: edit.role, region_id: edit.region_id, supervisor_id: edit.supervisor_id || null,
      division: edit.division, institution: edit.institution, phone: edit.phone,
      internship_start: edit.internship_start || null, internship_end: edit.internship_end || null,
    }).eq('id', edit.id)
    setBusy(false)
    if (error) return setErr(error.message)
    setEdit(null)
    await refresh()
  }

  async function toggleActive(p: Profile) {
    const { error } = await supabase.from('profiles').update({ is_active: !p.is_active }).eq('id', p.id)
    if (error) return alert(error.message)
    await refresh()
  }

  async function resetPw(p: Profile) {
    const pw = prompt(`Kata sandi baru untuk ${p.full_name} (min. ${MIN_PW} karakter):`)
    if (!pw) return
    if (pw.length < MIN_PW) return alert(`Kata sandi minimal ${MIN_PW} karakter`)
    const { error } = await supabase.rpc('admin_reset_password', { p_user: p.id, p_password: pw })
    alert(error ? error.message : 'Kata sandi berhasil direset')
  }

  async function onImport(file: File | undefined) {
    if (!file) return
    setImportMsg('Memproses…')
    let rows: Record<string, unknown>[]
    try {
      rows = await readExcelFile(file)
    } catch (e) {
      return setImportMsg((e as Error).message)
    }
    let ok = 0
    const fails: string[] = []
    for (const r of rows) {
      const s = (k: string) => (r[k] == null ? '' : String(r[k]).trim())
      const region = (regions.data ?? []).find((x) => x.name.toLowerCase() === s('region').toLowerCase())
      const role = s('role') as Role
      if (!s('user_code') || !s('full_name') || !ROLES.includes(role)) {
        fails.push(`${s('user_code') || '(kosong)'}: data wajib/peran tidak valid`)
        continue
      }
      if (s('password').length < MIN_PW) {
        fails.push(`${s('user_code')}: kata sandi wajib diisi (min. ${MIN_PW} karakter)`)
        continue
      }
      const error = await createUser({
        code: s('user_code'), name: s('full_name'), role, password: s('password'),
        regionId: region ? String(region.id) : '', supCode: s('supervisor_code'), division: s('division'),
        institution: s('institution'), start: s('internship_start'), end: s('internship_end'), phone: s('phone'),
      })
      if (error) fails.push(`${s('user_code')}: ${error.message}`)
      else ok++
    }
    setImportMsg(`Berhasil ${ok} akun, gagal ${fails.length}.${fails.length ? ' ' + fails.slice(0, 5).join('; ') : ''}`)
    await refresh()
  }

  const supervisors = all.filter((p) => ['supervisor', 'pembimbing', 'admin_hr'].includes(p.role))

  return (
    <div>
      <PageTitle title="Manajemen Akun" right={
        <div className="flex flex-wrap gap-2">
          <button className="btn-secondary" onClick={() => exportExcel('template-impor-akun', [Object.fromEntries(TEMPLATE_COLS.map((c) => [c, '']))])}><Download size={16} /> Template</button>
          <label className="btn-secondary cursor-pointer"><Upload size={16} /> Impor Excel
            <input type="file" accept=".xlsx" className="hidden" onChange={(e) => { void onImport(e.target.files?.[0]); e.target.value = '' }} />
          </label>
          <button className="btn-primary" onClick={() => { setForm(EMPTY); setErr(null); setAdd(true) }}><Plus size={16} /> Tambah Akun</button>
        </div>} />
      {importMsg && <div className="mb-3 rounded-lg bg-sky-50 p-2 text-sm text-sky-800">{importMsg}</div>}

      <div className="card mb-3 grid grid-cols-2 gap-2 md:grid-cols-4">
        <input className="input" placeholder="Cari nama / ID" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" value={roleF} onChange={(e) => setRoleF(e.target.value)}>
          <option value="">Semua peran</option>
          {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </select>
      </div>

      <div className="card overflow-x-auto !p-0">
        <table className="w-full">
          <thead className="border-b bg-slate-50"><tr><th className="th">Nama</th><th className="th">ID</th><th className="th">Peran</th><th className="th">Wilayah</th><th className="th">Atasan</th><th className="th">Status</th><th className="th"></th></tr></thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id} className="border-b last:border-0">
                <td className="td font-medium">{p.full_name}</td>
                <td className="td">{p.user_code}</td>
                <td className="td text-xs">{ROLE_LABEL[p.role]}</td>
                <td className="td">{regionName(regions.data, p.region_id)}</td>
                <td className="td text-xs">{all.find((x) => x.id === p.supervisor_id)?.full_name ?? '-'}</td>
                <td className="td"><Badge value={p.is_active ? 'disetujui' : 'dibatalkan'} /></td>
                <td className="td whitespace-nowrap">
                  <button className="mr-2 text-xs text-brand-600" onClick={() => { setErr(null); setEdit(p) }}>Ubah</button>
                  <button className="mr-2 text-xs text-brand-600" onClick={() => resetPw(p)}>Reset sandi</button>
                  <button className="text-xs text-red-600" onClick={() => toggleActive(p)}>{p.is_active ? 'Nonaktifkan' : 'Aktifkan'}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={add} onClose={() => setAdd(false)} title="Tambah Akun">
        <form onSubmit={submitAdd} className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <div><label className="label">NIP / ID / NIK *</label><input className="input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required /></div>
            <div><label className="label">Nama lengkap *</label><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
            <div><label className="label">Peran *</label>
              <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></div>
            <div><label className="label">Kata sandi awal (minimal 5 karakter) *</label><input type="password" autoComplete="new-password" className="input" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required minLength={MIN_PW} /></div>
            <div><label className="label">Wilayah</label>
              <select className="input" value={form.regionId} onChange={(e) => setForm({ ...form, regionId: e.target.value })}><option value="">-</option>{(regions.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
            <div><label className="label">Atasan / pembimbing</label>
              <select className="input" value={form.supCode} onChange={(e) => setForm({ ...form, supCode: e.target.value })}><option value="">-</option>{supervisors.map((s) => <option key={s.id} value={s.user_code}>{s.full_name} ({s.user_code})</option>)}</select></div>
            <div><label className="label">Divisi</label><input className="input" value={form.division} onChange={(e) => setForm({ ...form, division: e.target.value })} /></div>
            <div><label className="label">Telepon</label><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            {form.role === 'peserta_magang' && (
              <>
                <div className="col-span-2"><label className="label">Asal instansi/kampus</label><input className="input" value={form.institution} onChange={(e) => setForm({ ...form, institution: e.target.value })} /></div>
                <div><label className="label">Mulai magang</label><input type="date" className="input" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} /></div>
                <div><label className="label">Selesai magang</label><input type="date" className="input" value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} /></div>
              </>
            )}
          </div>
          {err && <div className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</div>}
          <button className="btn-primary w-full" disabled={busy}>Simpan</button>
        </form>
      </Modal>

      <Modal open={!!edit} onClose={() => setEdit(null)} title="Ubah Akun">
        {edit && (
          <form onSubmit={saveEdit} className="space-y-2">
            <div><label className="label">Nama</label><input className="input" value={edit.full_name} onChange={(e) => setEdit({ ...edit, full_name: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="label">Wilayah</label>
                <select className="input" value={edit.region_id ?? ''} onChange={(e) => setEdit({ ...edit, region_id: e.target.value ? Number(e.target.value) : null })}><option value="">-</option>{(regions.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
              <div><label className="label">Atasan / pembimbing</label>
                <select className="input" value={edit.supervisor_id ?? ''} onChange={(e) => setEdit({ ...edit, supervisor_id: e.target.value || null })}><option value="">-</option>{supervisors.filter((s) => s.id !== edit.id).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select></div>
              <div><label className="label">Divisi</label><input className="input" value={edit.division ?? ''} onChange={(e) => setEdit({ ...edit, division: e.target.value })} /></div>
              <div><label className="label">Telepon</label><input className="input" value={edit.phone ?? ''} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></div>
              {edit.role === 'peserta_magang' && (
                <>
                  <div><label className="label">Mulai magang</label><input type="date" className="input" value={edit.internship_start ?? ''} onChange={(e) => setEdit({ ...edit, internship_start: e.target.value })} /></div>
                  <div><label className="label">Selesai magang</label><input type="date" className="input" value={edit.internship_end ?? ''} onChange={(e) => setEdit({ ...edit, internship_end: e.target.value })} /></div>
                </>
              )}
            </div>
            <p className="text-xs text-slate-500">Perubahan wilayah/atasan otomatis tercatat di audit log.</p>
            {err && <div className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</div>}
            <button className="btn-primary w-full" disabled={busy}>Simpan</button>
          </form>
        )}
      </Modal>
    </div>
  )
}
