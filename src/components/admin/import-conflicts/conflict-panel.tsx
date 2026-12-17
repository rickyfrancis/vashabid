import type { ConflictView } from '@/lib/worter-import/conflict-view'
import { ConflictActionButtons } from './conflict-action-buttons'

/** How many changed fields the panel lists; a word's forms can change by the hundred. */
const SHOWN_CHANGES = 50

const closed: Record<string, (source: string) => string> = {
  kept: (source) => `Kept: the editor kept their version; the same values of ${source} will not raise it again.`,
  taken: (source) => `Taken: ${source}'s version was applied; the editor's version is in the history.`,
  withdrawn: (source) =>
    `Withdrawn: a later import closed it (the document was no longer edited, or ${source} no longer differs or dropped it).`,
}

function when(iso: null | string): string {
  return iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : ''
}

/**
 * An import conflict as the admin shows it: above the conflicted document's
 * fields, and on the conflict's own page (`showDocument`). While open it
 * lists what Wörter would change, field by field, with the conflict actions.
 */
export function ConflictPanel({
  onDone,
  showDocument = false,
  view,
}: {
  /** After an action; the buttons reload the page by default. */
  onDone?: () => void
  showDocument?: boolean
  view: ConflictView
}) {
  const open = view.status === 'open'
  const shown = view.changes.slice(0, SHOWN_CHANGES)
  const more = view.changes.length - shown.length

  return (
    <section aria-label="Import conflict" className="import-conflict">
      <strong className="import-conflict__title">
        {open ? `Import conflict: ${view.source} ${view.worterVersion} brings other values` : 'Import conflict'}
      </strong>
      {open ? (
        <p>
          This document was edited in Vashabid, so the import left it as it is. Take {view.source}&apos;s
          version to apply its values (your version stays in the history), or keep yours: the same values will not
          raise this again. A document with an unpublished draft gets the change on its draft.
        </p>
      ) : (
        <p>
          {closed[view.status]?.(view.source) ?? view.status}
          {view.resolvedAt ? ` (${when(view.resolvedAt)})` : ''}
        </p>
      )}
      {showDocument && view.document ? (
        <p>
          <a href={view.document.adminURL}>Open the document ({view.document.label})</a>
        </p>
      ) : null}
      {open && shown.length > 0 ? (
        <div className="import-conflict__changes">
          <table>
            <thead>
              <tr>
                <th scope="col">Field</th>
                <th scope="col">Now</th>
                <th scope="col">{view.source === 'Wörter' ? 'Wörter' : 'Exam bundle'}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((change) => (
                <tr key={change.path}>
                  <th scope="row">{change.path}</th>
                  <td>{change.current}</td>
                  <td>{change.incoming}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {more > 0 ? <p>… and {more} more changed fields.</p> : null}
        </div>
      ) : null}
      {open ? (
        <ConflictActionButtons
          conflictID={view.conflictID}
          incomingFingerprint={view.incomingFingerprint}
          onDone={onDone}
          source={view.source}
        />
      ) : null}
    </section>
  )
}
