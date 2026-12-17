const KEPT = Symbol.for('vashabid.once-per-process')

/**
 * Makes something the first time it is asked for by this name, and answers the same from then on, in the whole process.
 *
 * A variable of a module is not enough for what counts for everybody: the server loads a module again for each bundle
 * that has it. Payload keeps the config of whichever bundle starts it first (the instrumentation, the API or a page),
 * so its hooks and endpoints count in that bundle's variables, and the site's own actions in another's.
 */
export function oncePerProcess<T>(name: string, make: () => T): T {
  const everywhere = globalThis as { [KEPT]?: Map<string, unknown> }
  const kept = (everywhere[KEPT] ??= new Map())
  if (!kept.has(name)) kept.set(name, make())
  return kept.get(name) as T
}
