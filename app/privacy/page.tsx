export default function PrivacyPage() {
  return (
    <div className="mx-auto min-h-screen max-w-2xl bg-white p-8">
      <h1 className="mb-2 text-3xl font-bold text-gray-900">
        Privacy Policy — MyanAnts Home Services
      </h1>
      <p className="mb-8 text-sm text-gray-600">Last updated: April 2026</p>

      <h2 className="mb-2 text-xl font-bold text-gray-900">1. Information We Collect</h2>
      <p className="mb-4 text-gray-700">
        We collect name, phone number, and address when you book our home cleaning services
        through Facebook Messenger or our booking system.
      </p>

      <h2 className="mb-2 text-xl font-bold text-gray-900">2. How We Use Your Information</h2>
      <p className="mb-4 text-gray-700">
        Your information is used solely for managing bookings, assigning service workers, and
        communicating booking confirmations and updates.
      </p>

      <h2 className="mb-2 text-xl font-bold text-gray-900">3. Data Sharing</h2>
      <p className="mb-4 text-gray-700">
        We do not sell or share your personal information with third parties. Your data is only
        accessible to MyanAnts operations team for service fulfillment.
      </p>

      <h2 className="mb-2 text-xl font-bold text-gray-900">4. Data Retention</h2>
      <p className="mb-4 text-gray-700">
        We retain booking records for business operations. You may request deletion by contacting
        us.
      </p>

      <h2 className="mb-2 text-xl font-bold text-gray-900">5. Contact</h2>
      <p className="mb-4 text-gray-700">
        For privacy inquiries, contact us through the MyanAnts Facebook Page or email{' '}
        <a
          href="mailto:cc@myanants.com"
          className="text-gray-900 underline decoration-gray-400 underline-offset-2 hover:decoration-gray-700"
        >
          cc@myanants.com
        </a>
        .
      </p>
    </div>
  )
}
