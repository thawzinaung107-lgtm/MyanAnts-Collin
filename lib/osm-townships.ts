import { TOWNSHIPS } from './townships.ts'
type Branch = 'yangon' | 'mandalay'
export const BOUNDS: Record<Branch, [number, number, number, number]> = { yangon: [16.65, 95.95, 17.2, 96.4], mandalay: [21.75, 95.9, 22.2, 96.35] }
const aliases: Record<string, string> = { 'maha aung myay': 'Mahaaungmyay', 'maha aungmyay': 'Mahaaungmyay', 'chan aye thazan': 'Chanayethazan', 'chan aye thar zan': 'Chanayethazan', 'pyi gyi da gun': 'Pyigyidagun', 'hlaing tharya': 'Hlaing Tharyar', 'thingangyun': 'Thingangyun' }
const normalize = (value: string) => value.toLowerCase().replace(/\s*(township|မြို့နယ်)$/, '').replace(/[^a-z0-9]/g, '')
export function mapTownship(branch: Branch, name: string | null | undefined) {
  const key = normalize(name ?? '')
  return TOWNSHIPS[branch]?.find(t => normalize(t) === key) ?? Object.entries(aliases).find(([alias, target]) => normalize(alias) === key && TOWNSHIPS[branch]?.includes(target))?.[1] ?? null
}
