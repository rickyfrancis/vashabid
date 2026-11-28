// @vitest-environment node
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import { describe, expect, test, vi } from 'vitest'

import { pinnedWorterRelease } from './release'
import { resolveWorterDatabase, type WorterRelease } from './source'

const databaseBytes = Buffer.from('SQLite format 3\u0000 pretend Wörter database')
const gzipBytes = gzipSync(databaseBytes)
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

function directory(): string {
  return mkdtempSync(path.join(tmpdir(), 'worter-source-'))
}

function release(hash: string): WorterRelease {
  return {
    asset: 'worter.db.gz',
    repository: 'rickyfrancis/worter',
    sha256: hash,
    tag: 'db-test',
  }
}

/** GitHub's release API and its asset download, faked. */
function githubFetch(bytes: Buffer = gzipBytes) {
  return vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const href = String(url)
    if (href === 'https://api.github.com/repos/rickyfrancis/worter/releases/tags/db-test') {
      return Response.json({
        assets: [
          { name: 'SHA256SUMS', url: 'https://api.github.com/assets/1' },
          { name: 'worter.db.gz', url: 'https://api.github.com/assets/2' },
        ],
      })
    }
    if (href === 'https://api.github.com/assets/2') {
      expect(new Headers(init?.headers).get('accept')).toBe('application/octet-stream')
      return new Response(new Uint8Array(bytes))
    }
    return new Response('not found', { status: 404 })
  })
}

describe('Wörter source: the pinned release', () => {
  test('is the release recorded in the config', () => {
    expect(pinnedWorterRelease).toEqual({
      asset: 'worter.db.gz',
      repository: 'rickyfrancis/worter',
      sha256: 'a151e66cb0d6e5eed2bdf863cccea5214e02c5f9e7dd7a5ff0b022c0d128f116',
      tag: 'db-2026-11-28-examples-cefr',
    })
  })

  test('is downloaded with the token, checked against its SHA-256 and unpacked', async () => {
    const fetch = githubFetch()

    const resolved = await resolveWorterDatabase({
      cacheDirectory: directory(),
      env: {},
      fetch,
      readToken: () => 'secret-token',
      release: release(sha256(gzipBytes)),
    })

    expect(resolved.source).toEqual({ sha256: sha256(gzipBytes), version: 'db-test' })
    expect(readFileSync(resolved.databasePath)).toEqual(databaseBytes)
    expect(
      new Headers(fetch.mock.calls[0][1]?.headers).get('authorization'),
    ).toBe('Bearer secret-token')
  })

  test('a wrong hash stops the import and leaves no database behind', async () => {
    const cacheDirectory = directory()

    await expect(
      resolveWorterDatabase({
        cacheDirectory,
        env: {},
        fetch: githubFetch(gzipSync(Buffer.from('tampered'))),
        readToken: () => 'secret-token',
        release: release(sha256(gzipBytes)),
      }),
    ).rejects.toThrow(/SHA-256 mismatch/)
    expect(existsSync(path.join(cacheDirectory, 'db-test', 'worter.db'))).toBe(false)
  })

  test('a cached download whose hash still matches is not fetched again', async () => {
    const cacheDirectory = directory()
    const options = {
      cacheDirectory,
      env: {},
      readToken: () => 'secret-token',
      release: release(sha256(gzipBytes)),
    }
    await resolveWorterDatabase({ ...options, fetch: githubFetch() })
    const fetch = githubFetch()

    const resolved = await resolveWorterDatabase({ ...options, fetch })

    expect(fetch).not.toHaveBeenCalled()
    expect(readFileSync(resolved.databasePath)).toEqual(databaseBytes)
  })

  test('a changed unpacked database in the cache is never imported: it is unpacked again from the verified archive', async () => {
    const cacheDirectory = directory()
    const options = {
      cacheDirectory,
      env: {},
      readToken: () => 'secret-token',
      release: release(sha256(gzipBytes)),
    }
    const first = await resolveWorterDatabase({ ...options, fetch: githubFetch() })
    writeFileSync(first.databasePath, 'corrupted or edited by hand')
    const fetch = githubFetch()

    const resolved = await resolveWorterDatabase({ ...options, fetch })

    expect(readFileSync(resolved.databasePath)).toEqual(databaseBytes)
    expect(fetch).not.toHaveBeenCalled()
  })

  test('a changed archive in the cache is downloaded again and checked', async () => {
    const cacheDirectory = directory()
    const options = {
      cacheDirectory,
      env: {},
      readToken: () => 'secret-token',
      release: release(sha256(gzipBytes)),
    }
    await resolveWorterDatabase({ ...options, fetch: githubFetch() })
    writeFileSync(path.join(cacheDirectory, 'db-test', 'worter.db.gz'), gzipSync(Buffer.from('other')))
    const fetch = githubFetch()

    const resolved = await resolveWorterDatabase({ ...options, fetch })

    expect(fetch).toHaveBeenCalled()
    expect(readFileSync(resolved.databasePath)).toEqual(databaseBytes)
  })

  test('without a token it says how to provide one', async () => {
    await expect(
      resolveWorterDatabase({
        cacheDirectory: directory(),
        env: {},
        fetch: githubFetch(),
        readToken: () => undefined,
        release: release(sha256(gzipBytes)),
      }),
    ).rejects.toThrow(/GITHUB_TOKEN/)
  })
})

describe('Wörter source: a local file', () => {
  test('WORTER_DB_PATH is used as it is: no download, no hash check, its own hash as the version', async () => {
    const localPath = path.join(directory(), 'worter.db')
    writeFileSync(localPath, databaseBytes)
    const fetch = githubFetch()

    const resolved = await resolveWorterDatabase({
      cacheDirectory: directory(),
      env: { WORTER_DB_PATH: localPath },
      fetch,
      readToken: () => undefined,
    })

    expect(fetch).not.toHaveBeenCalled()
    expect(resolved).toEqual({
      databasePath: localPath,
      source: {
        sha256: sha256(databaseBytes),
        version: `local:${sha256(databaseBytes).slice(0, 12)}`,
      },
    })
  })
})
