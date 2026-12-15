import type { Field, FieldHook } from 'payload'

/**
 * Works around a Payload 3 bug that erased what only the Wörter import may
 * write when it sits in a group inside an array (the words of a
 * collocation's example) or in a group inside a group.
 *
 * An update that leaves such an array out gets the stored rows as its
 * value, but Payload copies them only one level deep: the row's group is the
 * same object in the update and in the stored document. Field access then
 * deletes the import-only field from that shared group, so it is gone from
 * the stored document too, and Payload's fallback to the stored value finds
 * nothing: the field is saved empty. Any API update by an editor or admin
 * that left a word's relations out emptied every example's words.
 *
 * Payload 3.96 no longer loses them in our tests; the hook stays as a safeguard.
 *
 * The hook deep-copies the value of such an array or group before Payload
 * goes into it, so the fallback finds the stored value again.
 */
const copyNestedValue: FieldHook = ({ value }) =>
  value !== null && typeof value === 'object' ? structuredClone(value) : undefined

const isRestricted = (field: Field) =>
  'access' in field && field.access !== undefined && (field.access.create !== undefined || field.access.update !== undefined)

/** The fields a field holds, through rows, collapsibles and tabs. */
function children(field: Field): Field[] {
  if (field.type === 'tabs') return field.tabs.flatMap((tab) => tab.fields)
  if ('fields' in field && Array.isArray(field.fields)) return field.fields
  return []
}

const holdsData = (field: Field) => field.type === 'array' || field.type === 'group' || field.type === 'blocks'

/** Whether an access-restricted field sits somewhere inside a group or array below these fields. */
function restrictedInNested(fields: Field[]): boolean {
  return fields.some((field) =>
    holdsData(field) ? restrictedBelow(children(field)) : restrictedInNested(children(field)),
  )
}

function restrictedBelow(fields: Field[]): boolean {
  return fields.some((field) => isRestricted(field) || restrictedBelow(children(field)))
}

function keepNested(fields: Field[]): Field[] {
  return fields.map((field) => {
    if (field.type === 'tabs') {
      return { ...field, tabs: field.tabs.map((tab) => ({ ...tab, fields: keepNested(tab.fields) })) }
    }
    if (!('fields' in field) || !Array.isArray(field.fields)) return field
    const kept = { ...field, fields: keepNested(field.fields) } as Field
    if ((field.type !== 'array' && field.type !== 'group') || !restrictedInNested(field.fields)) return kept
    const hooks = 'hooks' in field ? field.hooks : undefined
    return { ...kept, hooks: { ...hooks, beforeValidate: [copyNestedValue, ...(hooks?.beforeValidate ?? [])] } } as Field
  })
}

/** The collection or global with every array or group that holds a nested import-only field copied deeply on update. */
export function withNestedFieldsKept<Config extends { fields: Field[] }>(config: Config): Config {
  return { ...config, fields: keepNested(config.fields) }
}
