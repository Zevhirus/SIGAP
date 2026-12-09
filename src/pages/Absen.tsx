import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, Camera, HardHat, MapPin, RefreshCw, Route, Send, Info } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { getPosition, useToday, useTodayAttendance, useTz } from '../lib/hooks'
import { haversine, tzLabel, apprKey } from '../lib/utils'
import { Badge } from '../components/ui'

type Loc = 'kantor' | 'site' | 'wilayah'
interface SiteRow { id: number; name: string; region_id: number | null; lat: number | null; lng: number | null; radius_meters: number }

const MODES: { key: Loc; label: string; hint: string; icon: typeof Building2 }[] = [
  { key: 'kantor', label: 'WFO', hint: 'Di kantor', icon: Building2 },
  { key: 'site', label: 'On Site', hint: 'Lokasi proyek', icon: HardHat },
  { key: 'wilayah', label: 'Dinas Luar', hint: 'Keliling / jalan', icon: Route },
]
const LS_KEY = 'sihadir:lastLoc'

/** Ubah pesan teknis browser menjadi petunjuk yang bisa langsung dilakukan pengguna. */
function geoHelp(msg: string): string {
  if (!window.isSecureContext) return 'GPS dan kamera hanya bisa dipakai lewat HTTPS (atau localhost). Buka aplikasi dari alamat https.'
  if (/denied|permission/i.test(msg)) {
    return 'Izin lokasi ditolak. Klik ikon gembok di address bar, ubah Lokasi menjadi Izinkan, lalu tekan Perbarui. Jika dibuka dari dalam aplikasi lain (mis. VS Code), buka di Chrome.'
  }
  if (/timeout|expired/i.test(msg)) return 'Lokasi tidak ditemukan tepat waktu. Pindah ke tempat terbuka, nyalakan GPS, lalu tekan Perbarui.'
  return msg
}

