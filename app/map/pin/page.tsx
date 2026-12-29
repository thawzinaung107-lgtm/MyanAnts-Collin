import { findLocationSession } from '@/lib/location-session'
import PinMap from './PinMap'

export const dynamic = 'force-dynamic'
export const metadata = { title: { absolute: 'ဝန်ဆောင်မှုယူမည့်နေရာ | MyanAnts' }, robots: { index: false }, referrer: 'origin' as const }

// OSM admin_level=7 boundary box centers, rounded for initial framing only.
// © OpenStreetMap contributors, https://www.openstreetmap.org/copyright
const centers = new Map<string, [number, number]>([
  ['yangon', [16.8409, 96.1735]], ['mandalay', [21.9588, 96.0891]],
  ['Hlaing', [16.8469, 96.1202]], ['Yankin', [16.8375, 96.1664]], ['Tamwe', [16.8095, 96.1768]],
  ['Mayangon', [16.8665, 96.1366]], ['Sanchaung', [16.807, 96.1342]], ['Bahan', [16.811, 96.1573]],
  ['Dagon', [16.7928, 96.1452]], ['Kamayut', [16.823, 96.1295]], ['Insein', [16.9026, 96.1043]],
  ['North Okkalapa', [16.9164, 96.1783]], ['South Okkalapa', [16.8493, 96.1832]], ['Thaketa', [16.7943, 96.2155]],
  ['Mingaladon', [16.993, 96.1371]], ['Shwepyitha', [16.978, 96.0767]], ['Hlaing Tharyar', [16.881, 96.056]],
  ['North Dagon', [16.8865, 96.1917]], ['South Dagon', [16.8625, 96.2467]], ['East Dagon', [16.9474, 96.2662]],
  ['Latha', [16.7767, 96.1504]], ['Pabedan', [16.776, 96.1561]], ['Kyauktada', [16.7743, 96.1613]],
  ['Botahtaung', [16.7693, 96.1816]], ['Pazundaung', [16.7781, 96.1764]], ['Mingala Taungnyunt', [16.7939, 96.1738]],
  ['Thingangyun', [16.8297, 96.1971]], ['Dawbon', [16.7884, 96.1929]], ['Chanmyathazi', [21.9323, 96.0909]],
  ['Mahaaungmyay', [21.9617, 96.0878]], ['Chanayethazan', [21.976, 96.093]], ['Pyigyidagun', [21.9039, 96.1025]],
  ['Amarapura', [21.8567, 96.0997]], ['Patheingyi', [21.9886, 96.1892]],
])

export default async function PinPage({ searchParams }: { searchParams: { session?: string } }) {
  const id = typeof searchParams.session === 'string' ? searchParams.session : ''
  const session = await findLocationSession(id)
  if (!session) return <main className="mx-auto max-w-md p-6 leading-8">ဒီလင့်ခ်ကို အသုံးပြုလို့ မရတော့ပါဘူးရှင်။ Chat ထဲမှာ အနီးဆုံးမှတ်တိုင်လေး ရိုက်ပို့ပေးပါနော်။</main>
  const { branch, township } = session
  const center = centers.get(township)
  return <PinMap sessionId={id} branch={branch} township={township} center={center ?? centers.get(branch)!} zoom={center ? 14 : 12} />
}
