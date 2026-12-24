import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseDependencies, processTelegramUpdate, verifyTelegramSecret } from '@/lib/telegram-webhook'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  const secret = req.headers.get('x-telegram-bot-api-secret-token')
  if (!verifyTelegramSecret(secret, process.env.TELEGRAM_WEBHOOK_SECRET)) {
    return NextResponse.json({ error: 'Invalid secret' }, { status: 401 })
  }

  let update
  try {
    update = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  try {
    const result = await processTelegramUpdate(update, createSupabaseDependencies())
    return NextResponse.json(result.body, { status: result.status })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    try {
      const { supabaseAdmin } = await import('@/lib/supabase')
      await supabaseAdmin.from('webhook_error_log').insert({
        error_message: message,
        error_stack: error instanceof Error ? error.stack : null,
        event_data: { stage: 'telegram_webhook' },
      })
    } catch (logError) {
      console.error('[Telegram] Failed to write webhook error log:', logError)
    }
    return NextResponse.json({ status: 'error' }, { status: 500 })
  }
}
