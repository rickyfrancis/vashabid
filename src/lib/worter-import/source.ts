import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'

import type { WorterSource } from './prepare'
import { pinnedWorterRelease } from './release'

/** A Wörter `db-*` GitHub release and the SHA-256 of its database asset. */
export interface WorterRelease {
  asset: string
  repository: string
  sha256: string
  tag: string
}

export interface ResolvedWorterDatabase {
  databasePath: string
  source: WorterSource
}

export interface ResolveOptions {
  /** Where downloads are kept (git-ignored). */
  cacheDirectory: string
  env: Record<string, string | undefined>
  fetch?: typeof fetch
  readToken?: () => string | undefined
  release?: WorterRelease
}

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex')
}

/** `GITHUB_TOKEN`, else the GitHub CLI's token when `gh` is signed in. */
export function defaultReadToken(
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  if (env.GITHUB_TOKEN) return env.GITHUB_TOKEN
  try {
    return (
      execFileSync('gh', ['auth', 'token'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim() || undefined
    )
  } catch {
    return undefined
  }
}

async function download(
  release: WorterRelease,
  token: string,
  fetchImpl: typeof fetch,
): Promise<Buffer> {
  const headers = {
    authorization: `Bearer ${token}`,
    'x-github-api-version': '2022-11-28',
  }
  const releaseResponse = await fetchImpl(
    `https://api.github.com/repos/${release.repository}/releases/tags/${release.tag}`,
    { headers: { ...headers, accept: 'application/vnd.github+json' } },
  )
  if (!releaseResponse.ok) {
    throw new Error(
      `Wörter release ${release.tag} not found (HTTP ${releaseResponse.status})`,
    )
  }
  const { assets } = (await releaseResponse.json()) as {
    assets: { name: string; url: string }[]
  }
  const asset = assets.find((candidate) => candidate.name === release.asset)
  if (!asset) {
    throw new Error(`Wörter release ${release.tag} has no ${release.asset}`)
  }

  const assetResponse = await fetchImpl(asset.url, {
    headers: { ...headers, accept: 'application/octet-stream' },
  })
  if (!assetResponse.ok) {
    throw new Error(
      `Download of ${release.asset} failed (HTTP ${assetResponse.status})`,
    )
  }
  return Buffer.from(await assetResponse.arrayBuffer())
}

function checkHash(bytes: Buffer, release: WorterRelease): void {
  const actual = sha256(bytes)
  if (actual !== release.sha256) {
    throw new Error(
      `SHA-256 mismatch for ${release.tag}/${release.asset}: expected ${release.sha256}, got ${actual}. The import stops.`,
    )
  }
}

/**
 * Finds the Wörter database to import: `WORTER_DB_PATH` when set (used as it
 * is), otherwise the pinned release, downloaded once and checked by SHA-256.
 */
export async function resolveWorterDatabase({
  cacheDirectory,
  env,
  fetch: fetchImpl = fetch,
  readToken = () => defaultReadToken(env),
  release = pinnedWorterRelease,
}: ResolveOptions): Promise<ResolvedWorterDatabase> {
  const localPath = env.WORTER_DB_PATH?.trim()
  if (localPath) {
    const hash = sha256(readFileSync(localPath))
    return {
      databasePath: localPath,
      source: { sha256: hash, version: `local:${hash.slice(0, 12)}` },
    }
  }

  const releaseDirectory = path.join(cacheDirectory, release.tag)
  const gzipPath = path.join(releaseDirectory, release.asset)
  const databasePath = path.join(releaseDirectory, 'worter.db')
  const source = { sha256: release.sha256, version: release.tag }

  // Only the archive's hash is pinned, so the database prepare reads is always
  // unpacked from a verified archive, never reused from an earlier run.
  const cachedBytes = existsSync(gzipPath) ? readFileSync(gzipPath) : null
  let gzipBytes: Buffer
  if (cachedBytes && sha256(cachedBytes) === release.sha256) {
    gzipBytes = cachedBytes
  } else {
    const token = readToken()
    if (!token) {
      throw new Error(
        `Wörter is a private repository: set GITHUB_TOKEN (or sign in with \`gh auth login\`) to download ${release.tag}, or set WORTER_DB_PATH to a local Wörter database.`,
      )
    }
    gzipBytes = await download(release, token, fetchImpl)
    checkHash(gzipBytes, release)
  }

  mkdirSync(releaseDirectory, { recursive: true })
  writeFileSync(gzipPath, gzipBytes)
  // Unpack beside the target and rename, so a failed unpack leaves no database.
  const partialPath = `${databasePath}.partial`
  writeFileSync(partialPath, gunzipSync(gzipBytes))
  renameSync(partialPath, databasePath)

  return { databasePath, source }
}
