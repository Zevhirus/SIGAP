import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import type { Notification } from '../lib/types'

export default function NotificationBell() {
  const { profile } = useAuth()
  const nav = useNavigate()
  const [items, setItems] = useState<Notification[]>([])
  const [open, setOpen] = useState(false)

  async function load() {
    const { data } = await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(20)
    setItems((data as Notification[]) ?? [])
  }

  useEffect(() => {
    if (!profile) return
    void load()
    const ch = supabase
      .channel('notif-' + profile.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${profile.id}` }, () => void load())
      .subscribe()
    return () => { void supabase.removeChannel(ch) }
  }, [profile?.id])

  const unread = items.filter((i) => !i.is_read).length

  async function markAll() {
    await supabase.from('notifications').update({ is_read: true }).eq('user_id', profile!.id).eq('is_read', false)
    void load()
  }

  async function openItem(n: Notification) {
    await supabase.from('notifications').update({ is_read: true }).eq('id', n.id)
    setOpen(false)
    void load()
    if (n.link) nav(n.link)
  }

  return (
    <div className="relative">
      <button onClick={() => setOpen((o) => !o)} className="relative rounded-full p-2 text-slate-600 transition hover:bg-brand-50 hover:text-brand-600" aria-label="Notifikasi">
        <Bell size={20} />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] ring-2 ring-white font-bold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 max-w-[90vw] rounded-2xl border border-slate-200/70 bg-white shadow-pop">
          <div className="flex items-center justify-between border-b px-3 py-2">
            <span className="text-sm font-semibold">Notifikasi</span>
            {unread > 0 && <button onClick={markAll} className="text-xs font-semibold text-brand-600">Tandai semua dibaca</button>}
          </div>
          <div className="max-h-80 overflow-y-auto">
            {items.length === 0 && <div className="p-4 text-center text-sm text-slate-400">Tidak ada notifikasi</div>}
            {items.map((n) => (
              <button key={n.id} onClick={() => openItem(n)} className={`block w-full border-b px-3 py-2 text-left hover:bg-slate-50 ${n.is_read ? '' : 'bg-brand-50'}`}>
                <div className="text-sm font-medium">{n.title}</div>
                {n.body && <div className="text-xs text-slate-500">{n.body}</div>}
                <div className="mt-0.5 text-[10px] text-slate-400">{new Date(n.created_at).toLocaleString('id-ID')}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
