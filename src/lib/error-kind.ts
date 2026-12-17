/** The codes of an error, such as `EENVELOPE 550`, or its name: for a log that must not hold what a visitor sent. */
export function kindOf(error: unknown): string {
  const { cause, code, name, responseCode } = (error ?? {}) as Record<string, unknown>
  const codes = [code, responseCode, (cause as { code?: unknown } | undefined)?.code].filter((part) => /^\w+$/.test(String(part ?? '')))
  return codes.length > 0 ? codes.join(' ') : String(name ?? 'unknown')
}
