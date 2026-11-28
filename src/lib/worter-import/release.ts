import type { WorterRelease } from './source'

/**
 * The Wörter release every environment imports by default. The hash is the
 * SHA-256 of the release's `worter.db.gz`, from the release's `SHA256SUMS`.
 * To import a newer Wörter version, change both together.
 */
export const pinnedWorterRelease: WorterRelease = {
  asset: 'worter.db.gz',
  repository: 'rickyfrancis/worter',
  sha256: 'a151e66cb0d6e5eed2bdf863cccea5214e02c5f9e7dd7a5ff0b022c0d128f116',
  tag: 'db-2026-11-28-examples-cefr',
}
