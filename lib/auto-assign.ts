/**
 * lib/auto-assign.ts — Pure auto-assignment algorithm.
 *
 * NO server imports. No 'use server'. Safe to import in any client component.
 *
 * BUSINESS RULES (hard-coded):
 *   - Tier match is MANDATORY: vip → vip only, standard → standard only
 *   - Dedicated package workers are highest priority (+100 pts)
 *   - If no worker is available → returns { workerId: null }
 *   - Daily cap = 12 hours (matches assignWorkerDetailAction)
 *
 * Unit test cases (run in browser devtools):
 *
 * // Case 1: VIP booking should NOT get a standard worker
 * autoAssignWorker(
 *   { id: 'b1', booking_number: 'MA-001', service_date: '2026-03-30', shift: 'morning',
 *     package_id: null, service: { tier: 'vip', duration_hours: 3 },
 *     customer: { township: 'Hlaing' }, assignments: [] },
 *   [{ id: 'w1', name: 'Ma Aye', tier: 'standard', township: 'Hlaing', branch: 'yangon' }],
 *   [], new Map(), []
 * ) // → { workerId: null, reason: 'No vip tier worker available' }
 *
 * // Case 2: Township match gives +30pts
 * autoAssignWorker(
 *   { ..., service: { tier: 'standard', duration_hours: 3 }, customer: { township: 'Hlaing' }, ... },
 *   [
 *     { id: 'w1', name: 'Ma A', tier: 'standard', township: 'Hlaing', branch: 'yangon' },
 *     { id: 'w2', name: 'Ma B', tier: 'standard', township: 'Tamwe', branch: 'yangon' },
 *   ],
 *   [], new Map(), []
 * ) // → Ma A wins (township match +30 over Ma B)
 *
 * // Case 3: Dedicated worker gets +100pts bonus
 * autoAssignWorker(
 *   { ..., package_id: 'pkg1', service: { tier: 'vip', duration_hours: 3 }, ... },
 *   [
 *     { id: 'w1', name: 'VIP A', tier: 'vip', township: null, branch: 'yangon' },
 *     { id: 'w2', name: 'VIP B', tier: 'vip', township: null, branch: 'yangon' },
 *   ],
 *   [], new Map(), ['w1']
 * ) // → w1 wins (dedicated worker +100pts)
 */

// ── Types ─────────────────────────────────────────────────────────────────────

/** Minimum booking fields required by the algorithm. Compatible with AssignmentBookingRow. */
export interface AssignableBooking {
  id: string
  booking_number: string
  service_date: string
  shift: string
  package_id: string | null
  service: { tier: string; duration_hours: number } | null
  customer: { township: string | null } | null
  assignments: Array<{ worker_id: string; assignment_status: string }>
}

/** Minimum worker fields required by the algorithm. Compatible with ActiveWorker. */
export interface AssignableWorker {
  id: string
  name: string
  tier: string
  township: string | null
  branch: string | null
}

export interface AutoAssignBreakdown {
  label: string
  points: number
}

export interface AutoAssignResult {
  workerId: string | null
  workerName: string | null
  score: number
  reason: string
  breakdown: AutoAssignBreakdown[]
}

// ── Constants ─────────────────────────────────────────────────────────────────

const MAX_DAILY_HOURS = 12 // must match assignWorkerDetailAction in actions.ts

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Build a map of workerId → bookingIds from the assignment arrays on each booking.
 * Rejected assignments are excluded.
 */
export function buildAssignmentMap(
  bookings: AssignableBooking[],
): Map<string, string[]> {
  const map = new Map<string, string[]>()
  for (const b of bookings) {
    for (const a of b.assignments) {
      if (a.assignment_status === 'rejected') continue
      const list = map.get(a.worker_id) ?? []
      list.push(b.id)
      map.set(a.worker_id, list)
    }
  }
  return map
}

// ── Core algorithm ────────────────────────────────────────────────────────────

/**
 * autoAssignWorker — Pick the best available worker for a single booking.
 *
 * @param booking           The booking to assign
 * @param workers           All active workers (any tier, any branch)
 * @param dateBookings      All bookings on the same service_date (for capacity calc)
 * @param existingAssignments  workerId → bookingId[] map (may include simulated future ones)
 * @param dedicatedWorkerIds  Worker IDs that are dedicated to this booking's package
 * @returns AutoAssignResult — workerId=null means no suitable worker found
 */
