'use client'

import { useState } from 'react'
import { AlreadySubmittedState, SuccessState } from './StatePages'

type FeedbackError =
  | 'already_submitted'
  | 'rate_limited'
  | 'token_not_found'
  | 'network_error'
  | string
  | null

interface Props {
  token: string
  bookingNumber: string
  serviceDate: string
  shift: string
  workerName: string
}

export default function FeedbackForm(props: Props) {
  const [rating, setRating] = useState<number>(0)
  const [comment, setComment] = useState<string>('')
  const [honeypot, setHoneypot] = useState<string>('')  // Bot trap
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState<FeedbackError>(null)
  
  const canSubmit = rating > 0 && !submitting
  const charCount = comment.length
  const charCountColor = charCount > 450 ? '#DC2626' : '#9CA3AF'
  
  async function handleSubmit() {
    if (!canSubmit) return
    setSubmitting(true)
    setError(null)
    
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: props.token,
          rating,
          comment: comment.trim() || undefined,
          honeypot
        })
      })
      
      const data = await res.json()

      if (!res.ok) {
        const errCode = typeof data?.error === 'string' ? data.error : 'submit_failed'
        setError(errCode)
        setSubmitting(false)
        return
      }

      setSubmitted(true)
    } catch (e) {
      setError('network_error')
      setSubmitting(false)
    }
  }

  if (submitted) return <SuccessState />
  if (error === 'already_submitted') return <AlreadySubmittedState />
  
  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '24px',
      background: '#FAFAF9'
    }}>
      <div style={{
        maxWidth: '480px',
        width: '100%',
        background: 'white',
        borderRadius: '12px',
        padding: '32px 24px'
      }}>
        {/* Brand header */}
        <div style={{ fontSize: '14px', color: '#6B7280', marginBottom: '4px' }}>
          မြန်အံ့ · Since 2017
        </div>
        <div style={{ borderTop: '1px solid #E5E7EB', margin: '12px 0 24px' }} />
        
        {/* Booking info */}
        <div style={{ marginBottom: '24px', fontSize: '14px' }}>
          <div><strong>Order #{props.bookingNumber}</strong></div>
          <div style={{ color: '#6B7280', marginTop: '4px' }}>
            Service: {props.serviceDate}
          </div>
          <div style={{ color: '#6B7280' }}>
            Worker: {props.workerName}
          </div>
        </div>
        
        <div style={{ borderTop: '1px solid #E5E7EB', marginBottom: '24px' }} />
        
        {/* Rating prompt */}
        <p style={{ marginBottom: '16px', fontWeight: 500 }}>
          ဝန်ဆောင်မှုကို<br/>
          ဘယ်လောက်ပေးချင်ပါသလဲ?
        </p>
        
        {/* Star selector */}
        <div style={{ display: 'flex', gap: '12px', marginBottom: '32px' }}>
          {[1, 2, 3, 4, 5].map(n => (
            <button
              key={n}
              type="button"
              onClick={() => setRating(n)}
              style={{
                width: '56px',
                height: '56px',
                fontSize: '32px',
                background: 'transparent',
                border: rating >= n ? 'none' : '1px solid #D1D5DB',
                borderRadius: '8px',
                cursor: 'pointer',
                color: rating >= n ? '#F59E0B' : '#D1D5DB',
                transition: 'all 0.15s'
              }}
              aria-label={`${n} star`}
            >
              {rating >= n ? '★' : '☆'}
            </button>
          ))}
        </div>
        
        {/* Comment textarea */}
        <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: 500 }}>
          Comment (လို့သလောက် ဖြည့်ပါ)
        </label>
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value.slice(0, 500))}
          rows={4}
          maxLength={500}
          style={{
            width: '100%',
            padding: '12px',
            fontSize: '16px',
            border: '1px solid #D1D5DB',
            borderRadius: '8px',
            resize: 'vertical',
            fontFamily: 'inherit'
          }}
        />
        <div style={{ 
          fontSize: '12px', 
          color: charCountColor, 
          textAlign: 'right',
          marginTop: '4px',
          marginBottom: '24px'
        }}>
          {charCount}/500
        </div>
        
        {/* Honeypot — invisible bot trap */}
        <input
          type="text"
          name="website"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
          style={{ position: 'absolute', left: '-9999px' }}
          tabIndex={-1}
          autoComplete="off"
        />
        
        {/* Helper text when disabled */}
        {!canSubmit && rating === 0 && (
          <div style={{ fontSize: '13px', color: '#9CA3AF', marginBottom: '12px', textAlign: 'center' }}>
            ★ ပေးပြီးမှ submit လုပ်နိုင်ပါမည်
          </div>
        )}
        
        {/* Submit button */}
        <button
          type="button"
          onClick={handleSubmit}
          disabled={!canSubmit}
          style={{
            width: '100%',
            padding: '14px',
            fontSize: '16px',
            fontWeight: 500,
            background: canSubmit ? '#000000' : '#E5E7EB',
            color: canSubmit ? 'white' : '#9CA3AF',
            border: 'none',
            borderRadius: '8px',
            cursor: canSubmit ? 'pointer' : 'not-allowed'
          }}
        >
          {submitting ? 'Submitting...' : 'Submit'}
        </button>
        
        {/* Error display */}
        {error && (
          <div style={{
            marginTop: '16px',
            padding: '12px',
            background: '#FEF2F2',
            border: '1px solid #FCA5A5',
            borderRadius: '8px',
            color: '#991B1B',
            fontSize: '14px'
          }}>
            {error === 'rate_limited'
              ? 'ခဏစောင့်ပြီး ထပ်ကြိုးစားပါ။'
              : error === 'token_not_found'
              ? 'ဤ link သက်တမ်းကုန်ဆုံးပါပြီ။'
              : '⚠ Submit မ ဖြစ်ခဲ့ပါ — Internet check ပြီး ပြန်ကြိုးစားပါ'}
          </div>
        )}
      </div>
    </div>
  )
}
