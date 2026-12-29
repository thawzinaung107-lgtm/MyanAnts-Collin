'use client'

import { useEffect, useRef, useState } from 'react'
import type { Map as LeafletMap, Marker } from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Branch } from '@/lib/bus-stops'

type Point = [number, number]
type Stop = { id: string; name_my: string; name_en: string | null; distance_m: number }
type Props = { sessionId: string; branch: Branch; township: string; center: Point; zoom: number }

export default function PinMap({ sessionId, branch, township, center, zoom }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const leaflet = useRef<{ map: LeafletMap; marker: Marker } | null>(null)
  const [coords, setCoords] = useState(center)
  const [hint, setHint] = useState<{ coords: Point; stop: Stop } | null>(null)
  const [message, setMessage] = useState('')
  const [ready, setReady] = useState(false)
  const [locating, setLocating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const stop = hint?.coords === coords ? hint.stop : null

  useEffect(() => {
    if (confirmed) return
    let disposed = false
    import('leaflet').then(L => {
      if (disposed || !container.current) return
      const map = L.map(container.current).setView(center, zoom)
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
      }).addTo(map)
      const icon = L.divIcon({ className: 'text-4xl', html: '📍', iconSize: [40, 44], iconAnchor: [20, 42] })
      const marker = L.marker(center, { draggable: true, icon, title: 'ဝန်ဆောင်မှုယူမည့်နေရာ' }).addTo(map)
      const moved = () => {
        const { lat, lng } = marker.getLatLng()
        setCoords([lat, lng])
        setMessage('')
      }
      marker.on('dragend', moved)
      map.on('click', event => { marker.setLatLng(event.latlng); moved() })
      leaflet.current = { map, marker }
      setReady(true)
    }).catch(() => setMessage('မြေပုံဖွင့်မရသေးပါဘူးရှင်။ စာမျက်နှာကို ပြန်ဖွင့်ပေးပါနော်။'))
    return () => { disposed = true; leaflet.current?.map.remove(); leaflet.current = null }
  }, [center, zoom, confirmed])

  useEffect(() => {
    if (confirmed) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/location/nearby?lat=${coords[0]}&lng=${coords[1]}&branch=${branch}`,
          { signal: controller.signal, cache: 'no-store' })
        const result = response.ok ? await response.json() : null
        if (!controller.signal.aborted && result?.stop) setHint({ coords, stop: result.stop })
      } catch { /* The optional hint never blocks confirmation. */ }
    }, 250)
    return () => { clearTimeout(timer); controller.abort() }
  }, [coords, branch, confirmed])

  function locate() {
    const unavailable = () => {
      setLocating(false)
      setMessage('လက်ရှိနေရာကို ရှာမရပါဘူးရှင်။ မြေပုံပေါ်က နေရာကို နှိပ်ပြီး ရွေးပေးပါနော်။')
    }
    if (!navigator.geolocation) return unavailable()
    setLocating(true)
    navigator.geolocation.getCurrentPosition(({ coords: position }) => {
      const next: Point = [position.latitude, position.longitude]
      leaflet.current?.map.setView(next, 17)
      leaflet.current?.marker.setLatLng(next)
      setCoords(next)
      setMessage('')
      setLocating(false)
    }, unavailable, { enableHighAccuracy: true, timeout: 10000 })
  }

  async function confirm() {
    setSaving(true)
    setMessage('')
    try {
      const response = await fetch('/api/location/pin-confirm', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, lat: coords[0], lng: coords[1], busStopId: stop?.id }),
      })
      if (response.status === 409) return setMessage('လင့်ခ်ကို သုံးလို့မရတော့ပါဘူးရှင်။ Chat ထဲမှာ မှတ်တိုင်လေး ရိုက်ပို့ပေးပါနော်။')
      if (response.status === 400) return setMessage('မြန်မာနိုင်ငံအတွင်းက နေရာလေး ရွေးပေးပါရှင်။')
      if (!response.ok) throw new Error()
      if (!(await response.json()).notified) setMessage('Chat ထဲမှာ လိပ်စာလေး ဆက်ပို့ပေးပါရှင်။')
      setConfirmed(true)
    } catch {
      setMessage('တည်နေရာ သိမ်းမရသေးပါဘူးရှင်။ ပြန်စမ်းပေးပါနော်။')
    } finally { setSaving(false) }
  }

  if (confirmed) return <main role="status" className="mx-auto max-w-md px-5 py-20 text-center leading-8">
    <h1 className="text-xl font-semibold text-green-800">✅ တည်နေရာ မှတ်သားပြီးပါပြီ</h1>
    <p className="mt-4">Chat ထဲသို့ ပြန်သွားနိုင်ပါပြီရှင်။</p>{message && <p>{message}</p>}
  </main>

  return <main className="mx-auto max-w-lg space-y-3 p-4 text-zinc-900">
    <h1 className="text-xl font-semibold">ဝန်ဆောင်မှုယူမည့်နေရာ</h1>
    <p className="text-sm leading-6">{township || (branch === 'yangon' ? 'ရန်ကုန်' : 'မန္တလေး')} · မြေပုံပေါ်မှာ နှိပ်ရွေးပါ သို့မဟုတ် Pin ကို ဆွဲရွှေ့ပေးပါရှင်။</p>
    <div ref={container} aria-label="OpenStreetMap" className={`h-[48dvh] min-h-[240px] rounded-xl bg-zinc-100 ${saving ? 'pointer-events-none' : ''}`} />
    <button disabled={!ready || saving || locating} onClick={locate} className="w-full rounded-xl border bg-white p-3 disabled:opacity-60">
      {locating ? 'ရှာနေပါတယ်ရှင်…' : '📍 လက်ရှိနေရာ ရှာမည်'}
    </button>
    <p aria-live="polite" className="text-sm leading-6">{stop && <>အနီးဆုံးကားမှတ်တိုင်: <strong>{stop.name_my}</strong> {stop.name_en} · {stop.distance_m} m</>}</p>
    {message && <p role="alert" className="text-sm leading-6 text-red-700">{message}</p>}
    <button disabled={!ready || saving || locating} onClick={confirm} className="w-full rounded-xl bg-green-700 p-4 font-semibold text-white disabled:opacity-60">
      {saving ? 'သိမ်းနေပါတယ်ရှင်…' : '✅ ဒီနေရာကို အတည်ပြုမည်'}
    </button>
  </main>
}
