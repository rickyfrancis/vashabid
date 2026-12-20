/**
 * The browser's offer to install the app (#169). It comes once, at any moment after the page loads, so it is listened
 * for from the start and kept here until settings asks.
 */
export interface InstallPrompt extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: string }>
}

let offered: InstallPrompt | null = null
let isListening = false
const listeners = new Set<() => void>()

function set(next: InstallPrompt | null) {
  offered = next
  listeners.forEach((listener) => listener())
}

export function listenForInstall(): void {
  if (isListening) return
  isListening = true
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    set(event as InstallPrompt)
  })
  window.addEventListener('appinstalled', () => set(null))
}

export const installPrompt = {
  forget: () => set(null),
  get: () => offered,
  subscribe: (listener: () => void) => {
    listenForInstall()
    listeners.add(listener)
    return () => void listeners.delete(listener)
  },
}
