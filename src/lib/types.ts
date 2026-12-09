export type Role = 'pegawai_on_call' | 'supervisor' | 'peserta_magang' | 'pembimbing' | 'admin_hr'

export interface Region {
  id: number
  name: string
  timezone: string
  office_lat: number | null
  office_lng: number | null
  radius_meters: number
}

export interface Profile {
  id: string
  user_code: string
  full_name: string
  email: string
  role: Role
  region_id: number | null
  supervisor_id: string | null
  division: string | null
  institution: string | null
  internship_start: string | null
  internship_end: string | null
  phone: string | null
  is_active: boolean
}

export interface Attendance {
  id: string
  user_id: string
  role_type: 'on_call' | 'magang'
  region_id: number | null
  attendance_date: string
  location_type: 'kantor' | 'site' | 'wilayah'
  site_name: string | null
  site_id?: number | null
  clock_in_at: string | null
  clock_in_lat: number | null
  clock_in_lng: number | null
  clock_in_accuracy: number | null
  clock_in_photo_url: string | null
  clock_out_at: string | null
  clock_out_lat: number | null
  clock_out_lng: number | null
  clock_out_accuracy: number | null
  clock_out_photo_url: string | null
  status: 'tepat_waktu' | 'terlambat' | 'izin' | 'sakit' | 'cuti' | 'alfa'
  is_outside_schedule: boolean
  schedule_confirm_status: 'pending' | 'approved' | 'rejected'
  is_flagged: boolean
  flag_note: string | null
  clock_in_approval?: 'pending' | 'approved' | 'rejected'
  clock_in_reviewed_by?: string | null
  clock_in_reviewed_at?: string | null
  clock_in_review_note?: string | null
  clock_out_approval?: 'pending' | 'approved' | 'rejected' | null
  clock_out_reviewed_by?: string | null
  clock_out_reviewed_at?: string | null
  clock_out_review_note?: string | null
  user_note: string | null
  profiles?: Pick<Profile, 'full_name' | 'user_code' | 'role' | 'supervisor_id'> | null
}

export interface LeaveRequest {
  id: string
  user_id: string
  request_category: 'perizinan' | 'koreksi_absen'
  leave_type: 'izin' | 'sakit' | 'cuti' | null
  start_date: string
  end_date: string
  reason: string
  attachment_url: string | null
  status: 'menunggu' | 'disetujui' | 'ditolak' | 'dibatalkan'
  reviewer_id: string | null
  reviewer_capacity: 'supervisor' | 'pembimbing' | 'admin' | null
  reviewer_note: string | null
  is_escalated: boolean
  reviewed_at: string | null
  created_at: string
  profiles?: Pick<Profile, 'full_name' | 'user_code' | 'role' | 'supervisor_id' | 'region_id'> | null
}

export interface Logbook {
  id: string
  intern_id: string
  supervisor_id: string | null
  log_date: string
  location_type: 'Kantor' | 'Site'
  site_name: string | null
  activity: string
  work_output: string | null
  status: 'menunggu' | 'disetujui' | 'dikembalikan'
  reviewer_note: string | null
  updated_at: string
  profiles?: Pick<Profile, 'full_name' | 'user_code'> | null
}

export interface Notification {
  id: string
  user_id: string
  title: string
  body: string | null
  link: string | null
  is_read: boolean
  created_at: string
}

export const ROLE_LABEL: Record<Role, string> = {
  pegawai_on_call: 'Pegawai On Call',
  supervisor: 'Supervisor Wilayah',
  peserta_magang: 'Peserta Magang',
  pembimbing: 'Pembimbing Magang',
  admin_hr: 'Admin/HR Cabang Makassar',
}
