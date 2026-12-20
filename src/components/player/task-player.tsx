'use client'

import { createContext, createElement, useContext, useState, type ComponentPropsWithRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { PlayerFrame } from './player-frame'

/**
 * A task that today's page draws, in the player (#178): the same component, with the same behaviour, sits in the frame.
 * It asks `useInPlayer` what to leave to the frame, and puts into the two bars what belongs there.
 */
interface Slots {
  answerBar: HTMLElement | null
  bar: HTMLElement | null
}

const PlayerSlots = createContext<null | Slots>(null)

export const useInPlayer = (): boolean => useContext(PlayerSlots) !== null

/** A task's own title: a level below the bar's where there is a bar. */
export function TaskTitle(props: ComponentPropsWithRef<'h1'>) {
  return createElement(useInPlayer() ? 'h2' : 'h1', props)
}

export function TaskPlayer({ children, ...frame }: Pick<React.ComponentProps<typeof PlayerFrame>, 'area' | 'onLeave' | 'title' | 'titleLang'> & { children: ReactNode }) {
  const [bar, setBar] = useState<HTMLElement | null>(null)
  const [answerBar, setAnswerBar] = useState<HTMLElement | null>(null)
  return (
    <PlayerSlots value={{ answerBar, bar }}>
      <PlayerFrame {...frame} answerBar={<div className="ds-pl-slot" ref={setAnswerBar} />} timer={<span className="ds-pl-barslot" ref={setBar} />}>
        <div className="ds-pl-column ds-pl-skin">{children}</div>
      </PlayerFrame>
    </PlayerSlots>
  )
}

/** Save state, progress or clock of a task: in the player's bar; nothing where there is no player. */
export function InBar({ children }: { children: ReactNode }) {
  const slots = useContext(PlayerSlots)
  return slots?.bar ? createPortal(children, slots.bar) : null
}

/** What one does with the answers: in the player's answer bar, or where it stands on today's page. */
export function InAnswerBar({ children }: { children: ReactNode }) {
  const slots = useContext(PlayerSlots)
  if (!slots) return children
  return slots.answerBar ? createPortal(children, slots.answerBar) : null
}
