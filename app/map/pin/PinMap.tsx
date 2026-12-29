'use client'

import { useEffect, useRef, useState } from 'react'
import type { Map as LeafletMap, Marker } from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Branch, SearchStop } from '@/lib/bus-stops'
import { validMyanmarCoordinates } from '@/lib/location-coordinates'

type Point = [number, number]
type Stop = { id: string; name_my: string; name_en: string | null; distance_m: number }
type Props = { sessionId: string; branch: Branch; township: string; center: Point; zoom: number }

export default function PinMap({ sessionId, branch, township, center, zoom }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const leaflet = useRef<{ map: LeafletMap; marker: Marker } | null>(null)
  const cancelGps = useRef<() => void>(() => {})
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchStop[]>([])
  const [searchStatus, setSearchStatus] = useState('')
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
        cancelGps.current()
        setLocating(false)
        const { lat, lng } = marker.getLatLng()
        setCoords([lat, lng])
        setMessage('')
      }
      marker.on('dragend', moved)
      map.on('click', event => { marker.setLatLng(event.latlng); moved() })
      leaflet.current = { map, marker }
      setReady(true)
    }).catch(() => setMessage('မြေပုံဖွင့်မရသေးပါဘူးရှင်။ စာမျက်နှာကို ပြန်ဖွင့်ပေးပါနော်။'))
    return () => { disposed = true; cancelGps.current(); leaflet.current?.map.remove(); leaflet.current = null }
  }, [center, zoom, confirmed])

  useEffect(() => {
    const term = query.trim()
    if (!term || confirmed) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: term, branch, township })
        const response = await fetch(`/api/location/search?${params}`, { signal: controller.signal, cache: 'no-store' })
        if (!response.ok) throw new Error('Search unavailable')
        const { stops } = await response.json()
        if (controller.signal.aborted) return
        setResults(stops)
        setSearchStatus(stops.length ? '' : 'မှတ်တိုင်မတွေ့ပါဘူးရှင်။ အခြားနာမည်နဲ့ ရှာကြည့်ပေးပါနော်။')
      } catch {
        if (!controller.signal.aborted) setSearchStatus('မှတ်တိုင်ရှာမရသေးပါဘူးရှင်။ မြေပုံပေါ်မှာ ရွေးပေးပါနော်။')
      }
    }, 300)
    return () => { clearTimeout(timer); controller.abort() }
  }, [query, branch, township, confirmed])

  const selected = stop?.distance_m === 0
  useEffect(() => {
    if (confirmed || selected) return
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
  }, [coords, branch, confirmed, selected])

  function movePin(next: Point, level: number) {
    cancelGps.current()
    setLocating(false)
    leaflet.current?.map.setView(next, level, { animate: false })
    leaflet.current?.marker.setLatLng(next)
    setCoords(next)
    setMessage('')
  }

  function chooseStop(result: SearchStop) {
    const next: Point = [result.lat, result.lng]
    movePin(next, 16)
    setHint({ coords: next, stop: { ...result, distance_m: 0 } })
    setQuery('')
    setResults([])
    setSearchStatus('')
  }

  function locate() {
    // Some embedded browsers never settle a permission prompt. A later callback
    // must not overwrite a stop selection or a manually adjusted pin.
    let active = true
    const unavailable = () => {
      if (!active) return
      cancelGps.current()
      setLocating(false)
      setMessage('In-app browser မှာ GPS ခွင့်မပြုထားပါဘူးရှင် — အပေါ်က မှတ်တိုင်ရှာဖွေကွက်ကနေ ရှာပြီး Pin ကို လက်နဲ့ဆွဲချနိုင်ပါတယ်နော်။')
    }
    const timer = setTimeout(unavailable, 10000)
    cancelGps.current = () => { active = false; clearTimeout(timer) }
    setLocating(true)
    setMessage('')
    try {
      if (!navigator.geolocation) return unavailable()
      navigator.geolocation.getCurrentPosition(({ coords: position }) => {
        if (!active) return
        const { latitude, longitude } = position
        if (!validMyanmarCoordinates(latitude, longitude)) {
          cancelGps.current()
          setLocating(false)
          setMessage('VPN သုံးနေတာကြောင့် GPS တည်နေရာ မမှန်ဖြစ်နေပါတယ်ရှင် — အပေါ်က မှတ်တိုင်ရှာဖွေကွက်ကနေ ရှာပြီး Pin ကို လက်နဲ့ဆွဲရွှေ့ပေးပါနော်။')
          return
        }
        movePin([latitude, longitude], 17)
      }, unavailable, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 })
    } catch { unavailable() }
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
    <div className="relative z-[1100]">
      <input type="search" aria-label="ကားမှတ်တိုင်ရှာရန်" maxLength={100} autoComplete="off" disabled={saving}
        placeholder="🔍 ကားမှတ်တိုင်နာမည်ဖြင့် ရှာမည် (ဥပမာ- လှည်းတန်း)"
        value={query} onChange={event => { setQuery(event.target.value); setResults([]); setSearchStatus('') }}
        onKeyDown={event => { if (event.key === 'Escape') { setQuery(''); setResults([]); setSearchStatus('') } }}
        className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-base placeholder:text-sm" />
      {searchStatus && <p role="status" className="py-1 text-sm leading-6">{searchStatus}</p>}
      {results.length > 0 && <ul className="absolute inset-x-0 mt-1 max-h-[36dvh] overflow-y-auto rounded-xl border bg-white shadow-lg">
        {results.map(result => <li key={result.id} className="border-b last:border-0">
          <button disabled={!ready || saving} onClick={() => chooseStop(result)} className="w-full px-3 py-2 text-left hover:bg-green-50">
            <strong>{result.name_my}</strong> <span className="text-sm text-zinc-600">{result.name_en} · {result.township}</span>
          </button>
        </li>)}
      </ul>}
    </div>
    <div ref={container} aria-label="OpenStreetMap" className={`relative z-0 h-[48dvh] min-h-[240px] rounded-xl bg-zinc-100 ${saving ? 'pointer-events-none' : ''}`} />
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
