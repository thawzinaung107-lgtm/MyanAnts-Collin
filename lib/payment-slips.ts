import { supabaseAdmin } from '@/lib/supabase'

export const SLIP_BUCKET = 'payment-slips'

type StoredSlip = { id: string; payment_slip_path?: string | null }
export type SlipPreview = { slipUrl?: string | null; slipUnavailable?: boolean }

/** Only sign stored paths belonging to the row. Never accept a path from a client. */
export async function withSlipPreviews<T extends StoredSlip>(rows: T[]) {
  const paths = rows.flatMap(row => {
    const path = row?.payment_slip_path
    if (!path || path.split('/')[0] !== row?.id || !/^[\w-]+\/[\da-f-]{36}\.jpg$/i.test(path)) return []
    return [path]
  })
  const urls = new Map<string, string>()
  const batches = Array.from({ length: Math.ceil(paths.length / 100) }, (_, index) =>
    paths.slice(index * 100, index * 100 + 100)
  )
  const signedBatches = await Promise.all(batches.map(async (batch) => {
    try {
      const { data, error } = await supabaseAdmin.storage.from(SLIP_BUCKET)
        .createSignedUrls(batch, 600)
      if (error) throw error
      return data ?? []
    } catch {
      console.error('[Admin] Payment slip previews unavailable')
      return []
    }
  }))
  for (const batch of signedBatches) {
    for (const item of batch) {
      if (!item?.error && item?.path && item?.signedUrl) urls.set(item.path, item.signedUrl)
    }
  }
  return rows.map(({ payment_slip_path: path, ...row }) => {
    const slipUrl = path && path.split('/')[0] === row?.id ? urls.get(path) : null
    return { ...row, slipUrl: slipUrl ?? null, slipUnavailable: Boolean(path && !slipUrl) }
  })
}
