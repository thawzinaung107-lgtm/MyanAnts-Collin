import { supabaseAdmin } from '@/lib/supabase'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { data: addresses } = await supabaseAdmin.from('customer_addresses').select('*')
  const { data: customers } = await supabaseAdmin.from('customers').select('id, name, phone').limit(5)
  return NextResponse.json({ addresses, customers })
}
