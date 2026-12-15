/**
 * What an `HTTPS_ONLY` value says: on for `true`, off for `false`, unset and empty. Any other value is refused: a
 * mistake must not be read as "off".
 */
export function parseHttpsOnly(setting: string | undefined): boolean {
  if (!setting || setting === 'false') return false
  if (setting === 'true') return true

  throw new Error(
    `HTTPS_ONLY is not valid: ${JSON.stringify(setting)}. Write "true" to have browsers use only HTTPS for this host ` +
      'name, on every port, for a year. Write "false" or leave it empty to leave that open.',
  )
}

/**
 * Whether the answer to a request tells the browser to use only HTTPS from now on: `HTTPS_ONLY` is on and the visitor
 * came over HTTPS. Read on every call, so one build serves any setting.
 *
 * The proxy that ends TLS says how they came. With several in a row, the first entry is the visitor's connection.
 */
export function isHttpsOnly(headers: Headers, setting = process.env.HTTPS_ONLY): boolean {
  const [proto] = (headers.get('x-forwarded-proto') ?? '').split(',')
  return parseHttpsOnly(setting) && proto.trim().toLowerCase() === 'https'
}
