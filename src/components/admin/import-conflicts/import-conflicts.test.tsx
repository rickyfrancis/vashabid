import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'

import type { ConflictView } from '@/lib/worter-import/conflict-view'
import { ConflictActionButtons } from './conflict-action-buttons'
import { ConflictPanel } from './conflict-panel'
import { ConflictDocumentCell } from './conflict-document-cell'
import { ImportMarkCell } from './import-mark-cell'

const openView: ConflictView = {
  changes: [
    { current: 'man (adult male)', incoming: 'man, husband, guy', path: 'English terms' },
    { current: '81', incoming: '82', path: 'Rank' },
  ],
  conflictID: 12,
  document: { adminURL: '/admin/collections/words/5', label: 'Words' },
  incomingFingerprint: 'f1',
  raisedAt: '2026-12-11T08:00:00.000Z',
  resolvedAt: null,
  resolvedBy: null,
  status: 'open',
  title: 'der Mann',
  source: 'Wörter',
  worterVersion: 'db-2026-12-01',
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the conflict panel', () => {
  test('shows the conflict and, field by field, the current and the incoming value', () => {
    render(<ConflictPanel view={openView} />)

    const panel = screen.getByRole('region', { name: 'Import conflict' })
    expect(panel).toHaveTextContent('Wörter db-2026-12-01 brings other values')
    const rows = within(panel).getAllByRole('row')
    expect(rows.map((row) => row.textContent)).toEqual([
      'FieldNowWörter',
      'English termsman (adult male)man, husband, guy',
      'Rank8182',
    ])
    expect(within(panel).getByRole('button', { name: "Take Wörter's version" })).toBeVisible()
    expect(within(panel).getByRole('button', { name: 'Keep mine' })).toBeVisible()
  })

  test('names the exam bundle where that brings the values', () => {
    render(<ConflictPanel view={{ ...openView, source: 'the exam bundle', worterVersion: '1f2e3d4c5b6a' }} />)

    const panel = screen.getByRole('region', { name: 'Import conflict' })
    expect(panel).toHaveTextContent('Import conflict: the exam bundle 1f2e3d4c5b6a brings other values')
    expect(panel).not.toHaveTextContent('Wörter')
    expect(within(panel).getByRole('button', { name: "Take the exam bundle's version" })).toBeVisible()
  })

  test('on the conflict page it links the document', () => {
    render(<ConflictPanel showDocument view={openView} />)

    expect(screen.getByRole('link', { name: 'Open the document (Words)' })).toHaveAttribute(
      'href',
      '/admin/collections/words/5',
    )
  })

  test('shows at most 50 changes and says how many more there are', () => {
    const changes = Array.from({ length: 53 }, (_, index) => ({ current: 'a', incoming: 'b', path: `Forms ${index + 1}` }))
    render(<ConflictPanel view={{ ...openView, changes }} />)

    expect(screen.getAllByRole('row')).toHaveLength(51)
    expect(screen.getByText('… and 3 more changed fields.')).toBeVisible()
  })

  test('a closed conflict offers no action and says how it was resolved', () => {
    render(
      <ConflictPanel
        showDocument
        view={{ ...openView, changes: [], resolvedAt: '2026-12-11T09:00:00.000Z', status: 'kept' }}
      />,
    )

    expect(screen.getByRole('region', { name: 'Import conflict' })).toHaveTextContent(
      'Kept: the editor kept their version',
    )
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('the conflict action buttons', () => {
  test.each([
    ["Take Wörter's version", 'take'],
    ['Keep mine', 'keep'],
  ])("%s posts the incoming values' fingerprint the panel shows, then reloads the page", async (label, action) => {
    const fetchMock = vi.fn(async () => Response.json({ status: 'taken' }))
    const reload = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    render(<ConflictPanel onDone={reload} view={openView} />)

    fireEvent.click(screen.getByRole('button', { name: label }))

    await waitFor(() => expect(reload).toHaveBeenCalled())
    expect(fetchMock).toHaveBeenCalledWith(`/api/import-conflicts/12/${action}`, {
      body: JSON.stringify({ incomingFingerprint: 'f1' }),
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
    })
  })

  test('a refused action shows why, and the buttons stay', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ error: 'This import conflict is withdrawn, no longer open.' }, { status: 409 }),
      ),
    )
    const reload = vi.fn()
    render(<ConflictActionButtons conflictID={12} incomingFingerprint="f1" onDone={reload} source="Wörter" />)

    fireEvent.click(screen.getByRole('button', { name: 'Keep mine' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('This import conflict is withdrawn, no longer open.')
    expect(reload).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Keep mine' })).toBeEnabled()
  })
})

describe('the mark in a list', () => {
  test('marks an open import conflict and an edited document, and nothing otherwise', () => {
    const { rerender } = render(<ImportMarkCell cellData field={{ name: 'openImportConflict' }} />)
    expect(screen.getByText('Import conflict')).toBeVisible()

    rerender(<ImportMarkCell cellData field={{ name: 'edited' }} />)
    expect(screen.getByText('Edited')).toBeVisible()

    rerender(<ImportMarkCell cellData={false} field={{ name: 'edited' }} />)
    expect(screen.queryByText('Edited')).toBeNull()
  })
})

describe('the document column of the import conflicts list', () => {
  test('links the conflicted document in the admin', () => {
    render(<ConflictDocumentCell cellData={{ relationTo: 'topic-tags', value: 2 }} rowData={{ title: 'Essen und Trinken' }} />)

    expect(screen.getByRole('link', { name: 'Topic tags 2' })).toHaveAttribute('href', '/admin/collections/topic-tags/2')
  })

  test("links a global's page when the conflict is on a global", () => {
    render(<ConflictDocumentCell cellData={null} rowData={{ collection: 'cefr-milestones' }} />)

    expect(screen.getByRole('link', { name: 'cefr-milestones' })).toHaveAttribute('href', '/admin/globals/cefr-milestones')
  })

  test('shows a deleted document without a link when its conflict is on a collection', () => {
    render(<ConflictDocumentCell cellData={null} rowData={{ collection: 'words' }} />)

    expect(screen.getByText('Words (deleted)')).toBeVisible()
    expect(screen.queryByRole('link')).toBeNull()
  })
})
