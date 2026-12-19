'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useId, useState, useSyncExternalStore } from 'react'

import { Button } from '@/components/ui'

interface InstallPrompt extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: string }>
}

const noSubscription = () => () => {}
const isInstalled = () => typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches
/** An iPad says it is a Mac, but has a touch screen. */
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

/** "Install app" in settings (#169): a button where the browser offers installing, the steps for Safari on iOS, which has none. */
export function InstallEntry() {
  const t = useTranslations('InstallableApp.install')
  const installed = useSyncExternalStore(noSubscription, isInstalled, () => false)
  const apple = useSyncExternalStore(noSubscription, isApple, () => false)
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null)
  const headingId = useId()

  useEffect(() => {
    const keep = (event: Event) => {
      event.preventDefault()
      setPrompt(event as InstallPrompt)
    }
    window.addEventListener('beforeinstallprompt', keep)
    return () => window.removeEventListener('beforeinstallprompt', keep)
  }, [])

  return (
    <section aria-labelledby={headingId} className="mt-8 space-y-3">
      <h2 className="text-xl font-semibold text-foreground" id={headingId}>
        {t('title')}
      </h2>
      <p className="leading-7 text-muted">{t('intro')}</p>
      {installed ? (
        <p className="font-semibold text-foreground">{t('installed')}</p>
      ) : prompt ? (
        <Button
          onClick={async () => {
            // A prompt that was used or has gone stale refuses: the button goes either way, as the browser offers one prompt only.
            try {
              await prompt.prompt()
              await prompt.userChoice
            } catch {}
            setPrompt(null)
          }}
        >
          {t('button')}
        </Button>
      ) : (
        <p className="leading-7 text-foreground">{apple ? t('ios') : t('other')}</p>
      )}
    </section>
  )
}
