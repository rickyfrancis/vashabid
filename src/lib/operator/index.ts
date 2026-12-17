import { z } from 'zod'

/** Who runs this site, for the legal notice and the privacy policy. */
export interface Operator {
  /** The postal address, line by line. */
  address: string[]
  email: string
  name: string
}

const names = ['OPERATOR_NAME', 'OPERATOR_ADDRESS', 'OPERATOR_EMAIL'] as const

/**
 * The operator's details in these environment variables; null when none is set: then the pages say that they have not
 * been entered yet.
 *
 * All or none: a half-filled set is a mistake, and half an address on the legal notice helps nobody.
 */
export function parseOperator(env: Record<string, string | undefined> = process.env): Operator | null {
  const [name, address, email] = names.map((variable) => env[variable]?.trim() ?? '')
  const missing = names.filter((variable) => !env[variable]?.trim())

  if (missing.length === names.length) return null
  if (missing.length > 0) {
    throw new Error(
      `The operator details are incomplete, missing: ${missing.join(', ')}. Set all of ${names.join(', ')}, or none of ` +
        'them.',
    )
  }

  const lines = address.split('|').map((line) => line.trim())
  if (lines.includes('')) {
    throw invalid('OPERATOR_ADDRESS', 'the postal address with | between its lines, such as Example Street 1 | 12345 Example Town')
  }
  if (!z.email().safeParse(email).success) throw invalid('OPERATOR_EMAIL', 'one email address, such as contact@example.com')

  return { address: lines, email, name }
}

function invalid(variable: (typeof names)[number], expected: string) {
  return new Error(`${variable} is not valid. Write ${expected}.`)
}
