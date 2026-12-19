import { describe, expect, test } from 'vitest'

import { maskAddress } from './mask-address'

describe('the address a link is for, as the form shows it (#170)', () => {
  test.each([
    ['rahim@example.com', 'r•••@example.com'],
    // One or two characters are all of it: none is shown.
    ['a@mail.example.org', '•••@mail.example.org'],
    ['ab@example.com', '•••@example.com'],
    ['abc@example.com', 'a•••@example.com'],
    ['no-at-sign', '•••'],
    ['@example.com', '•••@example.com'],
  ])('%s shows as %s', (address, shown) => {
    expect(maskAddress(address)).toBe(shown)
  })
})
