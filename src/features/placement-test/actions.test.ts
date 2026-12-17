// @vitest-environment node
import { expect, test, vi } from 'vitest'

const next = vi.hoisted(() => vi.fn())

vi.mock('./repository', () => ({ PayloadPlacementWords: class {} }))
vi.mock('./service', () => ({
  PlacementTestService: class {
    next = next
  },
}))

import { nextPlacementQuestion } from './actions'

test('a failure is logged as its kind, without anything the visitor sent', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  // As the database reports it: the message holds the values of the query.
  const cause = Object.assign(new Error('connection lost'), { code: 'ECONNRESET' })
  next.mockRejectedValue(new Error('Failed query: select … params: 987654', { cause }))

  expect(await nextPlacementQuestion({ answers: [{ choice: 'my choice', wordId: 987654 }] })).toEqual({
    kind: 'error',
  })
  expect(log).toHaveBeenCalledOnce()
  expect(String(log.mock.calls[0])).toContain('ECONNRESET')
  expect(log.mock.calls.flat().every((part) => typeof part === 'string')).toBe(true)
  expect(String(log.mock.calls[0])).not.toMatch(/987654|my choice/)
})
