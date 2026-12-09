import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App'
import { AuthProvider } from './lib/auth'
import ErrorBoundary from './components/ErrorBoundary'
import { configMissing } from './lib/supabase'
import './index.css'

const qc = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } } })

const root = ReactDOM.createRoot(document.getElementById('root')!)

if (configMissing) {
  root.render(
    <div className="flex min-h-screen items-center justify-center p-6 text-center text-sm text-red-600">
      Konfigurasi server belum lengkap (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY). Hubungi administrator sistem.
    </div>,
  )
} else root.render(
  <React.StrictMode>
    <ErrorBoundary>
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
    </ErrorBoundary>
  </React.StrictMode>,
)
