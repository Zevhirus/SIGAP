import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import { useAuth } from './auth'
import { dateInTz } from './utils'
import type { Attendance, Profile } from './types'

export function useTz() {
  const { region } = useAuth()
  return region?.timezone ?? 'Asia/Makassar'
}

export function useToday() {
  const tz = useTz()
  return dateInTz(new Date(), tz)
}

export function useTodayAttendance() {
  const { profile } = useAuth()
  const today = useToday()
  return useQuery({
    queryKey: ['att-today', profile?.id, today],
    enabled: !!profile,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('attendances').select('*').eq('user_id', profile!.id).eq('attendance_date', today).maybeSingle()
      if (error) throw error
      return data as Attendance | null
    },
  })
}

export function useSupervisor() {
  const { profile } = useAuth()
  return useQuery({
    queryKey: ['my-supervisor', profile?.supervisor_id],
    enabled: !!profile?.supervisor_id,
    queryFn: async () => {
      const { data } = await supabase.from('profiles').select('*').eq('id', profile!.supervisor_id!).maybeSingle()
      return data as Profile | null
    },
  })
}

/** Ambil lokasi GPS saat ini. */
export function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Perangkat tidak mendukung GPS'))
    navigator.geolocation.getCurrentPosition(resolve, (e) => reject(new Error(e.message)), {
      enableHighAccuracy: true, timeout: 15000, maximumAge: 0,
    })
  })
}
