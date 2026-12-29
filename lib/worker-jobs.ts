import { supabaseAdmin } from '@/lib/supabase'
import { getYangonTodayIso } from '@/lib/date-helpers'
import { generateFeedbackToken } from '@/lib/feedback-token'
import { computeServiceEndTimeUtc } from '@/lib/followup-engine'

export type Job = {
  id: string; assignment_status: string; booking_id: string
  bookings: { id: string; booking_number: string; service_date: string; shift: string; status: string; team_size: number; bus_stop_name: string | null; location_lat: number | null; location_lng: number | null; special_notes: string | null; customer_id: string; feedback_link_token: string | null; customers: { id: string; name: string; phone: string; township: string | null; address: string | null } | null; services: { name: string; tier: string; duration_hours: number } | null; booking_addons: { addon_name: string; quantity: number }[] } | null
  shift?: { id: string; status: string | null; arrived_at: string | null } | null
}
type Db = typeof supabaseAdmin
const selection = 'id,booking_id,assignment_status,bookings(id,booking_number,service_date,shift,status,team_size,bus_stop_name,location_lat,location_lng,special_notes,customer_id,feedback_link_token,customers(id,name,phone,township,address),services(name,tier,duration_hours),booking_addons(addon_name,quantity))'
const fail = (error: { message: string } | null) => { if (error) throw new Error(error.message) }

