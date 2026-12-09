import { Component, type ErrorInfo, type ReactNode } from 'react'

export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(_e: Error, _i: ErrorInfo) {
    /* hook untuk layanan pemantauan error (mis. Sentry) bila diperlukan */
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
        <div className="text-lg font-bold text-slate-800">Terjadi kesalahan</div>
        <p className="max-w-xs text-sm text-slate-500">Aplikasi mengalami masalah. Muat ulang halaman; bila berulang, hubungi Admin/HR.</p>
        <button className="btn-primary" onClick={() => location.reload()}>Muat ulang</button>
      </div>
    )
  }
}
