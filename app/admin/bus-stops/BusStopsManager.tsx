'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { TOWNSHIPS } from '@/lib/townships'
import type { Branch, BusStop } from '@/lib/bus-stops'
import { saveBusStop, deleteBusStop } from './actions'

const input = 'rounded border border-gray-300 px-2 py-1.5 text-sm'
const sourceLabels = { yrta: 'YRTA', osm: 'OSM', admin: 'Admin' }
const pageSize = 50
export default function BusStopsManager({ stops }: { stops: BusStop[] }) {
  const [branch, setBranch] = useState<Branch>('yangon')
  const [township, setTownship] = useState('')
  const [search, setSearch] = useState('')
  const [featured, setFeatured] = useState('all')
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<BusStop | 'new' | null>(null)
  const [editBranch, setEditBranch] = useState<Branch>('yangon')
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()
  const router = useRouter()
  const filtered = stops.filter(s => s.branch === branch && (!township || s.township === township) && (featured === 'all' || s.is_featured === (featured === 'yes')) && `${s.name_my} ${s.name_en ?? ''}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()))
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const current = Math.min(page, pages)
  const visible = filtered.slice((current - 1) * pageSize, current * pageSize)
  function edit(stop: BusStop | 'new') { setError(''); setEditBranch(stop === 'new' ? branch : stop.branch); setEditing(stop) }
  function submit(form: FormData) {
    setError('')
    startTransition(async () => { try { await saveBusStop(form); setEditing(null); router.refresh() } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save') } })
  }
  function remove(stop: BusStop) {
    if (!window.confirm(`Delete ${stop.name_my}?`)) return
    setError('')
    startTransition(async () => { try { await deleteBusStop(stop.id); router.refresh() } catch (e) { setError(e instanceof Error ? e.message : 'Unable to delete') } })
  }
  return <main className="space-y-4 p-6">
    <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">Bus Stops</h1><button className="rounded bg-green-700 px-4 py-2 text-white" onClick={() => edit('new')}>Add bus stop</button></div>
    <p className="text-sm text-gray-600">OpenStreetMap contributors · <a className="underline" href="https://www.openstreetmap.org/copyright">ODbL attribution</a></p>
    <div className="flex flex-wrap gap-2" onChange={() => setPage(1)}>
      <select aria-label="Branch filter" className={input} value={branch} onChange={e => { setBranch(e.target.value as Branch); setTownship('') }}><option value="yangon">Yangon</option><option value="mandalay">Mandalay</option></select>
      <select aria-label="Township filter" className={input} value={township} onChange={e => setTownship(e.target.value)}><option value="">All townships</option>{TOWNSHIPS[branch].map(t => <option key={t}>{t}</option>)}</select>
      <input aria-label="Search stops" className={input} placeholder="Search names" value={search} onChange={e => setSearch(e.target.value)} />
      <select aria-label="Featured filter" className={input} value={featured} onChange={e => setFeatured(e.target.value)}><option value="all">All stops</option><option value="yes">Featured</option><option value="no">Not featured</option></select>
    </div>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {editing && <form action={submit} className="grid max-w-2xl gap-3 rounded border bg-white p-4 sm:grid-cols-2">
      <h2 className="font-semibold sm:col-span-2">{editing === 'new' ? 'Add bus stop' : 'Edit bus stop'}</h2>
      {editing !== 'new' && <input type="hidden" name="id" value={editing.id} />}
      <label>Branch<select name="branch" className={`${input} block w-full`} value={editBranch} onChange={e => setEditBranch(e.target.value as Branch)}><option value="yangon">Yangon</option><option value="mandalay">Mandalay</option></select></label>
      <label>Township<select key={editBranch} name="township" className={`${input} block w-full`} defaultValue={editing !== 'new' && editing.branch === editBranch ? editing.township : ''} required><option value="">Select township</option>{TOWNSHIPS[editBranch].map(t => <option key={t}>{t}</option>)}</select></label>
      <label>Myanmar name<input required name="name_my" className={`${input} block w-full`} defaultValue={editing === 'new' ? '' : editing.name_my} /></label>
      <label>English name<input name="name_en" className={`${input} block w-full`} defaultValue={editing === 'new' ? '' : editing.name_en ?? ''} /></label>
      <label>Latitude<input required type="number" step="any" min="-90" max="90" name="lat" className={`${input} block w-full`} defaultValue={editing === 'new' ? '' : editing.lat} /></label>
      <label>Longitude<input required type="number" step="any" min="-180" max="180" name="lng" className={`${input} block w-full`} defaultValue={editing === 'new' ? '' : editing.lng} /></label>
      <label>Sort order<input required type="number" step="1" name="sort_order" className={`${input} block w-full`} defaultValue={editing === 'new' ? 0 : editing.sort_order} /></label>
      <div className="flex gap-4 items-center"><label><input type="checkbox" name="is_featured" defaultChecked={editing !== 'new' && editing.is_featured} /> Featured</label><label><input type="checkbox" name="is_active" defaultChecked={editing === 'new' || editing.is_active} /> Active</label></div>
      <div className="flex gap-3 sm:col-span-2"><button disabled={pending} className="rounded bg-green-700 px-4 py-2 text-white">Save</button><button type="button" onClick={() => setEditing(null)}>Cancel</button></div>
    </form>}
    <nav aria-label="Bus stop pages" className="flex items-center gap-3 text-sm">
      <span aria-live="polite">{filtered.length} stops · Page {current} / {pages}</span>
      <button className={input} disabled={current === 1} onClick={() => setPage(current - 1)}>Previous</button>
      <button className={input} disabled={current === pages} onClick={() => setPage(current + 1)}>Next</button>
    </nav>
    <div className="overflow-x-auto rounded border bg-white">
      <table className="w-full text-left text-sm">
        <thead><tr className="border-b"><th className="p-2">Name</th><th>Township</th><th>Source</th><th>Coordinates</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{visible.map(s => <tr key={s.id} className="border-b">
          <td className="p-2">{s.name_my}<br /><span className="text-gray-500">{s.name_en}</span></td>
          <td>{s.township}</td>
          <td><span className="rounded bg-gray-100 px-2 py-1 text-xs font-semibold">{sourceLabels[s.source]}</span></td>
          <td>{s.lat}, {s.lng}</td>
          <td>{s.is_featured ? 'Featured · ' : ''}{s.is_active ? 'Active' : 'Inactive'}</td>
          <td><button className="mr-3 underline" onClick={() => edit(s)}>Edit</button>
            {s.source === 'admin' && <button disabled={pending} className="text-red-700 underline" onClick={() => remove(s)}>Delete</button>}
          </td>
        </tr>)}</tbody>
      </table>
    </div>
  </main>
}
