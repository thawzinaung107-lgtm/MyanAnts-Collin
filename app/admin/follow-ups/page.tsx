import { getFollowupSettings, getRecentFollowupLogs } from '@/lib/followup-server'
import FollowUpsClient from './FollowUpsClient'

export const dynamic = 'force-dynamic'

export default async function FollowUpsPage() {
  const [{ settings, tableReady }, logs] = await Promise.all([getFollowupSettings(), getRecentFollowupLogs(50)])
  return <FollowUpsClient initialSettings={settings} tableReady={tableReady} logs={logs} />
}
