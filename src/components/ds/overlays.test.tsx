import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@/test/render'
import { Dialog, Sheet, ToastProvider, useToast } from '.'

// jsdom has no modal <dialog>: this stand-in keeps the parts of the behaviour the components rely on.
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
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
