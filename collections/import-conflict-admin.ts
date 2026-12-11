import type { CollectionConfig, Field } from 'payload'

import { bundleCollections } from '../src/lib/worter-import/bundle'

/**
 * The open import conflict above a document's fields: what Wörter would
 * change, field by field, with "take Wörter's version" and "keep mine".
 */
export const importConflictBannerField: Field = {
  name: 'importConflict',
  type: 'ui',
  admin: {
    components: { Field: '/src/components/admin/import-conflicts/conflict-banner#ImportConflictBanner' },
  },
  label: 'Import conflict',
}

const imported = new Set<string>(bundleCollections)

/**
 * Every collection the Wörter import writes gets the conflict banner as its
 * first field and the open-conflict mark as a list column; other
 * collections are left as they are. Applied once, where the config lists
 * the collections.
 */
export function withImportConflictAdmin(collections: CollectionConfig[]): CollectionConfig[] {
  return collections.map((collection) => {
    if (!imported.has(collection.slug)) return collection
    const columns = collection.admin?.defaultColumns
    return {
      ...collection,
      admin: {
        ...collection.admin,
        ...(columns ? { defaultColumns: [...columns, 'openImportConflict'] } : {}),
      },
      fields: [importConflictBannerField, ...collection.fields],
    }
  })
}
