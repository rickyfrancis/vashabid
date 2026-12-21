import type { ReactNode } from 'react'

/**
 * A button that is part of a sentence. A `<button>` is a box of its own in a line, so a comma after it can be pushed to
 * the next line; this is inline text that wraps with its punctuation, and works like a button by pointer and keyboard.
 */
export function InlineButton({ children, className, onPress }: { children: ReactNode; className: string; onPress: () => void }) {
  return (
    <span
      className={className}
      // Unlike a button's, these words can be selected, to be copied: the end of a drag over them is no press.
      onClick={() => {
        if (window.getSelection()?.isCollapsed !== false) onPress()
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        // Space would scroll the page; a key held down must not press again and again.
        event.preventDefault()
        if (!event.repeat) onPress()
      }}
      role="button"
      tabIndex={0}
    >
      {children}
    </span>
  )
}
