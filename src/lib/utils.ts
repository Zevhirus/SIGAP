export function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(a))
}

/** Tanggal (YYYY-MM-DD) pada zona waktu tertentu. */
export function dateInTz(d: Date, tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

export function fmtTime(iso: string | null | undefined, tz = 'Asia/Makassar'): string {
  if (!iso) return '-'
  return new Intl.DateTimeFormat('id-ID', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso))
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '-'
  const d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso)
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function tzLabel(tz: string): string {
  return tz === 'Asia/Jayapura' ? 'WIT' : tz === 'Asia/Jakarta' ? 'WIB' : 'WITA'
}

export function monthRange(ym: string): { from: string; to: string } {
  const [y, m] = ym.split('-').map(Number)
  const last = new Date(y, m, 0).getDate()
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, '0')}` }
}

export function currentYm(tz = 'Asia/Makassar'): string {
  return dateInTz(new Date(), tz).slice(0, 7)
}

export function daysBetween(a: string, b: string): number {
  return Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000)
}

export const STATUS_LABEL: Record<string, string> = {
  tepat_waktu: 'Tepat Waktu', terlambat: 'Terlambat', izin: 'Izin', sakit: 'Sakit', cuti: 'Cuti', alfa: 'Tidak masuk dengan izin',
  menunggu: 'Menunggu', disetujui: 'Disetujui', ditolak: 'Ditolak', dibatalkan: 'Dibatalkan', dikembalikan: 'Dikembalikan',
}

export const STATUS_COLOR: Record<string, string> = {
  tepat_waktu: 'bg-emerald-100 text-emerald-700',
  disetujui: 'bg-emerald-100 text-emerald-700',
  terlambat: 'bg-amber-100 text-amber-700',
  menunggu: 'bg-amber-100 text-amber-700',
  izin: 'bg-sky-100 text-sky-700',
  sakit: 'bg-sky-100 text-sky-700',
  cuti: 'bg-sky-100 text-sky-700',
  alfa: 'bg-red-100 text-red-700',
  ditolak: 'bg-red-100 text-red-700',
  dikembalikan: 'bg-orange-100 text-orange-700',
  dibatalkan: 'bg-slate-100 text-slate-600',
}

/** Label tampilan untuk jenis lokasi absen (nilai di database: kantor | site | wilayah). */
export const LOC_LABEL: Record<string, string> = { kantor: 'WFO', site: 'On Site', wilayah: 'Dinas Luar' }
export function locLabel(t: string | null | undefined): string {
  return t ? (LOC_LABEL[t] ?? t) : '-'
}

/** Status persetujuan absen (pending/approved/rejected) -> kunci untuk komponen Badge. */
export function apprKey(v: string | null | undefined): string {
  return v === 'approved' ? 'disetujui' : v === 'rejected' ? 'ditolak' : 'menunggu'
}
