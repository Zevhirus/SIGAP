import { useEffect, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { STATUS_COLOR, STATUS_LABEL, tzLabel } from '../lib/utils'
import { signedUrl } from '../lib/supabase'

export function Badge({ value }: { value: string }) {
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_COLOR[value] ?? 'bg-slate-100 text-slate-600'}`}>
      {STATUS_LABEL[value] ?? value}
    </span>
  )
}

export function PageTitle({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
      <div>
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">{title}</h1>
        {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
      </div>
      {right}
    </div>
  )
}

export function StatCard({ label, value, tone = 'slate' }: { label: string; value: number | string; tone?: 'slate' | 'green' | 'amber' | 'red' | 'blue' }) {
  const tones = {
    slate: { num: 'text-slate-900', bar: 'bg-slate-300' },
    green: { num: 'text-emerald-600', bar: 'bg-emerald-400' },
    amber: { num: 'text-amber-600', bar: 'bg-amber-400' },
    red: { num: 'text-red-600', bar: 'bg-red-400' },
    blue: { num: 'text-brand-600', bar: 'bg-brand-400' },
  }[tone]
  return (
    <div className="card relative overflow-hidden">
      <span className={`absolute inset-y-4 left-0 w-1 rounded-r-full ${tones.bar}`} />
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className={`mt-1 text-3xl font-extrabold tabular-nums tracking-tight ${tones.num}`}>{value}</div>
    </div>
  )
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-brand-900/40 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-pop sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Empty({ text = 'Belum ada data' }: { text?: string }) {
  return <div className="py-10 text-center text-sm text-slate-400">{text}</div>
}

export function Tabs({ tabs, value, onChange }: { tabs: { key: string; label: string; count?: number }[]; value: string; onChange: (k: string) => void }) {
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
      {tabs.map((t) => (
        <button
          key={t.key}
          onClick={() => onChange(t.key)}
          className={`whitespace-nowrap rounded-lg px-3.5 py-1.5 text-sm font-semibold transition ${value === t.key ? 'bg-white text-brand-600 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
        >
          {t.label}{t.count != null ? ` (${t.count})` : ''}
        </button>
      ))}
    </div>
  )
}

/** Jam real-time pada zona waktu wilayah. */
export function LiveClock({ tz }: { tz: string }) {
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])
  const time = new Intl.DateTimeFormat('id-ID', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(now)
  const date = new Intl.DateTimeFormat('id-ID', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now)
  return (
    <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-brand-500 via-brand-600 to-brand-800 p-5 text-white shadow-glow">
      <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10" />
      <div className="pointer-events-none absolute -bottom-14 right-16 h-32 w-32 rounded-full bg-white/5" />
      <div className="relative text-4xl font-extrabold tabular-nums tracking-tight">{time} <span className="text-base font-semibold text-white/70">{tzLabel(tz)}</span></div>
      <div className="relative mt-1 text-sm text-white/80">{date}</div>
    </div>
  )
}

export function StorageImage({ bucket, path, className }: { bucket: 'selfies' | 'attachments'; path: string | null; className?: string }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    signedUrl(bucket, path).then((u) => alive && setUrl(u))
    return () => { alive = false }
  }, [bucket, path])
  if (!path) return <div className="text-xs text-slate-400">Tidak ada foto</div>
  if (!url) return <div className="text-xs text-slate-400">Memuat…</div>
  return <img src={url} className={className ?? 'max-h-64 rounded-lg'} alt="" />
}

export function StorageLink({ path, label = 'Lihat lampiran' }: { path: string | null; label?: string }) {
  if (!path) return <span className="text-xs text-slate-400">Tidak ada lampiran</span>
  return (
    <button
      className="text-xs font-semibold text-brand-600 hover:underline"
      onClick={async () => {
        const u = await signedUrl('attachments', path)
        if (u) window.open(u, '_blank', 'noopener,noreferrer')
      }}
    >
      {label}
    </button>
  )
}