export default function Absen() {
  const { profile, region } = useAuth()
  const tz = useTz()
  const today = useToday()
  const nav = useNavigate()
  const qc = useQueryClient()
  const att = useTodayAttendance()

  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [camErr, setCamErr] = useState<string | null>(null)
  const [photo, setPhoto] = useState<Blob | null>(null)
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)

  const [pos, setPos] = useState<GeolocationPosition | null>(null)
  const [gpsErr, setGpsErr] = useState<string | null>(null)
  const [gpsBusy, setGpsBusy] = useState(false)

  const [offsetMs, setOffsetMs] = useState(0)
  const [now, setNow] = useState(Date.now())

  const [loc, setLoc] = useState<Loc>(() => {
    try {
      const v = localStorage.getItem(LS_KEY)
      return v === 'kantor' || v === 'site' || v === 'wilayah' ? v : 'kantor'
    } catch { return 'kantor' }
  })
  const [siteId, setSiteId] = useState<string>('') // '' | id | 'other'
  const [siteName, setSiteName] = useState('')
  const [note, setNote] = useState('')
  const [confirmOutside, setConfirmOutside] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  // Alur persetujuan SPV: bila absen masuk/pulang ditolak, pegawai mengirim ulang.
  const a0 = att.data
  const inRejected = a0?.clock_in_approval === 'rejected'
  const outRejected = a0?.clock_out_approval === 'rejected'
  const mode: 'in' | 'out' = a0?.clock_in_at && !inRejected ? 'out' : 'in'
  const done = !!a0?.clock_out_at && !outRejected && !inRejected

  const sitesQ = useQuery({
    queryKey: ['absen-sites', profile!.region_id],
    queryFn: async () => {
      const { data, error } = await supabase.from('sites').select('id,name,region_id,lat,lng,radius_meters').eq('is_active', true).order('name')
      if (error) throw error
      return (data as SiteRow[]).filter((s) => s.region_id == null || s.region_id === profile!.region_id)
    },
  })

  // daftar site terurut dari yang terdekat (bila GPS sudah ada)
  const sites = useMemo(() => {
    const list = (sitesQ.data ?? []).map((s) => ({
      ...s,
      dist: pos && s.lat != null && s.lng != null ? haversine(pos.coords.latitude, pos.coords.longitude, s.lat, s.lng) : null,
    }))
    return list.sort((a, b) => (a.dist ?? Infinity) - (b.dist ?? Infinity) || a.name.localeCompare(b.name))
  }, [sitesQ.data, pos])

  const selectedSite = siteId && siteId !== 'other' ? sites.find((s) => String(s.id) === siteId) ?? null : null

  // jam server
  useEffect(() => {
    const t0 = Date.now()
    supabase.rpc('server_now').then(({ data }) => {
      if (data) setOffsetMs(new Date(data as string).getTime() - (t0 + Date.now()) / 2)
    })
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  async function startCamera() {
    setCamErr(null)
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported')
      streamRef.current?.getTracks().forEach((t) => t.stop())
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false })
      streamRef.current = s
      if (videoRef.current) videoRef.current.srcObject = s
    } catch (e) {
      const name = (e as Error).name
      setCamErr(
        !window.isSecureContext ? 'Kamera hanya bisa dipakai lewat HTTPS (atau localhost).'
        : name === 'NotFoundError' ? 'Kamera tidak ditemukan di perangkat ini.'
        : 'Kamera tidak dapat diakses. Klik ikon gembok di address bar, izinkan Kamera, lalu muat ulang halaman. Jika dibuka dari dalam aplikasi lain (mis. VS Code), buka di Chrome.',
      )
    }
  }

  async function refreshGps() {
    setGpsBusy(true)
    setGpsErr(null)
    try {
      setPos(await getPosition())
    } catch (e) {
      setGpsErr(geoHelp((e as Error).message))
    }
    setGpsBusy(false)
  }

  useEffect(() => {
    void startCamera()
    void refreshGps()
    return () => streamRef.current?.getTracks().forEach((t) => t.stop())
  }, [])

  function chooseLoc(l: Loc) {
    setLoc(l)
    setConfirmOutside(false)
    setErr(null)
    try { localStorage.setItem(LS_KEY, l) } catch { /* abaikan */ }
  }

  // On Site: pilih otomatis site terdekat bila sedang berada di dalam radiusnya
  useEffect(() => {
    if (loc !== 'site' || siteId || !sites.length) return
    const near = sites[0]
    if (near.dist != null && near.dist <= near.radius_meters) setSiteId(String(near.id))
  }, [loc, siteId, sites])

  const serverNow = new Date(now + offsetMs)
  const serverTimeStr = new Intl.DateTimeFormat('id-ID', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(serverNow)

  // titik acuan jarak: kantor (WFO) atau site terdaftar (On Site)
  let refPoint: { lat: number; lng: number; radius: number; name: string } | null = null
  if (loc === 'kantor' && region?.office_lat != null && region?.office_lng != null) {
    refPoint = { lat: region.office_lat, lng: region.office_lng, radius: region.radius_meters ?? 200, name: 'kantor' }
  } else if (loc === 'site' && selectedSite?.lat != null && selectedSite?.lng != null) {
    refPoint = { lat: selectedSite.lat, lng: selectedSite.lng, radius: selectedSite.radius_meters, name: selectedSite.name }
  }
  const distance = mode === 'in' && pos && refPoint ? haversine(pos.coords.latitude, pos.coords.longitude, refPoint.lat, refPoint.lng) : null
  const slack = pos ? Math.min(Math.max(pos.coords.accuracy, 0), 100) : 0 // sama dengan aturan server
  const outside = distance != null && refPoint != null && distance - slack > refPoint.radius

  function capture() {
    const v = videoRef.current
    if (!v || !v.videoWidth) return
    const c = document.createElement('canvas')
    c.width = v.videoWidth
    c.height = v.videoHeight
    const ctx = c.getContext('2d')!
    // mirror selfie agar sesuai pratinjau
    ctx.translate(c.width, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(v, 0, 0)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    const stamp = `${new Intl.DateTimeFormat('id-ID', { timeZone: tz, dateStyle: 'medium', timeStyle: 'medium' }).format(serverNow)} ${tzLabel(tz)}`
    const coord = pos ? `${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)} (±${Math.round(pos.coords.accuracy)} m)` : 'GPS tidak tersedia'
    const h = Math.max(48, c.height * 0.1)
    ctx.fillStyle = 'rgba(0,0,0,0.55)'
    ctx.fillRect(0, c.height - h, c.width, h)
    ctx.fillStyle = '#fff'
    ctx.font = `${Math.round(h * 0.3)}px sans-serif`
    ctx.fillText(stamp, 12, c.height - h * 0.55)
    ctx.fillText(coord, 12, c.height - h * 0.15)
    c.toBlob((b) => {
      if (b) {
        setPhoto(b)
        setPhotoUrl(URL.createObjectURL(b))
      }
    }, 'image/jpeg', 0.85)
  }

  async function submit() {
    setErr(null)
    if (!photo) return setErr('Ambil foto selfie terlebih dahulu')
    if (!pos) return setErr('Lokasi GPS belum tersedia. Izinkan akses lokasi lalu tekan Perbarui.')
    if (mode === 'in') {
      if (loc === 'site') {
        if (!siteId) return setErr('Pilih site / proyek, atau pilih "Lokasi lain"')
        if (siteId === 'other') {
          if (siteName.trim().length < 3) return setErr('Nama lokasi wajib diisi (min. 3 karakter)')
          if (note.trim().length < 5) return setErr('Catatan wajib diisi untuk lokasi yang belum terdaftar')
        }
      }
      if (loc === 'wilayah' && note.trim().length < 5) return setErr('Isi tujuan / aktivitas dinas luar pada catatan')
      if (outside && !confirmOutside) return setErr('Anda di luar radius. Centang konfirmasi, atau pilih mode/lokasi yang sesuai.')
    }

    setBusy(true)
    try {
      const path = `${profile!.id}/${today}-${mode}-${Date.now()}.jpg`
      const up = await supabase.storage.from('selfies').upload(path, photo, { contentType: 'image/jpeg' })
      if (up.error) throw up.error

      if (mode === 'in') {
        const { error } = await supabase.rpc('do_clock_in', {
          p_location_type: loc,
          p_site_name: loc === 'site' && siteId === 'other' ? siteName.trim() : null,
          p_site_id: loc === 'site' && selectedSite ? selectedSite.id : null,
          p_lat: pos.coords.latitude, p_lng: pos.coords.longitude, p_accuracy: pos.coords.accuracy,
          p_photo_url: path, p_note: note.trim() || null,
        })
        if (error) throw error
      } else {
        const { error } = await supabase.rpc('do_clock_out', {
          p_lat: pos.coords.latitude, p_lng: pos.coords.longitude, p_accuracy: pos.coords.accuracy, p_photo_url: path,
        })
        if (error) throw error
      }
      await qc.invalidateQueries()
      nav('/')
    } catch (e) {
      setErr((e as Error).message)
    }
    setBusy(false)
  }

  if (att.isLoading) return <div className="text-sm text-slate-400">Memuat…</div>
  if (done) return (
    <div className="card space-y-3 text-center text-sm">
      <div>Anda sudah absen masuk dan pulang hari ini. Terima kasih!</div>
      <div className="flex justify-center gap-4 text-xs text-slate-600">
        <span>Masuk <Badge value={apprKey(a0?.clock_in_approval)} /></span>
        <span>Pulang <Badge value={apprKey(a0?.clock_out_approval)} /></span>
      </div>
      <div className="text-xs text-slate-500">Absen masuk dan pulang perlu disetujui SPV.</div>
    </div>
  )

  const noteRequired = mode === 'in' && (loc === 'wilayah' || (loc === 'site' && siteId === 'other'))

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{mode === 'in' ? 'Absen Masuk' : 'Absen Pulang'}</h1>

      {mode === 'in' && inRejected && (
        <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
          <div className="font-semibold">Absen masuk Anda ditolak SPV</div>
          <div className="mt-0.5">Alasan: {a0?.clock_in_review_note || '-'}. Silakan kirim ulang absen masuk.</div>
        </div>
      )}
      {mode === 'out' && outRejected && (
        <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
          <div className="font-semibold">Absen pulang Anda ditolak SPV</div>
          <div className="mt-0.5">Alasan: {a0?.clock_out_review_note || '-'}. Silakan kirim ulang absen pulang.</div>
        </div>
      )}
      {mode === 'out' && !outRejected && a0?.clock_in_approval === 'pending' && (
        <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Absen masuk Anda masih menunggu persetujuan SPV. Anda tetap bisa absen pulang.</div>
      )}

      <div className="card flex items-center justify-between text-sm">
        <span className="text-slate-500">Jam server</span>
        <span className="font-mono font-semibold">{serverTimeStr} {tzLabel(tz)}</span>
      </div>

      {mode === 'in' && (
        <div className="card space-y-3">
          <div className="text-sm font-medium">Anda bekerja dari mana hari ini?</div>
          <div className="grid grid-cols-3 gap-2">
            {MODES.map(({ key, label, hint, icon: Icon }) => (
              <button
                key={key} type="button" onClick={() => chooseLoc(key)} aria-pressed={loc === key}
                className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-3 text-center transition ${loc === key ? 'border-brand-500 bg-brand-50 text-brand-700 ring-2 ring-brand-500/20' : 'border-slate-200 text-slate-600 hover:border-brand-200'}`}
              >
                <Icon size={20} />
                <span className="text-sm font-semibold">{label}</span>
                <span className="text-[11px] leading-tight text-slate-500">{hint}</span>
              </button>
            ))}
          </div>

          {loc === 'site' && (
            <div className="space-y-2">
              <div>
                <label className="label">Site / proyek</label>
                <select className="input" value={siteId} onChange={(e) => { setSiteId(e.target.value); setConfirmOutside(false) }}>
                  <option value="">Pilih site…</option>
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}{s.dist != null ? ` (${s.dist < 1000 ? `${Math.round(s.dist)} m` : `${(s.dist / 1000).toFixed(1)} km`})` : ''}
                    </option>
                  ))}
                  <option value="other">Lokasi lain (belum terdaftar)</option>
                </select>
              </div>
              {siteId === 'other' && (
                <div>
                  <label className="label">Nama lokasi *</label>
                  <input className="input" value={siteName} maxLength={200} onChange={(e) => setSiteName(e.target.value)} placeholder="mis. Gardu Induk Bontoala" />
                  <p className="mt-1 flex gap-1 text-xs text-slate-500"><Info size={13} className="mt-0.5 shrink-0" /> Lokasi baru akan ditandai untuk diverifikasi atasan. GPS dan selfie menjadi buktinya.</p>
                </div>
              )}
            </div>
          )}

          {loc === 'wilayah' && (
            <p className="flex gap-1 text-xs text-slate-500"><Info size={13} className="mt-0.5 shrink-0" /> Untuk perjalanan atau pekerjaan keliling tanpa lokasi tetap. Tidak ada cek radius; tulis tujuan di catatan.</p>
          )}

          {loc === 'kantor' && !refPoint && (
            <p className="flex gap-1 text-xs text-amber-700"><Info size={13} className="mt-0.5 shrink-0" /> Titik kantor wilayah Anda belum diatur, jadi radius belum dicek.</p>
          )}

          {distance != null && refPoint && (
            <div className={`rounded-lg p-2 text-sm ${outside ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>
              Jarak ke {refPoint.name}: {Math.round(distance)} m (radius {refPoint.radius} m)
              {outside && (
                <label className="mt-1 flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={confirmOutside} onChange={(e) => setConfirmOutside(e.target.checked)} />
                  Saya tetap absen di sini (akan ditinjau atasan)
                </label>
              )}
            </div>
          )}
        </div>
      )}

      <div className="card space-y-2">
        <div className="flex items-center justify-between text-sm">
          <span className="flex items-center gap-1 font-medium"><MapPin size={16} /> Status GPS</span>
          <button className="text-xs text-brand-600" onClick={refreshGps} disabled={gpsBusy}><RefreshCw size={12} className="mr-1 inline" />Perbarui</button>
        </div>
        {gpsBusy && <div className="text-xs text-slate-500">Mencari lokasi…</div>}
        {gpsErr && <div className="text-xs text-red-600">{gpsErr}</div>}
        {pos && (
          <div className="text-xs text-slate-600">
            {pos.coords.latitude.toFixed(6)}, {pos.coords.longitude.toFixed(6)} · akurasi ±{Math.round(pos.coords.accuracy)} m
            {pos.coords.accuracy > 100 && <span className="ml-1 text-amber-700">(akurasi rendah, pindah ke tempat terbuka)</span>}
          </div>
        )}
      </div>

      <div className="card space-y-2">
        <div className="flex items-center gap-1 text-sm font-medium"><Camera size={16} /> Foto selfie</div>
        {camErr && <div className="text-xs text-red-600">{camErr}</div>}
        {!photoUrl ? (
          <>
            <video ref={videoRef} autoPlay playsInline muted className="w-full -scale-x-100 rounded-lg bg-black" />
            <button className="btn-primary w-full" onClick={capture}><Camera size={16} /> Ambil foto</button>
          </>
        ) : (
          <>
            <img src={photoUrl} className="w-full rounded-lg" alt="selfie" />
            <button className="btn-secondary w-full" onClick={() => { setPhoto(null); setPhotoUrl(null); setTimeout(startCamera, 0) }}>Ulangi foto</button>
          </>
        )}
      </div>

      <div className="card">
        <label className="label">{noteRequired ? 'Catatan / tujuan *' : 'Catatan (opsional)'}</label>
        <textarea
          className="input" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)}
          placeholder={loc === 'wilayah' ? 'mis. Kunjungan ke gardu Takalar, cek meter' : loc === 'site' && siteId === 'other' ? 'mis. Survei pipa air di lokasi baru' : ''}
        />
      </div>

      {err && <div className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</div>}
      <button className="btn-primary w-full !py-3" disabled={busy} onClick={submit}>
        <Send size={16} /> {busy ? 'Mengirim…' : mode === 'in' ? (inRejected ? 'Kirim Ulang Absen Masuk' : 'Kirim Absen Masuk') : (outRejected ? 'Kirim Ulang Absen Pulang' : 'Kirim Absen Pulang')}
      </button>
    </div>
  )
}
