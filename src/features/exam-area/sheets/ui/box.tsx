import type { BoxState } from '../pen'

/** One box of the sheet: empty, crossed with the pen, or filled in. */
export function Box({ state }: { state: BoxState }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24">
      <rect fill={state === 'filled' ? 'var(--as-pen)' : '#fff'} height="18" stroke="#1c1c1c" strokeWidth="2" width="18" x="3" y="3" />
      {state === 'crossed' ? <path d="M4 4.6C9 9 15 15.4 20.4 19.8M19.8 4C15 9.5 9 15 4.2 20.2" fill="none" stroke="var(--as-pen)" strokeLinecap="round" strokeWidth="2.6" /> : null}
    </svg>
  )
}
