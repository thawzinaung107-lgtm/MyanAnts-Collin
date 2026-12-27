import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { isValidTokenFormat } from '@/lib/feedback-token'
import { recalculateWorkerAvgRating } from '@/lib/feedback-server'

// Simple in-memory rate limit (MVP — Vercel KV future)
const ipAttempts = new Map<string, { count: number; resetAt: number }>()
const RATE_LIMIT_PER_HOUR = 10
const RATE_WINDOW_MS = 60 * 60 * 1000

function checkRateLimit(ip: string): boolean {
  const now = Date.now()
  const record = ipAttempts.get(ip)
  
  if (!record || record.resetAt < now) {
    ipAttempts.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS })
    return true
  }
  
  if (record.count >= RATE_LIMIT_PER_HOUR) return false
  
  record.count += 1
  return true
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { token, rating, comment, honeypot } = body
    
    // Honeypot check (bot detection)
    if (honeypot && honeypot.length > 0) {
      return NextResponse.json({ error: 'invalid_input' }, { status: 400 })
    }
    
    // Token format validation
    if (!isValidTokenFormat(token)) {
      return NextResponse.json({ error: 'invalid_input' }, { status: 400 })
    }
    
    // Rating validation
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return NextResponse.json({ 
        error: 'invalid_input', 
        detail: 'rating must be 1-5' 
      }, { status: 400 })
    }
    
    // Comment validation
    const cleanComment = typeof comment === 'string' 
      ? comment.trim().slice(0, 500) 
      : null
    
    // Rate limit
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
    if (!checkRateLimit(ip)) {
      return NextResponse.json({ error: 'rate_limited' }, { status: 429 })
    }
    
    // Lookup booking
    const { data: booking, error: lookupError } = await supabaseAdmin
      .from('bookings')
      .select(`
        id, status, feedback_received_at,
        assignments:booking_assignments(is_lead, worker_id)
      `)
      .eq('feedback_link_token', token)
      .maybeSingle()
    
    if (lookupError || !booking) {
      return NextResponse.json({ error: 'token_not_found' }, { status: 404 })
    }
    
    if (booking.status !== 'completed') {
      return NextResponse.json({ error: 'booking_not_completed' }, { status: 410 })
    }
    
    if (booking.feedback_received_at) {
      return NextResponse.json({ error: 'already_submitted' }, { status: 409 })
    }
    
    // Get lead worker
    const lead = (booking.assignments as any[])?.find(a => a.is_lead === true)
    if (!lead) {
      return NextResponse.json({ 
        error: 'server_error', 
        detail: 'no lead worker' 
      }, { status: 500 })
    }
    
    // Insert feedback
    const userAgent = req.headers.get('user-agent') ?? null
    const { error: insertError } = await supabaseAdmin
      .from('order_feedback')
      .insert({
        booking_id: booking.id,
        worker_id: lead.worker_id,
        rating,
        comment: cleanComment,
        source: 'self_service',
        ip_address: ip,
        user_agent: userAgent
      })
    
    if (insertError) {
      // UNIQUE constraint hit = duplicate submission race
      if (insertError.code === '23505') {
        return NextResponse.json({ error: 'already_submitted' }, { status: 409 })
      }
      return NextResponse.json({ error: 'server_error' }, { status: 500 })
    }

    await recalculateWorkerAvgRating(String(lead.worker_id))
    
    return NextResponse.json({ success: true })
  } catch (e) {
    return NextResponse.json({ error: 'server_error' }, { status: 500 })
  }
}
