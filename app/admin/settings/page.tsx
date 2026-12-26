import { getPaymentSettingsAction } from './actions'
import SettingsClient from './SettingsClient'

export const dynamic = 'force-dynamic'

export default async function SettingsPage() {
  const settings = await getPaymentSettingsAction()
  return <SettingsClient initialSettings={settings} />
}