export function autoAssignWorker(
  booking: AssignableBooking,
  workers: AssignableWorker[],
  dateBookings: AssignableBooking[],
  existingAssignments: Map<string, string[]>,
  dedicatedWorkerIds: string[],
): AutoAssignResult {
  const bookingTier = booking.service?.tier ?? 'standard'
  const bookingDuration = Number(booking.service?.duration_hours ?? 3) || 3

  // ── STEP 1: Tier filter (MANDATORY) ──────────────────────────────────────────
  const tierFiltered = workers.filter((w) => w.tier === bookingTier)
  if (tierFiltered.length === 0) {
    return {
      workerId: null,
      workerName: null,
      score: 0,
      reason: `No ${bookingTier === 'vip' ? 'VIP' : 'Normal'} tier worker available`,
      breakdown: [],
    }
  }

  // ── STEP 2: Capacity filter ───────────────────────────────────────────────────
  type WorkerWithCapacity = AssignableWorker & {
    usedHours: number
    remaining: number
    canFit: boolean
  }

  const withCapacity: WorkerWithCapacity[] = tierFiltered.map((w) => {
    const workerBookingIds = existingAssignments.get(w.id) ?? []
    const usedHours = workerBookingIds.reduce((sum, bId) => {
      const b = dateBookings.find((x) => x.id === bId)
      return sum + (Number(b?.service?.duration_hours ?? 0) || 0)
    }, 0)
    const remaining = Math.max(0, MAX_DAILY_HOURS - usedHours)
    return { ...w, usedHours, remaining, canFit: remaining >= bookingDuration }
  })

  const available = withCapacity.filter((w) => w.canFit)
  if (available.length === 0) {
    return {
      workerId: null,
      workerName: null,
      score: 0,
      reason: 'All workers full for this date',
      breakdown: [],
    }
  }

  // ── STEP 2.5: Exclude workers already assigned to same shift ──────────────────
  const availableForShift = available.filter((w) => {
    const workerBookingIds = existingAssignments.get(w.id) ?? []
    const hasConflict = workerBookingIds.some((bId) => {
      const existingBooking = dateBookings.find((x) => x.id === bId)
      return existingBooking?.shift === booking.shift
    })
    return !hasConflict
  })

  if (availableForShift.length === 0) {
    return {
      workerId: null,
      workerName: null,
      score: 0,
      reason: 'No worker available for this shift',
      breakdown: [],
    }
  }

  // ── STEP 3: Score ─────────────────────────────────────────────────────────────
  type ScoredWorker = WorkerWithCapacity & {
    score: number
    breakdown: AutoAssignBreakdown[]
  }

  const scored: ScoredWorker[] = availableForShift.map((w) => {
    const breakdown: AutoAssignBreakdown[] = []
    let score = 0

    // Dedicated worker bonus — only for prepaid bookings
    if (booking.package_id && dedicatedWorkerIds.includes(w.id)) {
      score += 100
      breakdown.push({ label: 'Dedicated worker', points: 100 })
    }

    // Township match — only when both customer and worker have township
    const customerTownship = booking.customer?.township
    if (
      customerTownship &&
      w.township &&
      customerTownship.toLowerCase() === w.township.toLowerCase()
    ) {
      score += 30
      breakdown.push({ label: `Township match (${w.township})`, points: 30 })
    }

    // Workload bonus — more remaining hours = higher score (prefer less busy)
    score += w.remaining
    breakdown.push({ label: `${w.remaining}hr free`, points: w.remaining })

    return { ...w, score, breakdown }
  })

  // ── STEP 4: Sort and select winner ────────────────────────────────────────────
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    return a.usedHours - b.usedHours // tie-break: fewer used hours
  })

  const winner = scored[0]
  return {
    workerId: winner.id,
    workerName: winner.name,
    score: winner.score,
    reason: winner.breakdown.map((bd) => bd.label).join(', ') || 'Best available',
    breakdown: winner.breakdown,
  }
}

// ── Batch algorithm ───────────────────────────────────────────────────────────

/**
 * autoAssignAll — Run autoAssignWorker for every unassigned booking in priority order.
 *
 * Simulates capacity changes between iterations so earlier bookings don't "steal"
 * workers from later ones without accounting for capacity impact.
 *
 * Priority order: morning shift first, then noon. Within each shift, booking order.
 *
 * @param unassignedBookings  Bookings with no accepted/offered assignment
 * @param workers             All active workers
 * @param allDateBookings     All bookings on the date (for capacity context)
 * @param currentAssignments  Current workerId → bookingId[] map
 * @param packageWorkers      { package_id, worker_id }[] for dedicated worker lookup
 * @returns Map of bookingId → AutoAssignResult
 */
export function autoAssignAll(
  unassignedBookings: AssignableBooking[],
  workers: AssignableWorker[],
  allDateBookings: AssignableBooking[],
  currentAssignments: Map<string, string[]>,
  packageWorkers: { package_id: string; worker_id: string }[],
): Map<string, AutoAssignResult> {
  const results = new Map<string, AutoAssignResult>()

  // Clone the assignments map for simulation (original stays unchanged)
  const simulated = new Map<string, string[]>()
  currentAssignments.forEach((v, k) => simulated.set(k, [...v]))

  // Sort: morning first → noon second (predictable order)
  const sorted = [...unassignedBookings].sort((a, b) => {
    if (a.shift === 'morning' && b.shift !== 'morning') return -1
    if (a.shift !== 'morning' && b.shift === 'morning') return 1
    return 0
  })

  for (const booking of sorted) {
    const dedicatedIds = booking.package_id
      ? packageWorkers
          .filter((pw) => pw.package_id === booking.package_id)
          .map((pw) => pw.worker_id)
      : []

    const result = autoAssignWorker(
      booking,
      workers,
      allDateBookings,
      simulated,
      dedicatedIds,
    )
    results.set(booking.id, result)

    // Simulate capacity: register this assignment so subsequent bookings see the impact
    if (result.workerId) {
      const existing = simulated.get(result.workerId) ?? []
      simulated.set(result.workerId, [...existing, booking.id])
    }
  }

  return results
}
