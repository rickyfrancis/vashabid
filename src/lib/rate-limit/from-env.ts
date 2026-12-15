/**
 * Reads a non-negative integer override, falling back on anything unusable.
 *
 * The blank check matters: `Number('')` is `0`, so an env var that is present but
 * empty would otherwise set the limit to zero and refuse every submission.
 */
export function positiveIntFromEnv(
  value: string | undefined,
  fallback: number,
): number {
  if (value === undefined || value.trim() === '') return fallback

  const parsed = Number(value)

  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback
}
