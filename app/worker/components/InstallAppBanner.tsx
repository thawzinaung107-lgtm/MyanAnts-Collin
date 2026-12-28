'use client'

import { useEffect, useState } from 'react'

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

function isStandaloneMode() {
  return window.matchMedia('(display-mode: standalone)').matches || Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
}

export default function InstallAppBanner() {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [standalone, setStandalone] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)

  useEffect(() => {
    setStandalone(isStandaloneMode())

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/worker-sw.js').catch(() => undefined)
    }

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as BeforeInstallPromptEvent)
    }
    const handleAppInstalled = () => {
      setInstallPrompt(null)
      setStandalone(true)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.addEventListener('appinstalled', handleAppInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
      window.removeEventListener('appinstalled', handleAppInstalled)
    }
  }, [])

  if (standalone) return null

  async function installApp() {
    if (!installPrompt) return
    await installPrompt.prompt()
    await installPrompt.userChoice
    setInstallPrompt(null)
  }

  if (installPrompt) {
    return (
      <button
        type="button"
        onClick={installApp}
        className="w-full min-h-[48px] rounded-xl bg-blue-700 px-4 py-3 text-center text-base font-bold text-white shadow-sm active:bg-blue-800"
      >
        📲 ဖုန်းမှာ App တင်ထားမယ်
      </button>
    )
  }

  return (
    <div className="rounded-xl border border-blue-200 bg-blue-50 text-blue-950">
      <button
        type="button"
        onClick={() => setGuideOpen((open) => !open)}
        aria-expanded={guideOpen}
        className="w-full min-h-[48px] px-4 py-3 text-left text-sm font-semibold"
      >
        📲 ဖုန်းမှာ App တင်ရန် လမ်းညွှန်
      </button>
      {guideOpen && (
        <p className="border-t border-blue-200 px-4 py-3 text-sm leading-6">
          Chrome ညာဘက်အပေါ် ⋮ နှိပ်ပါ။<br />
          Add to Home screen ကို ရွေးပါ။
        </p>
      )}
    </div>
  )
}
