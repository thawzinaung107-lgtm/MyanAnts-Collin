import { supabaseRead } from '@/lib/supabase'
import NewBookingForm from './NewBookingForm'
import type { Addon, Service } from '@/types/database'

export const dynamic = 'force-dynamic'

export default async function NewBookingPage({
  searchParams,
}: {
  searchParams: { phone?: string; packageId?: string }
}) {
  const [sv, ad] = await Promise.all([
    supabaseRead
      .from('services')
      .select('*')
      .eq('is_active', true)
      .order('duration_hours', { ascending: true })
      .order('tier', { ascending: true }),
    supabaseRead.from('addons').select('*').order('price', { ascending: true }),
  ])

  if (sv.error) console.error('new-booking services:', sv.error.message)
  if (ad.error) console.error('new-booking addons:', ad.error.message)

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <h1 className="text-xl font-bold text-zinc-900 mb-1">New booking</h1>
      <p className="text-sm text-zinc-500 mb-6">ဖုန်းနံပါတ် ရိုက်ပြီး customer ရှာဖွေနိုင်ပါသည်</p>
      <NewBookingForm
        services={(sv.data ?? []) as Service[]}
        addons={(ad.data ?? []) as Addon[]}
        initialPhone={searchParams.phone ?? ''}
        initialPackageId={searchParams.packageId ?? null}
      />
    </div>
  )
}
