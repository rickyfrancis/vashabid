import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@/test/render'
import { useState } from 'react'
import { Dialog, Sheet, ToastProvider, useToast } from '.'

// jsdom has no modal <dialog>: this stand-in keeps the parts of the behaviour the components rely on.
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  // As in a browser, the close event comes in a later task than the call.
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open')
    setTimeout(() => this.dispatchEvent(new Event('close')), 0)
  }
})
afterEach(() => vi.useRealTimers())

describe('Dialog', () => {
  it('opens as a modal when asked and is named by its title', () => {
    render(<Dialog open title="Delete the draft?" onClose={() => {}}>This cannot be undone.</Dialog>)
    const dialog = screen.getByRole('dialog', { name: 'Delete the draft?', hidden: true })
    expect(dialog).toHaveAttribute('open')
    expect(dialog).toHaveTextContent('This cannot be undone.')
  })

  it('stays closed until asked', () => {
    render(<Dialog open={false} title="Hidden" onClose={() => {}}>x</Dialog>)
    expect(screen.getByRole('dialog', { hidden: true })).not.toHaveAttribute('open')
  })

  it('tells the owner when it closes, by Escape as much as by a button', () => {
    const onClose = vi.fn()
    render(<Dialog open title="T" onClose={onClose}>x</Dialog>)
    fireEvent(screen.getByRole('dialog', { hidden: true }), new Event('close'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('an alert dialog says so', () => {
    render(<Dialog open style="alert" title="T" onClose={() => {}}>x</Dialog>)
    expect(screen.getByRole('alertdialog', { hidden: true })).toBeInTheDocument()
  })
})

describe('Dialog, closing', () => {
  const later = () => new Promise((resolve) => setTimeout(resolve, 5))

  it('does not report a close the owner asked for itself, even though the event comes later', async () => {
    const onClose = vi.fn()
    const { rerender } = render(<Dialog open title="T" onClose={onClose}>x</Dialog>)
    rerender(<Dialog open={false} title="T" onClose={onClose}>x</Dialog>)
    await act(later)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('reports a close the person made (Escape) once, and again after it was reopened and closed by hand', async () => {
    const onClose = vi.fn()
    function Owner() {
      const [open, setOpen] = useState(true)
      return (
        <>
          <button onClick={() => setOpen(true)}>again</button>
          <Dialog open={open} title="T" onClose={() => { onClose(); setOpen(false) }}>x</Dialog>
        </>
      )
    }
    render(<Owner />)
    const dialog = screen.getByRole('dialog', { hidden: true })
    fireEvent(dialog, new Event('close'))
    await act(later)
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByText('again'))
    fireEvent(screen.getByRole('dialog', { hidden: true }), new Event('close'))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  function clickAt(dialog: HTMLElement, x: number, y: number) {
    dialog.getBoundingClientRect = () => ({ left: 100, top: 100, right: 500, bottom: 400, width: 400, height: 300, x: 100, y: 100, toJSON() {} })
    fireEvent.click(dialog, { clientX: x, clientY: y })
  }

  it('closes a card dialog from a click on the backdrop, not from a click on its padding', () => {
    const onClose = vi.fn()
    render(<Dialog open title="T" onClose={onClose}>x</Dialog>)
    const dialog = screen.getByRole('dialog', { hidden: true })
    clickAt(dialog, 110, 110)
    expect(onClose).not.toHaveBeenCalled()
    clickAt(dialog, 20, 20)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('never closes an alert dialog from the backdrop', () => {
    const onClose = vi.fn()
    render(<Dialog open style="alert" title="T" onClose={onClose}>x</Dialog>)
    clickAt(screen.getByRole('alertdialog', { hidden: true }), 20, 20)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('gives focus back to what opened it when it goes while open', () => {
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()
    const { unmount } = render(<Dialog open title="T" onClose={() => {}}>x</Dialog>)
    ;(document.activeElement as HTMLElement | null)?.blur()
    unmount()
    expect(document.activeElement).toBe(opener)
    opener.remove()
  })
})

describe('Sheet', () => {
  it('is a modal dialog with a title and a close button', () => {
    const onClose = vi.fn()
    render(<Sheet open title="Settings" closeLabel="Close" onClose={onClose}>body</Sheet>)
    expect(screen.getByRole('dialog', { name: 'Settings', hidden: true })).toHaveAttribute('open')
    fireEvent.click(screen.getByRole('button', { name: 'Close', hidden: true }))
    expect(onClose).toHaveBeenCalled()
  })
})

describe('Toast', () => {
  function Trigger() {
    const toast = useToast()
    return <button onClick={() => toast('Saved')}>go</button>
  }

  it('announces a message politely and takes it away after a while', () => {
    vi.useFakeTimers()
    render(<ToastProvider dismissLabel="Dismiss"><Trigger /></ToastProvider>)
    fireEvent.click(screen.getByText('go'))
    expect(screen.getByRole('status')).toHaveTextContent('Saved')
    act(() => void vi.advanceTimersByTime(6000))
    expect(screen.queryByText('Saved')).toBeNull()
  })

  it('can be dismissed by hand', () => {
    render(<ToastProvider dismissLabel="Dismiss"><Trigger /></ToastProvider>)
    fireEvent.click(screen.getByText('go'))
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText('Saved')).toBeNull()
  })
})

describe('the page behind a dialog (#184)', () => {
  const held = () => document.documentElement.style.overflow === 'hidden'
  const two = (outer: boolean, inner: boolean) => (
    <Sheet closeLabel="Close" onClose={() => {}} open={outer} title="Settings">
      <Dialog onClose={() => {}} open={inner} title="Sure?">x</Dialog>
    </Sheet>
  )

  it('stays held until the last of two dialogs has closed, in either order', () => {
    const { rerender } = render(two(true, false))
    rerender(two(true, true))
    rerender(two(true, false))
    expect(held()).toBe(true)
    rerender(two(true, true))
    rerender(two(false, true))
    expect(held()).toBe(true)
    rerender(two(false, false))
    expect(held()).toBe(false)
  })

  it('is let go when open dialogs are taken out of the page, and can be held again', () => {
    const first = render(two(true, true))
    expect(held()).toBe(true)
    first.unmount()
    expect(held()).toBe(false)
    const second = render(two(true, false))
    expect(held()).toBe(true)
    second.unmount()
    expect(held()).toBe(false)
  })

  it('keeps the room of a scrollbar that takes some, so that nothing moves sideways, and only while it is held', () => {
    const { style } = document.documentElement
    const width = vi.spyOn(document.documentElement, 'clientWidth', 'get')
    for (const [clientWidth, kept] of [[window.innerWidth - 15, 'stable'], [window.innerWidth, '']] as const) {
      width.mockReturnValue(clientWidth)
      const open = render(two(true, false))
      expect(style.scrollbarGutter ?? '').toBe(kept)
      open.unmount()
      expect(style.scrollbarGutter ?? '').toBe('')
    }
    width.mockRestore()
  })
})
