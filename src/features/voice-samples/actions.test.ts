// @vitest-environment node
import { beforeEach, expect, test, vi } from 'vitest'

const server = vi.hoisted(() => ({ getVisitor: vi.fn(), remove: vi.fn() }))
vi.mock('./voice-samples.server', () => ({ getVisitor: server.getVisitor, voiceSampleService: () => ({ delete: server.remove }) }))

const { deleteVoiceSample } = await import('./actions')

beforeEach(() => {
  server.remove.mockReset().mockResolvedValue('deleted')
})

test('learners delete their own samples, also when an admin has switched the page off for them', async () => {
  for (const mayRecord of [true, false]) {
    server.getVisitor.mockResolvedValueOnce({ admin: false, id: 7, mayRecord })
    expect(await deleteVoiceSample(3)).toBe('deleted')
  }
  expect(server.remove.mock.calls).toEqual([[7, 3], [7, 3]])
})

test('a visitor deletes nothing', async () => {
  server.getVisitor.mockResolvedValueOnce(null)
  expect(await deleteVoiceSample(3)).toBe('signed-out')
  expect(server.remove).not.toHaveBeenCalled()
})
