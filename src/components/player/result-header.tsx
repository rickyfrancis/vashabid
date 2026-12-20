import type { ReactNode, Ref } from 'react'

/** The head of a result: the score, which takes the focus when it comes, and what is said about it. */
export function ResultHeader({ children, headingRef, right, title, total }: {
  children?: ReactNode
  headingRef?: Ref<HTMLHeadingElement>
  right: number
  title: string
  total: number
}) {
  const share = total ? right / total : 0
  return (
    <div className="ds-pl-result">
      <span aria-hidden="true" className="ds-pl-score" style={{ '--share': share } as React.CSSProperties}>
        <span>{right}/{total}</span>
      </span>
      <div className="ds-pl-result-text">
        <h2 className="ds-t-title1" ref={headingRef} tabIndex={-1}>{title}</h2>
        {children}
      </div>
    </div>
  )
}
