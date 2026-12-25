import PaymentQueue from './PaymentQueue'
import { getPaymentQueue } from './queue'

export const dynamic = 'force-dynamic'

export default async function PaymentQueuePage() {
  const queue = await getPaymentQueue()
  return <PaymentQueue {...queue} initialTime={Date.now()} />
}
