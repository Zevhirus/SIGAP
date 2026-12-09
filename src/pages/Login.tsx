import { useEffect, useState, type FormEvent } from 'react'
import { Eye, EyeOff, LogIn, CalendarCheck, MapPin, Camera, ClipboardCheck, Loader2, AlertCircle } from 'lucide-react'
import { useAuth } from '../lib/auth'
import BrandMarks from '../components/BrandMarks'

/** Jam hidup (WITA) untuk panel kiri. Hanya tampilan; waktu absen resmi tetap dari server. */
function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])
  const time = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Makassar', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
    .format(now).replace(/\./g, ':')
  const date = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Makassar', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now)
  return { time, date }
}

const FEATURES = [
  { icon: MapPin, title: 'Radius kantor dicek otomatis', text: 'Lokasi GPS dibandingkan dengan titik kantor saat Anda absen.' },
  { icon: Camera, title: 'Selfie sebagai bukti hadir', text: 'Foto berstempel waktu dan koordinat, tersimpan privat.' },
  { icon: ClipboardCheck, title: 'Izin dan logbook satu tempat', text: 'Ajukan, pantau, dan setujui tanpa berkas kertas.' },
]

export default function Login() {
  const { signIn } = useAuth()
  const { time, date } = useClock()
  const [code, setCode] = useState('')
  const [pw, setPw] = useState('')
  const [show, setShow] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    const msg = await signIn(code, pw)
    if (msg) setErr(msg)
    setBusy(false)
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      {/* ===== Panel kiri (desktop) ===== */}
      <aside className="relative hidden overflow-hidden bg-brand-900 text-white lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16">
        <div className="flex items-start">
          <BrandMarks dark />
        </div>

        {/* Radius kantor + jam: elemen utama halaman */}
        <div className="flex flex-col items-center py-8">
          <div className="relative flex h-72 w-72 items-center justify-center xl:h-80 xl:w-80" aria-hidden="true">
            <div className="absolute inset-0 rounded-full border border-white/10" />
            <div className="absolute inset-[12%] rounded-full border border-white/15" />
            <div className="absolute inset-[26%] rounded-full border border-brand-300/40 bg-brand-500/10" />
            <div className="absolute inset-[26%] animate-ping rounded-full border border-brand-300/30 [animation-duration:3s]" />
            <svg className="absolute inset-0 h-full w-full text-white/10" viewBox="0 0 100 100">
              <line x1="50" y1="0" x2="50" y2="100" stroke="currentColor" strokeWidth=".3" />
              <line x1="0" y1="50" x2="100" y2="50" stroke="currentColor" strokeWidth=".3" />
            </svg>
            <div className="relative flex h-14 w-14 items-center justify-center rounded-full bg-white text-brand-600 shadow-pop">
              <MapPin size={26} />
            </div>
          </div>

          <div className="mt-8 text-center">
            <div className="text-5xl font-extrabold tabular-nums tracking-tight xl:text-6xl" aria-label="Waktu sekarang">
              {time} <span className="text-xl font-semibold text-brand-300">WITA</span>
            </div>
            <div className="mt-2 text-sm capitalize text-brand-200">{date}</div>
          </div>
        </div>

        <div>
          <h2 className="max-w-md text-2xl font-bold leading-snug !text-white xl:text-3xl">
            Kehadiran tercatat rapi, di mana pun lokasi tugas Anda.
          </h2>
          <ul className="mt-6 space-y-4">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-brand-200 ring-1 ring-white/10">
                  <Icon size={16} />
                </span>
                <span className="text-sm leading-relaxed text-brand-100">
                  <span className="block font-semibold text-white">{title}</span>
                  {text}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-8 text-xs text-brand-300">Kantor Makassar, Kendari, dan Morowali</p>
        </div>
      </aside>

      {/* ===== Panel kanan: form ===== */}
      <main className="flex items-center justify-center p-5 sm:p-8">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <BrandMarks />
          </div>

          <h1 className="text-2xl font-bold sm:text-3xl">Selamat datang kembali</h1>
          <p className="mt-2 text-sm text-slate-500">Masuk dengan NIP/ID Anda untuk absen, mengajukan izin, dan melihat jadwal.</p>

          <form onSubmit={submit} className="mt-8 space-y-5">
            <div>
              <label htmlFor="code" className="label">NIP / ID / NIK / Email</label>
              <input
                id="code" className="input !py-3" value={code} onChange={(e) => setCode(e.target.value)}
                placeholder="Masukkan NIP / ID / email" autoComplete="username" autoFocus required
              />
            </div>
            <div>
              <label htmlFor="pw" className="label">Kata sandi</label>
              <div className="relative">
                <input
                  id="pw" className="input !py-3 pr-11" type={show ? 'text' : 'password'} autoComplete="current-password"
                  value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Masukkan kata sandi" required
                />
                <button
                  type="button" onClick={() => setShow((s) => !s)}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                  aria-label={show ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                >
                  {show ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {err && (
              <div role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700">
                <AlertCircle size={16} className="mt-0.5 shrink-0" />
                <span>{err}</span>
              </div>
            )}

            <button className="btn-primary w-full !py-3" disabled={busy}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <LogIn size={16} />}
              {busy ? 'Memeriksa…' : 'Masuk'}
            </button>
          </form>

          <p className="mt-8 text-center text-xs text-slate-400">
            Lupa kata sandi atau akun belum aktif? Hubungi Admin/HR kantor Anda.
          </p>
        </div>
      </main>
    </div>
  )
}
