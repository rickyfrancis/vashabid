import { z } from 'zod'

import { AiRequestError } from './types'

type Schema = z.core.JSONSchema.JSONSchema

/**
 * Refuses a schema that a provider can't keep to (`StructuredRequest` says what it may hold). Some of these would not
 * even fail: for an object with any keys the only answer is `{}`, which is paid for and passes every check.
 */
export function checkSchema(schema: z.ZodType): void {
  let form: Schema
  try {
    form = z.toJSONSchema(schema, { cycles: 'throw' })
  } catch (error) {
    // Zod's words for a type that JSON doesn't have, or a cycle. They name types and keys, no data.
    throw refused((error as Error).message)
  }
  for (const definition of Object.values(form.$defs ?? {})) check(definition as Schema)
  check(form)
}

function check(form: Schema): void {
  if (form.$ref !== undefined || form.enum || form.const !== undefined) return
  const choices = form.anyOf ?? form.oneOf ?? form.allOf
  if (choices) return choices.forEach((choice) => check(choice as Schema))

  const types = [form.type ?? []].flat()
  if (types.length === 0) throw refused('it takes any value')
  if (types.includes('object')) {
    const fields = Object.values(form.properties ?? {})
    if (fields.length === 0 || form.additionalProperties !== false) throw refused('an object must name all its keys: use a list of keys and values')
    fields.forEach((field) => check(field as Schema))
  }
  if (types.includes('array')) {
    if (form.prefixItems) throw refused('it has a tuple: use an object')
    check(form.items as Schema)
  }
}

const refused = (reason: string) => new AiRequestError(`The schema cannot be used: ${reason.split('\n')[0].replace(/\.$/, '')}.`)
