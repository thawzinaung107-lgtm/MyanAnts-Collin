// TypeScript types matching the Supabase schema defined in CLAUDE.md

import type { ServiceRequest, RequestEvent } from '@/types/instrumentation'

export type Branch = 'yangon' | 'mandalay'
export type EmploymentType = 'part_time' | 'full_time'
export type WorkerTier = 'standard' | 'vip'
export type WorkStatus = 'available' | 'on_job' | 'off'
export type EmploymentStatus = 'active' | 'inactive'
export type ServiceTier = 'standard' | 'vip'
export type Shift = 'morning' | 'noon'
export type BookingStatus =
  | 'pending'
  | 'pending_assignment'
  | 'assigned'
  | 'in_progress'
  | 'completed'
  | 'cancelled'
export type AssignmentStatus = 'offered' | 'accepted' | 'rejected' | 'completed' | 'no_show'
export type PackageStatus = 'active' | 'expired' | 'fully_used'
export type MessageChannel = 'messenger' | 'viber' | 'telegram' | 'sms'
export type MessageDirection = 'inbound' | 'outbound'
export type MessageType = 'text' | 'quick_reply' | 'template' | 'attachment'
export type NoteAuthor = 'system' | 'admin' | 'ai_agent'

// ── Tables ──────────────────────────────────────────────────────────────────

export interface ServiceType {
  id: string
  name: string
  created_at: string
}

export interface Service {
  id: string
  service_type_id: string
  name: string
  duration_hours: number
  tier: ServiceTier
  base_price: number
  weekend_price: number | null
  is_active: boolean
  payment_method: string
  created_at: string
}

export interface Addon {
  id: string
  name: string
  price: number
  created_at: string
}

export interface Worker {
  id: string
  name: string
  phone: string
  township: string | null
  branch: Branch
  employment_type: EmploymentType
  tier: WorkerTier
  work_status: WorkStatus
  employment_status: EmploymentStatus
  viber_id: string | null
  gender: 'female' | 'male'  // requires migration 20260326000001_add_worker_gender.sql
  payment_method?: 'KBZPay' | 'WavePay' | 'CB Pay' | 'Bank' | null
  payment_account?: string | null
  total_shifts?: number | null
  total_earnings?: number | null
  streak_count?: number | null
  avg_rating?: number | null
  total_feedback_count?: number | null  // requires migration 20260420_feedback_system.sql
  no_show_count?: number | null
  created_at: string
}

export interface WorkerSchedule {
  id: string
  worker_id: string
  week_start: string // ISO date: Monday of the week
  available_days: string[] // ['mon', 'tue', ...]
  available_shifts: string[] // ['morning', 'noon']
  submitted_at: string
}

export interface WorkerShift {
  id: string
  booking_id: string
  worker_id: string
  scheduled_hours: number
  actual_hours: number
  overtime_hours: number
  base_pay: number
  overtime_pay: number
  travel_allowance: number
  bonus: number
  fines: number
  total_earning: number
  status: 'arrived' | 'late' | 'no_show' | 'completed'
  scheduled_at?: string | null
  arrived_at?: string | null
  created_at: string
}

export interface WorkerFeedback {
  id: string
  booking_id: string
  worker_id: string
  rating: number
  notes: string | null
  created_at: string
}

export interface WorkerPayroll {
  id: string
  worker_id: string
  week_start: string
  week_end: string | null
  total_shifts: number
  total_hours: number
  base_pay: number
  overtime_pay: number
  travel_allowance: number
  bonus: number
  fines: number
  deductions: number
  total_pay: number
  avg_rating: number | null
  status: 'pending' | 'approved' | 'paid'
  payment_method: string | null
  payment_ref: string | null
  paid_at: string | null
  created_at: string
  updated_at: string
}

export interface Customer {
  id: string
  name: string
  phone: string
  address: string | null
  township: string | null
  branch: Branch | null
  messenger_psid: string | null // Facebook Messenger Page-Scoped ID
  notes: string | null
  created_at: string
}

export interface Booking {
  id: string
  booking_number: string // e.g. MA-20260326-001
  customer_id: string
  service_id: string
  branch: Branch
  service_date: string // ISO date
  shift: Shift
  team_size: number // 1 or 2
  status: BookingStatus
  base_price: number
  addons_total: number
  urgent_fee: number
  holiday_fee: number
  discount: number
  total_price: number
  cancellation_fee: number
  payment_method: string
  payment_channel: string | null
  payment_ref: string | null
  payment_status: string | null
  payment_confirmed_at: string | null
  package_id: string | null
  special_notes: string | null
  cancelled_at: string | null
  cancelled_by: 'customer' | 'admin' | null
  // ── Feedback link columns (migration 20260420_feedback_system.sql) ──────────
  feedback_link_token: string | null
  feedback_link_sent_at: string | null   // timestamptz → ISO string
  feedback_received_at: string | null    // timestamptz → ISO string (set by trigger on order_feedback INSERT)
  created_at: string
  updated_at: string
}

export interface BookingAssignment {
  id: string
  booking_id: string
  worker_id: string
  is_lead: boolean
  assignment_status: AssignmentStatus
  offered_at: string | null
  responded_at: string | null
  details_sent_at: string | null // when Stage 3 info was released
  created_at: string
}

export interface OrderFeedback {
  id: string
  booking_id: string
  worker_id: string | null
  rating: number                                  // CHECK 1-5
  comment: string | null                          // CHECK length <= 500
  source: 'self_service' | 'ops_call' | 'telegram' | 'messenger' // DEFAULT 'self_service'
  customer_phone: string | null
  submitted_at: string                            // timestamptz NOT NULL DEFAULT now()
  ip_address: string | null
  user_agent: string | null
}

