import { Clock } from 'lucide-react'

/**
 * The clock in the player's bar. It is not read out every second: `said` holds what a screen reader is to hear.
 * With `onAsk` it is also a button that asks for the time.
 */
export function PlayerTimer({ askLabel, label, onAsk, said, time }: { askLabel?: string; label: string; onAsk?: () => void; said: string; time: string }) {
  return (
    <>
      <span aria-label={label} className="ds-pl-timer" role="timer">{time}</span>
      {onAsk ? (
        <button aria-label={askLabel} className="ds-icon-btn" onClick={onAsk} type="button">
          <Clock aria-hidden="true" className="ds-icon" />
        </button>
      ) : null}
      <p className="ds-sr-only" role="status">{said}</p>
    </>
  )
}
