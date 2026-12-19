import { describe, expect, test } from 'vitest'

import { maskAddress } from './mask-address'

describe('the address a link is for, as the form shows it (#170)', () => {
  test.each([
    ['rahim@example.com', 'r•••@example.com'],
    ['a@mail.example.org', 'a•••@mail.example.org'],
    ['no-at-sign', '•••'],
    ['@example.com', '•••@example.com'],
  ])('%s shows as %s', (address, shown) => {
    expect(maskAddress(address)).toBe(shown)
  })
})
