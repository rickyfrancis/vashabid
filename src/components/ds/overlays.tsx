'use client'

import { Check, X } from 'lucide-react'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { cn } from '@/lib/cn'

let scrollLocks = 0

/** Holds the page still behind a modal (a browser scrolls it under one); returns how to let go again. */
function lockScroll() {
  const { style } = document.documentElement
  if (scrollLocks++ === 0) {
    // Where a scrollbar takes room (Windows) its room is kept (#184). Set only then: reserved always, or by CSS, it
    // narrows pages that have no such scrollbar.
    if (window.innerWidth > document.documentElement.clientWidth) style.scrollbarGutter = 'stable'
    style.overflow = 'hidden'
  }
  return () => {
    if (--scrollLocks === 0) style.overflow = style.scrollbarGutter = ''
  }
}

/**
 * Opens and closes a native <dialog> as the owner's `open` says. `showModal` makes everything else inert, traps focus,
 * closes on Escape and returns focus to what had it before: no focus library is needed.
 *
 * The `close` event comes in a later task than the call to `close()`, so a close the owner asked for is remembered until
 * its event arrives and then not reported; a close by the person (Escape) is reported once. A press on the backdrop
 * closes only when it lands outside the box: the padding of the dialog is the dialog itself.
 */
function useModal(open: boolean, onClose: () => void, backdropCloses: boolean) {
  const ref = useRef<HTMLDialogElement>(null)
  const asked = useRef(false)
  const opener = useRef<HTMLElement | null>(null)
  const shown = useRef(false)
  useEffect(() => (open ? lockScroll() : undefined), [open])
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.hasAttribute('open')) {
      opener.current = document.activeElement as HTMLElement | null
      shown.current = true
      dialog.showModal()
    }
    if (!open && dialog.hasAttribute('open')) {
      asked.current = true
      shown.current = false
      dialog.close()
    }
  }, [open])
  // Taken out of the page while open (the owner went away): focus still goes back to what opened it.
  useEffect(
    () => () => {
      if (shown.current && opener.current?.isConnected) opener.current.focus()
    },
    [],
  )
  const handlers = {
    onClose: () => {
      if (asked.current) {
        asked.current = false
        return
      }
      shown.current = false
      onClose()
    },
    onClick: (event: React.MouseEvent<HTMLDialogElement>) => {
      if (!backdropCloses || event.target !== event.currentTarget) return
      const box = event.currentTarget.getBoundingClientRect()
      const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom
      if (!inside) onClose()
    },
  }
  return [ref, handlers] as const
}

export function Dialog({
  actions,
  children,
  className,
  onClose,
  open,
  style = 'card',
  title,
}: {
  actions?: ReactNode
  children?: ReactNode
  className?: string
  onClose: () => void
  open: boolean
  /** `card`: title, text, buttons side by side. `alert`: centred, with hairline buttons (the theme flag decides which look). */
  style?: 'alert' | 'card'
  title: string
}) {
  const [ref, handlers] = useModal(open, onClose, style !== 'alert')
  const titleId = useId()
  const bodyId = useId()
  return (
    <dialog
      aria-describedby={bodyId}
      aria-labelledby={titleId}
      className={cn('ds-dialog', className)}
      data-style={style}
      {...handlers}
      ref={ref}
      role={style === 'alert' ? 'alertdialog' : undefined}
    >
      <h2 className="ds-dialog-title" id={titleId}>{title}</h2>
      <div className="ds-dialog-body" id={bodyId}>{children}</div>
      {actions ? <div className="ds-dialog-actions">{actions}</div> : null}
    </dialog>
  )
}

/** A panel that slides up from the bottom on phones and in from the side on wide screens. */
export function Sheet({
  children,
  className,
  closeLabel,
  doneLabel,
  onClose,
  open,
  title,
}: {
  children?: ReactNode
  className?: string
  closeLabel: string
  /** The text of the "Done" button some themes show instead of the close icon. */
  doneLabel?: string
  onClose: () => void
  open: boolean
  title: string
}) {
  const [ref, handlers] = useModal(open, onClose, true)
  const titleId = useId()
  return (
    <dialog
      aria-labelledby={titleId}
      className={cn('ds-sheet', className)}
      {...handlers}
      ref={ref}
    >
      <div aria-hidden="true" className="ds-sheet-grabber" />
      <div className="ds-sheet-head">
        <h2 className="ds-sheet-title" id={titleId}>{title}</h2>
        {doneLabel ? (
          <button className="ds-sheet-done" onClick={onClose} type="button">{doneLabel}</button>
        ) : null}
        <button aria-label={closeLabel} className="ds-icon-btn ds-sheet-x" onClick={onClose} type="button">
          <X aria-hidden="true" className="ds-icon" />
        </button>
      </div>
      <div className="ds-sheet-body">{children}</div>
    </dialog>
  )
}

type ToastItem = { id: number; message: string }
const ToastContext = createContext<(message: string) => void>(() => {})

/** `const toast = useToast(); toast('Saved')`: a short message that polite screen readers announce and that goes by itself. */
export const useToast = () => useContext(ToastContext)

const TOAST_MS = 5000

export function ToastProvider({ children, dismissLabel }: { children: ReactNode; dismissLabel: string }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const next = useRef(0)
  const dismiss = useCallback((id: number) => setItems((all) => all.filter((item) => item.id !== id)), [])
  const show = useCallback(
    (message: string) => {
      const id = (next.current += 1)
      setItems((all) => [...all, { id, message }])
      setTimeout(() => dismiss(id), TOAST_MS)
    },
    [dismiss],
  )
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div aria-live="polite" className="ds-toast-region" role="status">
        {items.map((item) => (
          <div className="ds-toast" key={item.id}>
            <span aria-hidden="true" className="ds-toast-ok"><Check className="ds-icon" /></span>
            <span>{item.message}</span>
            <button aria-label={dismissLabel} className="ds-icon-btn ds-toast-x" onClick={() => dismiss(item.id)} type="button">
              <X aria-hidden="true" className="ds-icon" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
