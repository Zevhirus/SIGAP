import type { Attendance, Logbook, Profile, Region } from './types'

export function personRecap(p: Profile, atts: Attendance[]) {
  const mine = atts.filter((a) => a.user_id === p.id)
  const hadir = mine.filter((a) => a.clock_in_at && ['tepat_waktu', 'terlambat'].includes(a.status)).length
  return {
    hadir,
    terlambat: mine.filter((a) => a.status === 'terlambat').length,
    izin: mine.filter((a) => ['izin', 'sakit', 'cuti'].includes(a.status)).length,
    alfa: mine.filter((a) => a.status === 'alfa').length,
    kantor: mine.filter((a) => a.clock_in_at && a.clock_in_approval !== 'rejected' && a.location_type === 'kantor').length,
    site: mine.filter((a) => a.clock_in_at && a.clock_in_approval !== 'rejected' && a.location_type === 'site').length,
    wilayah: mine.filter((a) => a.clock_in_at && a.clock_in_approval !== 'rejected' && a.location_type === 'wilayah').length,
  }
}

export function logbookPct(p: Profile, logs: Logbook[]): number {
  const mine = logs.filter((l) => l.intern_id === p.id)
  if (mine.length === 0) return 0
  return Math.round((mine.filter((l) => l.status === 'disetujui').length / mine.length) * 100)
}

export function regionName(regions: Region[] | undefined, id: number | null) {
  return regions?.find((r) => r.id === id)?.name ?? '-'
}
