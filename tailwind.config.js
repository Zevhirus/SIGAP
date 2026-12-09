/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
      colors: {
        // Biru royal ala referensi dashboard
        brand: {
          50: '#f0f5ff', 100: '#e0eaff', 200: '#c2d4ff', 300: '#94b4ff', 400: '#5f8bf5',
          500: '#2f5bea', 600: '#2547c9', 700: '#1f3aa3', 800: '#1b317e', 900: '#14214f',
        },
        // Abu-abu dibuat condong ke biru supaya seluruh halaman terasa satu keluarga
        slate: {
          50: '#f6f8fd', 100: '#eef2fa', 200: '#e1e7f4', 300: '#cbd5e8', 400: '#94a3c4',
          500: '#64739a', 600: '#4a5a82', 700: '#34426a', 800: '#1f2b52', 900: '#0f1a45',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(31,58,163,.04), 0 10px 28px -14px rgba(31,58,163,.16)',
        pop: '0 20px 50px -12px rgba(20,33,79,.28)',
        glow: '0 8px 20px -6px rgba(47,91,234,.55)',
      },
      borderRadius: { '2xl': '1.125rem' },
    },
  },
  plugins: [],
}
