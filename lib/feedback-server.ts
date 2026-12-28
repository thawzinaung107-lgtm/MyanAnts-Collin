import { supabaseAdmin } from '@/lib/supabase'

export type UnifiedFeedbackSource = 'feedback' | 'order_feedback' | 'worker_feedback'

export interface UnifiedFeedbackRecord {
  id: string
  booking_id: string | null
  order_number: string | null
  worker_id: string | null
  rating: number
  comment: string | null
  tags: string[]
  source: UnifiedFeedbackSource
  channel?: string | null
  submitted_at: string
  notes?: string | null
}

const sourcePriority: Record<UnifiedFeedbackSource, number> = {
  worker_feedback: 1,
  feedback: 2,
  order_feedback: 3,
}

function chooseRecord(map: Map<string, UnifiedFeedbackRecord>, record: UnifiedFeedbackRecord) {
  const key = record.booking_id ? `booking:${record.booking_id}` : `order:${record.order_number ?? record.id}`
  const existing = map.get(key)
  if (!existing || sourcePriority[record.source] > sourcePriority[existing.source]) map.set(key, record)
}

async function getRows(table: string, select: string, filter?: (query: any) => any): Promise<any[]> {
  try {
    let query = supabaseAdmin.from(table).select(select)
    if (filter) query = filter(query)
    const { data, error } = await query
    if (error || !data) return []
    return data
  } catch {
    return []
  }
}

export async function getUnifiedFeedbackRecords(workerId?: string): Promise<UnifiedFeedbackRecord[]> {
  const assignments = await getRows('booking_assignments', 'booking_id, worker_id, is_lead', (query) =>
    workerId ? query.eq('worker_id', workerId) : query,
  )
  const assignmentWorker = new Map<string, string>()
  const bookingIds = new Set<string>()
  for (const row of assignments) {
    if (row?.booking_id) {
      bookingIds.add(String(row.booking_id))
      if (row?.is_lead || !assignmentWorker.has(String(row.booking_id))) assignmentWorker.set(String(row.booking_id), String(row.worker_id ?? ''))
    }
  }
  const bookings = bookingIds.size
    ? await getRows('bookings', 'id, booking_number', (query) => query.in('id', Array.from(bookingIds)))
    : []
  const bookingById = new Map(bookings.map((row) => [String(row?.id ?? ''), row]))
  const bookingByNumber = new Map(bookings.map((row) => [String(row?.booking_number ?? ''), row]))

  const [legacyRows, orderRows, workerRows] = await Promise.all([
    workerId && bookingByNumber.size === 0 ? Promise.resolve([]) : getRows('feedback', 'id, order_number, rating, comment, worker_name, tags, submitted_at', (query) => {
      const scoped = workerId ? query.in('order_number', Array.from(bookingByNumber.keys())) : query
      return scoped.order('submitted_at', { ascending: false })
    }),
    getRows('order_feedback', 'id, booking_id, worker_id, rating, comment, submitted_at, source', (query) => workerId ? query.eq('worker_id', workerId).order('submitted_at', { ascending: false }) : query.order('submitted_at', { ascending: false })),
    getRows('worker_feedback', 'id, booking_id, worker_id, rating, notes, created_at', (query) => workerId ? query.eq('worker_id', workerId).order('created_at', { ascending: false }) : query.order('created_at', { ascending: false })),
  ])
  const records = new Map<string, UnifiedFeedbackRecord>()
  for (const row of orderRows) {
    chooseRecord(records, {
      id: String(row?.id ?? ''), booking_id: row?.booking_id ? String(row.booking_id) : null,
      order_number: bookingById.get(String(row?.booking_id ?? ''))?.booking_number ?? null,
      worker_id: row?.worker_id ? String(row.worker_id) : null, rating: Number(row?.rating ?? 0),
      comment: row?.comment ? String(row.comment) : null, tags: [], source: 'order_feedback', channel: row?.source ?? null,
      submitted_at: String(row?.submitted_at ?? ''),
    })
  }
  for (const row of workerRows) {
    chooseRecord(records, {
      id: String(row?.id ?? ''), booking_id: row?.booking_id ? String(row.booking_id) : null,
      order_number: bookingById.get(String(row?.booking_id ?? ''))?.booking_number ?? null,
      worker_id: row?.worker_id ? String(row.worker_id) : null, rating: Number(row?.rating ?? 0),
      comment: row?.notes ? String(row.notes) : null, notes: row?.notes ? String(row.notes) : null,
      tags: [], source: 'worker_feedback', submitted_at: String(row?.created_at ?? ''),
    })
  }
  for (const row of legacyRows) {
    const booking = bookingByNumber.get(String(row?.order_number ?? ''))
    const bookingId = booking?.id ? String(booking.id) : null
    const resolvedWorkerId = bookingId ? assignmentWorker.get(bookingId) ?? null : null
    if (workerId && resolvedWorkerId !== workerId) continue
    chooseRecord(records, {
      id: String(row?.id ?? ''), booking_id: bookingId, order_number: row?.order_number ? String(row.order_number) : null,
      worker_id: resolvedWorkerId, rating: Number(row?.rating ?? 0), comment: row?.comment ? String(row.comment) : null,
      tags: Array.isArray(row?.tags) ? row.tags.map((tag: unknown) => String(tag)) : [], source: 'feedback',
      submitted_at: String(row?.submitted_at ?? ''),
    })
  }
  return Array.from(records.values()).sort((a, b) => new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime())
}

/** Rebuild the worker rating from one booking-level record per feedback source group. */
export async function recalculateWorkerAvgRating(workerId: string): Promise<void> {
  try {
    if (!workerId) return
    const records = await getUnifiedFeedbackRecords(workerId)
    const ratings = records.filter((row) => row.worker_id === workerId && Number.isFinite(row.rating) && row.rating >= 1 && row.rating <= 5)
    const avgRating = ratings.length ? Number((ratings.reduce((sum, row) => sum + row.rating, 0) / ratings.length).toFixed(2)) : null
    const { error } = await supabaseAdmin.from('workers').update({ avg_rating: avgRating, total_feedback_count: ratings.length }).eq('id', workerId)
    if (error) return
  } catch {
    // Feedback submission must remain successful if the aggregate update cannot run.
  }
}