// Injectable client and clock keep unit tests isolated from the database.
export function createWorkerJobs(db: Db = supabaseAdmin, clock = () => new Date()) {
  async function owned(workerId: string, assignmentId: string): Promise<Job | null> {
    const { data, error } = await db.from('booking_assignments').select(selection).eq('worker_id', workerId).eq('id', assignmentId).maybeSingle()
    fail(error)
    return data as unknown as Job | null
  }
  async function shiftFor(workerId: string, bookingId: string) {
    const { data, error } = await db.from('worker_shifts').select('id,status,arrived_at').eq('worker_id', workerId).eq('booking_id', bookingId).maybeSingle()
    fail(error)
    return data as Job['shift']
  }
  function publicJob(job: Job): Job {
    const b = job?.bookings
    if (!b) return job
    const now = clock()
    const release = new Date(`${b.service_date}T17:30:00+06:30`).getTime() - 86400000
    const released = job.assignment_status !== 'offered' && now.getTime() >= release
    return { ...job, bookings: { ...b, feedback_link_token: null, location_lat: released ? b.location_lat : null, location_lng: released ? b.location_lng : null, special_notes: released ? b.special_notes : null, customers: b.customers ? { ...b.customers, name: released && getYangonTodayIso(now) >= b.service_date ? b.customers.name : '', phone: released ? b.customers.phone : '', address: released ? b.customers.address : null } : null } }
  }
  async function getWorkerJobs(workerId: string) {
    const { data, error } = await db.from('booking_assignments').select(selection).eq('worker_id', workerId).in('assignment_status', ['offered', 'accepted', 'completed']).order('created_at', { ascending: false })
    fail(error)
    const jobs = (data as unknown as Job[] ?? []).filter(j => j?.bookings).map(publicJob)
    return { offers: jobs.filter(j => j.assignment_status === 'offered' && !['completed', 'cancelled'].includes(j.bookings?.status ?? '')), todayAndUpcoming: jobs.filter(j => j.assignment_status === 'accepted' && !['completed', 'cancelled'].includes(j.bookings?.status ?? '')).sort((a,b) => (a.bookings?.service_date ?? '').localeCompare(b.bookings?.service_date ?? '')), recentCompleted: jobs.filter(j => j.assignment_status === 'completed').slice(0, 10) }
  }
  async function getWorkerJobDetail(workerId: string, assignmentId: string) {
    const job = await owned(workerId, assignmentId)
    if (!job || !['offered', 'accepted', 'completed'].includes(job.assignment_status)) return null
    return publicJob({ ...job, shift: await shiftFor(workerId, job.booking_id) })
  }
  async function alert(job: Job, type: string, reason: string, content: string) {
    const { error } = await db.from('ops_tasks').insert({ type, booking_id: job.booking_id, customer_id: job.bookings?.customer_id, customer_phone: job.bookings?.customers?.phone, content, reason, status: 'pending' })
    fail(error)
  }
  async function respondToJobOffer(workerId: string, assignmentId: string, decision: 'accept' | 'decline', reason?: string) {
    if (!['accept', 'decline'].includes(decision)) throw new Error('Invalid decision')
    const job = await owned(workerId, assignmentId)
    if (!job?.bookings || job.assignment_status !== 'offered' || ['completed','cancelled'].includes(job.bookings.status)) throw new Error('Offer unavailable')
    // Create the alert first: a failed alert must never silently lose a rejection.
    if (decision === 'decline') await alert(job, 'worker_declined_job', (reason ?? '').slice(0, 500), `Worker ${workerId} declined booking ${job.bookings.booking_number}`)
    const { data, error } = await db.from('booking_assignments').update({ assignment_status: decision === 'accept' ? 'accepted' : 'rejected', responded_at: clock().toISOString() }).eq('id', assignmentId).eq('worker_id', workerId).eq('assignment_status', 'offered').select('id').maybeSingle()
    fail(error); if (!data) throw new Error('Offer unavailable')
    if (decision === 'accept') {
      const result = await db.from('bookings').update({ status: 'assigned' }).eq('id', job.booking_id).in('status', ['pending_assignment', 'confirmed'])
      fail(result.error)
    }
  }
  async function updateJobExecutionStep(workerId: string, assignmentId: string, step: 'on_the_way' | 'check_in' | 'complete') {
    if (!['on_the_way', 'check_in', 'complete'].includes(step)) throw new Error('Invalid step')
    const job = await owned(workerId, assignmentId)
    if (!job?.bookings || !(['accepted', ...(step === 'complete' ? ['completed'] : [])].includes(job.assignment_status)) || ['completed','cancelled'].includes(job.bookings.status)) throw new Error('Job unavailable')
    const b = job.bookings
    const duration = Number(b.services?.duration_hours ?? (b.shift === 'full_day' ? 8 : 3))
    const end = computeServiceEndTimeUtc(b.service_date, b.shift === 'noon' ? 'afternoon' : b.shift, duration)
    if (!end || duration <= 0) throw new Error('Invalid schedule')
    const start = new Date(end.getTime() - duration * 3600000)
    const existing = await shiftFor(workerId, job.booking_id)
    const now = clock()
    if (step === 'on_the_way' && existing) throw new Error('Step already started')
    if (step === 'check_in' && (!existing || existing.status !== 'on_the_way')) throw new Error('Start the journey first')
    if (step === 'complete' && (!existing?.arrived_at || !['in_progress','late','completed'].includes(existing.status ?? ''))) throw new Error('Check in first')
    const fields = step === 'on_the_way' ? { status: 'on_the_way', scheduled_at: start.toISOString(), scheduled_hours: duration } : step === 'check_in' ? { arrived_at: now.toISOString(), status: now.getTime() > start.getTime() + 15 * 60000 ? 'late' : 'in_progress' } : { status: 'completed', actual_hours: Math.max(0, (now.getTime() - new Date(existing!.arrived_at!).getTime()) / 3600000) }
    if (existing?.id && !(step === 'complete' && existing.status === 'completed')) { const result = await db.from('worker_shifts').update(fields).eq('id', existing.id).eq('worker_id', workerId).eq('booking_id', job.booking_id).eq('status', existing.status); fail(result.error) }
    else if (!existing) { const result = await db.from('worker_shifts').insert({ ...fields, worker_id: workerId, booking_id: job.booking_id }); fail(result.error) }
    if (step === 'check_in') { const result = await db.from('bookings').update({ status: 'in_progress' }).eq('id', job.booking_id).not('status', 'in', '(completed,cancelled)'); fail(result.error) }
    if (step === 'complete') {
      if (job.assignment_status === 'accepted') {
      const result = await db.from('booking_assignments').update({ assignment_status: 'completed' }).eq('id', assignmentId).eq('worker_id', workerId).eq('assignment_status', 'accepted').select('id').maybeSingle()
      fail(result.error); if (!result.data) throw new Error('Job unavailable')
      }
      const remaining = await db.from('booking_assignments').select('id').eq('booking_id', job.booking_id).in('assignment_status', ['accepted', 'offered'])
      fail(remaining.error)
      if (!remaining.data?.length) {
        // Preserve any token created by another flow while this worker was finishing.
        if (!b.feedback_link_token) {
          const token = await db.from('bookings').update({ feedback_link_token: generateFeedbackToken(b.booking_number) }).eq('id', job.booking_id).is('feedback_link_token', null).not('status', 'in', '(completed,cancelled)')
          fail(token.error)
        }
        const done = await db.from('bookings').update({ status: 'completed' }).eq('id', job.booking_id).not('status', 'in', '(completed,cancelled)')
        fail(done.error)
      }
    }
  }
  async function reportWorkerIssue(workerId: string, assignmentId: string, category: 'late' | 'customer_unreachable' | 'missing_supplies' | 'other', note?: string) {
    if (!['late','customer_unreachable','missing_supplies','other'].includes(category)) throw new Error('Invalid category')
    const job = await owned(workerId, assignmentId)
    if (!job?.bookings || job.assignment_status !== 'accepted' || ['completed','cancelled'].includes(job.bookings.status)) throw new Error('Job unavailable')
    await alert(job, 'worker_issue_report', category, `Worker ${workerId}: ${(note ?? '').slice(0, 500)}`)
  }
  return { getWorkerJobs, getWorkerJobDetail, respondToJobOffer, updateJobExecutionStep, reportWorkerIssue }
}
export const { getWorkerJobs, getWorkerJobDetail, respondToJobOffer, updateJobExecutionStep, reportWorkerIssue } = createWorkerJobs()
