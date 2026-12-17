import type { Field, FieldAccess } from 'payload'

import { isAdminOrEditorField } from '../access'

/** Written only by the Wörter import (`overrideAccess`) and its save hook. */
const writtenByWorterImport: FieldAccess = () => false

/** Editorial bookkeeping: not part of the public API. */
/** A mark in a list ("Edited", "Import conflict") instead of a bare checkbox value. */
const markCell = { Cell: '/src/components/admin/import-conflicts/import-mark-cell#ImportMarkCell' }

const readOnlyAccess = {
  create: writtenByWorterImport,
  read: isAdminOrEditorField,
  update: writtenByWorterImport,
}

/**
 * The fields every imported collection keeps for the re-import rules
 * (ADR 0001): the fingerprint and the fields it covers, the edited flag, the open import conflict and
 * whether the import archived the document. Read-only in the admin. The
 * descriptions name the import the collection belongs to.
 */
export function createImportBookkeepingFields({ importName = 'Wörter import', source = 'Wörter version' } = {}): Field[] {
  return [
    {
      name: 'importFingerprint',
      type: 'text',
      access: readOnlyAccess,
      admin: {
        description: `A hash of the values the last ${importName} wrote.`,
        readOnly: true,
      },
      label: 'Import fingerprint',
    },
    {
      name: 'importFingerprintFields',
      type: 'json',
      access: readOnlyAccess,
      admin: {
        description:
          'The imported fields the fingerprint covers. A field a later import adds is not in it, so it does not make the document edited.',
        readOnly: true,
      },
      label: 'Fingerprinted fields',
      typescriptSchema: [() => ({ type: 'array', items: { type: 'string' } })],
    },
    {
      name: 'edited',
      type: 'checkbox',
      access: readOnlyAccess,
      admin: {
        components: markCell,
        description:
          `Changed in Vashabid since the last ${importName} (or an unpublished draft is waiting). The next import leaves it as it is.`,
        readOnly: true,
      },
      defaultValue: false,
      index: true,
      label: 'Edited',
    },
    {
      name: 'openImportConflict',
      type: 'checkbox',
      access: readOnlyAccess,
      admin: {
        components: markCell,
        description:
          `A newer ${importName} brings other values for this edited document: see the conflict above the fields.`,
        readOnly: true,
      },
      defaultValue: false,
      index: true,
      label: 'Open import conflict',
    },
    {
      name: 'archivedByImport',
      type: 'checkbox',
      access: readOnlyAccess,
      admin: {
        description:
          `Archived because the ${source} no longer has it; restored if a later version brings it back.`,
        readOnly: true,
      },
      defaultValue: false,
      label: 'Archived by the import',
    },
  ]
}