export interface CustomerPackage {
  id: string
  customer_id: string
  package_name: string
  service_id: string
  total_sessions: number
  used_sessions: number
  remaining_sessions: number // generated column
  total_amount: number
  validity_months: number
  purchase_date: string // ISO date
  expiry_date: string // ISO date
  status: PackageStatus
  created_at: string
  // ── Phase 1 additions (migration 20260328000001) ──────────────────────────
  recurring_day?: string    // day of week customer prefers (e.g. 'wednesday')
  recurring_shift?: string  // 'morning' | 'noon'
  price_paid?: number       // total amount customer paid (MMK)
  per_visit_price?: number  // effective per-session price (MMK)
  notes?: string            // internal notes for this package
}

export interface PackageWorker {
  id: string
  package_id: string
  worker_id: string
  rotation_order: number    // 1 = primary, 2 = secondary, etc.
}

export interface Holiday {
  id: string
  date: string // ISO date
  name: string
  year: number
}

export interface BookingNote {
  id: string
  booking_id: string | null   // nullable: free-floating complaint notes may have no booking
  author: NoteAuthor
  content: string
  created_at: string
}

export interface MessageLog {
  id: string
  channel: MessageChannel
  direction: MessageDirection
  sender_id: string // PSID or Viber ID
  recipient_id: string
  message_text: string | null
  message_type: MessageType
  related_booking_id: string | null
  created_at: string
}

// ── Joined / view types ──────────────────────────────────────────────────────

export interface BookingWithDetails extends Booking {
  customer?: Customer
  service?: Service
  assignments?: BookingAssignment[]
}

export interface WorkerWithSchedule extends Worker {
  schedules?: WorkerSchedule[]
}

// ── Insert types (id + timestamps omitted) ───────────────────────────────────

export type InsertBooking = Omit<Booking, 'id' | 'created_at' | 'updated_at'>
export type InsertCustomer = Omit<Customer, 'id' | 'created_at'>
export type InsertWorker = Omit<Worker, 'id' | 'created_at'>
export type InsertBookingAssignment = Omit<BookingAssignment, 'id' | 'created_at'>
export type InsertOrderFeedback = Omit<OrderFeedback, 'id' | 'submitted_at'>
export type InsertMessageLog = Omit<MessageLog, 'id' | 'created_at'>
export type InsertBookingNote = Omit<BookingNote, 'id' | 'created_at'>
export type InsertWorkerSchedule = Omit<WorkerSchedule, 'id' | 'submitted_at'>
export type InsertWorkerShift = Omit<WorkerShift, 'id' | 'created_at'>
export type InsertWorkerFeedback = Omit<WorkerFeedback, 'id' | 'created_at'>
export type InsertWorkerPayroll = Omit<WorkerPayroll, 'id' | 'created_at' | 'updated_at'>
export type InsertServiceRequest = Omit<ServiceRequest, 'id' | 'created_at' | 'updated_at'>
export type InsertRequestEvent = Omit<RequestEvent, 'id' | 'created_at'>

// ── Supabase Database generic type (for createClient<Database>()) ────────────
// Matches the GenericSchema structure expected by @supabase/supabase-js v2

type TableDef<Row, Insert, Update> = {
  Row: Row
  Insert: Insert
  Update: Update
  Relationships: []
}

export interface Database {
  public: {
    Tables: {
      service_types: TableDef<ServiceType, Omit<ServiceType, 'id' | 'created_at'>, Partial<Omit<ServiceType, 'id'>>>
      services: TableDef<Service, Omit<Service, 'id' | 'created_at'>, Partial<Omit<Service, 'id'>>>
      addons: TableDef<Addon, Omit<Addon, 'id' | 'created_at'>, Partial<Omit<Addon, 'id'>>>
      workers: TableDef<Worker, InsertWorker, Partial<InsertWorker>>
      worker_schedules: TableDef<WorkerSchedule, InsertWorkerSchedule, Partial<InsertWorkerSchedule>>
      worker_shifts: TableDef<WorkerShift, InsertWorkerShift, Partial<InsertWorkerShift>>
      worker_feedback: TableDef<WorkerFeedback, InsertWorkerFeedback, Partial<InsertWorkerFeedback>>
      worker_payroll: TableDef<WorkerPayroll, InsertWorkerPayroll, Partial<InsertWorkerPayroll>>
      customers: TableDef<Customer, InsertCustomer, Partial<InsertCustomer>>
      bookings: TableDef<Booking, InsertBooking, Partial<InsertBooking>>
      booking_assignments: TableDef<BookingAssignment, InsertBookingAssignment, Partial<InsertBookingAssignment>>
      order_feedback: TableDef<OrderFeedback, InsertOrderFeedback, Partial<InsertOrderFeedback>>
      customer_packages: TableDef<CustomerPackage, Omit<CustomerPackage, 'id' | 'created_at' | 'remaining_sessions'>, Partial<Omit<CustomerPackage, 'id' | 'remaining_sessions'>>>
      package_workers: TableDef<PackageWorker, Omit<PackageWorker, 'id'>, Partial<Omit<PackageWorker, 'id'>>>
      holidays: TableDef<Holiday, Omit<Holiday, 'id'>, Partial<Omit<Holiday, 'id'>>>
      booking_notes: TableDef<BookingNote, InsertBookingNote, Partial<InsertBookingNote>>
      message_log: TableDef<MessageLog, InsertMessageLog, Partial<InsertMessageLog>>
      service_requests: TableDef<ServiceRequest, InsertServiceRequest, Partial<InsertServiceRequest>>
      request_events: TableDef<RequestEvent, InsertRequestEvent, Partial<InsertRequestEvent>>
    }
    Views: Record<string, never>
    Functions: Record<string, never>
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}
