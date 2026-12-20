// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'

import { mayRefresh } from './may-refresh'

const setOnline = (online: boolean) => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online })
}

const focus = (html: string) => {
  document.body.innerHTML = html
  const element = document.body.firstElementChild as HTMLElement
  element.focus()
  return element
}

afterEach(() => {
  document.body.innerHTML = ''
  setOnline(true)
})

describe('mayRefresh', () => {
  it('allows a refresh for an empty document', () => {
    expect(mayRefresh(document)).toBe(true)
  })

  it('blocks while an open dialog element exists', () => {
    document.body.innerHTML = '<dialog open>hi</dialog>'
    expect(mayRefresh(document)).toBe(false)
  })

  it('allows a refresh when the dialog element is closed', () => {
    document.body.innerHTML = '<dialog>hi</dialog>'
    expect(mayRefresh(document)).toBe(true)
  })

  it('blocks while a visible dialog role exists', () => {
    document.body.innerHTML = '<div role="dialog">hi</div>'
    expect(mayRefresh(document)).toBe(false)
  })

  it('blocks while a visible alertdialog role exists', () => {
    document.body.innerHTML = '<div role="alertdialog">hi</div>'
    expect(mayRefresh(document)).toBe(false)
  })

  it('allows a refresh when the dialog role is hidden', () => {
    document.body.innerHTML = '<div role="dialog" hidden>hi</div>'
    expect(mayRefresh(document)).toBe(true)
  })

  it.each([
    '<textarea></textarea>',
    '<input type="text">',
    '<input type="email">',
    '<input type="password">',
    '<input type="search">',
    '<input type="number">',
    '<input type="date">',
    '<input type="tel">',
    '<input type="url">',
    '<input>',
    '<div contenteditable="true"></div>',
  ])('blocks while a focused text entry field exists: %s', (html) => {
    focus(html)
    expect(mayRefresh(document)).toBe(false)
  })

  it.each([
    '<input type="checkbox">',
    '<input type="radio">',
    '<button type="button">ok</button>',
  ])('allows a refresh while a non text control has focus: %s', (html) => {
    focus(html)
    expect(mayRefresh(document)).toBe(true)
  })

  it('allows a refresh when a text entry field exists but is not focused', () => {
    document.body.innerHTML = '<input type="text">'
    expect(mayRefresh(document)).toBe(true)
  })

  it('blocks while the browser is offline', () => {
    setOnline(false)
    expect(mayRefresh(document)).toBe(false)
  })
})
