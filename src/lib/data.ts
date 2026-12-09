import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import { useAuth } from './auth'
import type { Attendance, LeaveRequest, Logbook, Profile, Region } from './types'

/** Profil bawahan yang terlihat (RLS membatasi sesuai peran). */
export function useSubjects() {
  const { profile } = useAuth()
  return useQuery({
    queryKey: ['subjects', profile?.id],
    enabled: !!profile,
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').order('full_name')
      if (error) throw error
      const all = data as Profile[]
      if (profile!.role === 'supervisor') return all.filter((p) => p.role === 'pegawai_on_call')
      if (profile!.role === 'pembimbing') return all.filter((p) => p.role === 'peserta_magang')
      return all.filter((p) => p.role === 'pegawai_on_call' || p.role === 'peserta_magang')
    },
  })
}

export function useAllProfiles() {
  return useQuery({
    queryKey: ['all-profiles'],
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').order('full_name')
      if (error) throw error
      return data as Profile[]
    },
  })
}

export function useRegions() {
  return useQuery({
    queryKey: ['regions'],
    queryFn: async () => {
      const { data, error } = await supabase.from('regions').select('*').order('id')
      if (error) throw error
      return data as Region[]
    },
  })
}

export function useAttendanceRange(from: string, to: string) {
  return useQuery({
    queryKey: ['att-range', from, to],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('attendances')
        .select('*, profiles!attendances_user_id_fkey(full_name,user_code,role,supervisor_id,region_id)')
        .gte('attendance_date', from).lte('attendance_date', to)
        .order('attendance_date', { ascending: false })
        .limit(5000)
      if (error) throw error
      return data as Attendance[]
    },
  })
}

export function useLeaves() {
  return useQuery({
    queryKey: ['leaves-all'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('leave_requests')
        .select('*, profiles!leave_requests_user_id_fkey(full_name,user_code,role,supervisor_id,region_id)')
        .order('created_at', { ascending: false })
        .limit(1000)
      if (error) throw error
      return data as LeaveRequest[]
    },
  })
}

export function useLogbooks() {
  return useQuery({
    queryKey: ['logbooks-all'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('intern_logbooks')
        .select('*, profiles!intern_logbooks_intern_id_fkey(full_name,user_code)')
        .order('log_date', { ascending: false })
        .limit(2000)
      if (error) throw error
      return data as Logbook[]
    },
  })
}
