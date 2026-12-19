import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

const clamp = (value: number) => Math.min(100, Math.max(0, value))

export function ProgressBar({ className, label, value }: { className?: string; label: string; value: number }) {
  const v = clamp(value)
  return (
    <div aria-label={label} aria-valuemax={100} aria-valuemin={0} aria-valuenow={v} className={cn('ds-bar', className)} role="progressbar">
      <span style={{ width: `${v}%` }} />
    </div>
  )
}

/** A row of steps, `done` of them filled: the questions of a part, the parts of a mock exam. */
export function SegmentedProgress({ className, done, label, total }: { className?: string; done: number; label: string; total: number }) {
  return (
    <div aria-label={label} aria-valuemax={total} aria-valuemin={0} aria-valuenow={Math.min(done, total)} className={cn('ds-steps', className)} role="progressbar">
      {Array.from({ length: total }, (_, index) => (
        <i data-on={index < done || undefined} key={index} />
      ))}
    </div>
  )
}

export function ProgressRing({ children, className, label, size = 56, value }: { children?: ReactNode; className?: string; label: string; size?: number; value: number }) {
  const v = clamp(value)
  const radius = 42
  const circumference = 2 * Math.PI * radius
  return (
    <div
      aria-label={label}
      aria-valuemax={100}
      aria-valuemin={0}
      aria-valuenow={v}
      className={cn('ds-ring', className)}
      role="progressbar"
      style={{ height: size, width: size }}
    >
      <svg aria-hidden="true" viewBox="0 0 100 100">
        <circle className="ds-ring-track" cx="50" cy="50" r={radius} />
        <circle className="ds-ring-value" cx="50" cy="50" r={radius} strokeDasharray={`${(circumference * v) / 100} ${circumference}`} />
      </svg>
      {children ? <span className="ds-ring-label">{children}</span> : null}
    </div>
  )
}

/** A readiness meter: a value from 0 to 100 and marks on the scale (the pass line, the aim). No value shows no bar. */
export function Meter({
  className,
  label,
  marks = [],
  noDataLabel,
  value,
}: {
  className?: string
  label: string
  marks?: Array<{ at: number; label: string }>
  noDataLabel?: string
  value: number | null
}) {
  if (value === null) {
    return (
      <div className={cn('ds-meter-nodata', className)}>
        <span aria-hidden="true" className="ds-meter ds-meter-empty" />
        {noDataLabel ? <span className="ds-meter-note">{noDataLabel}</span> : null}
      </div>
    )
  }
  const v = clamp(value)
  return (
    <div className={className}>
      <div aria-label={label} aria-valuemax={100} aria-valuemin={0} aria-valuenow={v} className="ds-meter" role="meter">
        <span className="ds-meter-fill" style={{ width: `${v}%` }} />
        {marks.map((mark) => (
          <span aria-hidden="true" className="ds-meter-mark" key={mark.label} style={{ left: `${clamp(mark.at)}%` }} />
        ))}
      </div>
      {marks.length ? (
        <ul className="ds-meter-legend">
          {marks.map((mark) => (
            <li key={mark.label}>{mark.label}</li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
