import { useId, type Ref } from 'react'

import { buttonClass } from '@/components/ds'

/**
 * Asks before leaving. A native dialog, opened and closed through `ref` (`showModal`, `close`): it keeps the focus
 * inside and Escape closes it, which `onClose` hears, as it does for every other way of closing.
 */
export function LeaveDialog({ leaveLabel, onClose, onLeave, ref, stayLabel, stayRef, text, title }: {
  leaveLabel: string
  onClose: () => void
  onLeave: () => void
  ref: Ref<HTMLDialogElement>
  stayLabel: string
  stayRef: Ref<HTMLButtonElement>
  text?: string
  title: string
}) {
  const titleId = useId()
  const textId = useId()
  return (
    <dialog aria-describedby={textId} aria-labelledby={titleId} className="ds-dialog" data-style="alert" onClose={onClose} ref={ref}>
      <h2 className="ds-dialog-title" id={titleId}>{title}</h2>
      <div className="ds-dialog-body" id={textId}>{text}</div>
      <div className="ds-dialog-actions">
        <button className={buttonClass({ variant: 'secondary' })} onClick={onLeave} type="button">{leaveLabel}</button>
        <button className={buttonClass()} onClick={(event) => event.currentTarget.closest('dialog')?.close()} ref={stayRef} type="button">{stayLabel}</button>
      </div>
    </dialog>
  )
}
