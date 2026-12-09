export default function BrandMarks({ compact = false, dark = false }: { compact?: boolean; dark?: boolean }) {
  const titleColor = dark ? 'text-white' : 'text-brand-900'
  const subtitleColor = dark ? 'text-brand-200' : 'text-slate-500'

  return (
    <div
      className={`flex items-center gap-3 ${dark ? 'rounded-xl bg-white/5 px-3 py-2' : ''}`}
      aria-label="ID Survey — SI HADIR, Sistem Informasi Kehadiran"
    >
      <img
        src="/brands/id-survey.jpeg"
        alt="ID Survey — Testing, Inspection, Certification"
        className={`${compact ? 'w-[138px]' : 'w-[168px]'} h-auto max-h-14 shrink-0 object-contain`}
      />
      <div className="min-w-0 border-l border-current/20 pl-3">
        <div className={`${compact ? 'text-sm' : 'text-base'} whitespace-nowrap font-extrabold tracking-[0.12em] ${titleColor}`}>
          SI HADIR
        </div>
        <div className={`${compact ? 'text-[9px]' : 'text-[10px]'} mt-0.5 whitespace-nowrap font-medium ${subtitleColor}`}>
          Sistem Informasi Kehadiran
        </div>
      </div>
    </div>
  )
}
