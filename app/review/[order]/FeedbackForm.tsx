'use client'

import { useState } from 'react'
import { submitFeedback } from './actions'

interface Props {
  orderNumber: string
  workerName: string
  alreadySubmitted: boolean
}

const TAGS = [
  'ဖော်ရွေမှု',
  'အချိန်တိကျမှု',
  'ကျွမ်းကျင်မှု',
  'ရိုးသားမှု',
  'တာဝန်သိမှု',
]

const RATING_LABELS: Record<number, string> = {
  0: '★ တစ်ခု နှိပ်ပါ',
  1: 'စိတ်မကျေနပ်',
  2: 'တိုးတက်ဖွယ် ရှိ',
  3: 'ကောင်းပါတယ်',
  4: 'အရမ်းကောင်း',
  5: 'အကောင်းဆုံး',
}

export function FeedbackForm({
  orderNumber,
  workerName,
  alreadySubmitted: initialSubmitted,
}: Props) {
  const [rating, setRating] = useState(0)
  const [selectedTags, setSelectedTags] = useState<Set<string>>(new Set())
  const [comment, setComment] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(initialSubmitted)
  const [error, setError] = useState<string | null>(null)

  if (submitted) {
    return (
      <div className="text-center py-16 px-4">
        <div className="text-6xl mb-6">🙏</div>
        <h2 className="text-xl font-semibold mb-3 text-gray-900">
          ကျေးဇူးတင်ပါတယ်ရှင့်
        </h2>
        <p className="text-sm text-gray-500 leading-relaxed">
          ဝန်ဆောင်မှု တိုးတက်အောင်
          <br />
          ကြိုးစားသွားပါမယ်
        </p>
      </div>
    )
  }

  const toggleTag = (tag: string) => {
    setSelectedTags(prev => {
      const next = new Set(prev)
      if (next.has(tag)) next.delete(tag)
      else next.add(tag)
      return next
    })
  }

  const handleSubmit = async () => {
    if (rating === 0) {
      setError('★ ပေးပါ')
      return
    }
    setError(null)
    setSubmitting(true)

    const result = await submitFeedback({
      order_number: orderNumber,
      rating,
      comment,
      worker_name: workerName,
      tags: Array.from(selectedTags),
    })

    if (result.success) {
      setSubmitted(true)
    } else {
      setError(result.error || 'အမှားရှိပါတယ်')
      setSubmitting(false)
    }
  }

  const question = workerName
    ? `အကူ ${workerName} က ဘယ်လိုလဲ?`
    : 'ဝန်ဆောင်မှု ဘယ်လို ခံစားရလဲ?'

  return (
    <div className="space-y-8">
      <div className="text-center">
        <p className="text-base font-medium text-gray-900 leading-relaxed">
          {question}
        </p>
      </div>

      {/* Star rating */}
      <div className="flex justify-center items-center gap-3">
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = rating >= star
          return (
            <button
              key={star}
              type="button"
              onClick={() => setRating(star)}
              className={`w-16 h-16 flex items-center justify-center rounded-2xl transition-all duration-150 active:scale-90 ${
                filled ? 'text-yellow-400' : 'text-gray-200'
              }`}
              aria-label={`${star} stars`}
            >
              <svg viewBox="0 0 24 24" fill="currentColor" className="w-12 h-12">
                <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
              </svg>
            </button>
          )
        })}
      </div>

      <div className="text-center min-h-[24px]">
        <p className={`text-sm font-medium ${
          rating === 0 ? 'text-gray-400' : 'text-yellow-600'
        }`}>
          {RATING_LABELS[rating]}
        </p>
      </div>

      {/* Divider */}
      <div className="border-t border-gray-100" />

      {/* Tag multi-select */}
      <div className="space-y-3">
        <label className="text-xs text-gray-500 block text-center">
          ဘယ် အချက်က သိသာလဲ? (များအ​သ​ွား select လုပ်နိုင်)
        </label>
        <div className="flex flex-wrap justify-center gap-2">
          {TAGS.map(tag => {
            const selected = selectedTags.has(tag)
            return (
              <button
                key={tag}
                type="button"
                onClick={() => toggleTag(tag)}
                className={`px-4 py-2 rounded-full text-sm font-medium transition-all active:scale-95 ${
                  selected
                    ? 'bg-black text-white'
                    : 'bg-gray-50 text-gray-600 border border-gray-200'
                }`}
              >
                {tag}
              </button>
            )
          })}
        </div>
      </div>

      {/* Divider */}
      <div className="border-t border-gray-100" />

      {/* Comment */}
      <div className="space-y-2">
        <label className="text-xs text-gray-500">
          မှတ်ချက် ထပ်ပြောချင်ပါက
        </label>
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="..."
          rows={3}
          className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm leading-relaxed focus:border-gray-400 focus:outline-none resize-none"
        />
      </div>

      {error && (
        <p className="text-sm text-red-600 text-center">{error}</p>
      )}

      <button
        onClick={handleSubmit}
        disabled={submitting || rating === 0}
        className={`w-full rounded-xl py-4 font-semibold text-base transition-all ${
          rating === 0
            ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
            : 'bg-black text-white active:scale-[0.98] hover:bg-gray-800'
        }`}
      >
        {submitting ? 'သိမ်းနေပါတယ်...' : 'Submit'}
      </button>

      <p className="text-xs text-gray-400 text-center">
        10 စက္ကန့် ကြာပါတယ်
      </p>
    </div>
  )
}
