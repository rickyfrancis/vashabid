import { cn } from '@/lib/cn'

/** The mark: a serif V on ink blue with the highlighter stroke. The same in every theme. */
export function LogoMark({ className, size = 28 }: { className?: string; size?: number }) {
  return (
    <svg aria-hidden="true" className={cn('ds-logo-mark', className)} height={size} viewBox="0 0 512 512" width={size}>
      <rect fill="#284A8A" height="512" rx="112" width="512" />
      <rect fill="#F2D27A" height="40" rx="8" width="240" x="136" y="352" />
      <path d="M120 128h92v18l-30 6 78 190 78-190-30-6v-18h84v18l-26 7-108 254h-24L134 153l-14-7z" fill="#FFFEFB" />
    </svg>
  )
}

/** Mark and wordmark, read as one image named for the site. */
export function Logo({ className, markOnly, size }: { className?: string; markOnly?: boolean; size?: number }) {
  return (
    <span aria-label="Vashabid" className={cn('ds-logo', className)} role="img">
      <LogoMark size={size} />
      {markOnly ? null : <span aria-hidden="true" className="ds-wordmark">Vashabid</span>}
    </span>
  )
}
