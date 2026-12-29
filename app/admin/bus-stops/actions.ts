'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/supabase-auth'
import { supabaseAdmin } from '@/lib/supabase'
import { TOWNSHIPS } from '@/lib/townships'
import type { Branch } from '@/lib/bus-stops'

export async function saveBusStop(form: FormData) {
  await requireAdmin()
  const id = String(form.get('id') || '')
  const branch = String(form.get('branch')) as Branch
  const township = String(form.get('township') || '')
  const name_my = String(form.get('name_my') || '').trim()
  const name_en = String(form.get('name_en') || '').trim() || null
  const latText = String(form.get('lat') || '').trim(), lngText = String(form.get('lng') || '').trim(), sortText = String(form.get('sort_order') || '').trim()
  const lat = Number(latText), lng = Number(lngText), sort_order = Number(sortText)
  if (!TOWNSHIPS[branch]?.includes(township) || !name_my || !latText || !lngText || !sortText || !Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180 || !Number.isSafeInteger(sort_order) || sort_order < -2147483648 || sort_order > 2147483647) throw new Error('Invalid bus stop details')
  const values = { branch, township, name_my, name_en, lat, lng, sort_order, is_featured: form.get('is_featured') === 'on', is_active: form.get('is_active') === 'on', updated_at: new Date().toISOString() }
  const { error } = id ? await supabaseAdmin.from('bus_stops').update(values).eq('id', id) : await supabaseAdmin.from('bus_stops').insert({ ...values, source: 'admin' })
  if (error) throw new Error(error.message)
  revalidatePath('/admin/bus-stops')
}

export async function deleteBusStop(id: string) {
  await requireAdmin()
  const { data, error } = await supabaseAdmin.from('bus_stops').delete().eq('id', id).eq('source', 'admin').select('id')
  if (error) throw new Error(error.message)
  if (!data?.length) throw new Error('Custom stop not found')
  revalidatePath('/admin/bus-stops')
}
