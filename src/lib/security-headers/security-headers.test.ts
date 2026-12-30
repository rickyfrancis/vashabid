import { createHash } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { contentSecurityPolicy, permissionsPolicy } from './security-headers'

/** A policy as the browser reads it: what each directive allows. */
function directives(policy: string) {
  return Object.fromEntries(policy.split('; ').map((directive) => {
    const [name, ...sources] = directive.split(' ')
    return [name, sources]
  }))
}

describe("the site's content security policy", () => {
  it('allows only what the site uses', () => {
    expect(directives(contentSecurityPolicy('site', { development: false, nonce: 'abc' }))).toEqual({
      'base-uri': ["'none'"],
      'connect-src': ["'self'"],
      'default-src': ["'none'"],
      'font-src': ["'self'"],
      'form-action': ["'self'"],
      'frame-ancestors': ["'none'"],
      'img-src': ["'self'"],
      // The installable app (#169): its manifest, and the service worker, which is a file of this site.
      'manifest-src': ["'self'"],
      'media-src': ['https://upload.wikimedia.org', 'https://tatoeba.org'],
      'script-src': ["'self'", "'nonce-abc'"],
      'style-src': ["'self'", "'unsafe-inline'"],
      'worker-src': ["'self'"],
    })
  })

  it.each(['/en/shadowing', '/bn/shadowing'])('also lets %s play what the learner recorded there (#87), and nothing more', (pathname) => {
    const policy = directives(contentSecurityPolicy('site', { development: false, nonce: 'abc', pathname }))
    const others = directives(contentSecurityPolicy('site', { development: false, nonce: 'abc', pathname: '/en' }))

    expect(policy).toEqual({ ...others, 'media-src': ['https://upload.wikimedia.org', 'https://tatoeba.org', 'blob:'] })
  })

  it.each(['/en/exams/dtz-b1/voice-samples', '/bn/exams/dtz-b1/voice-samples', '/en/exams/dtz-b1/practise/speaking/12/record', '/bn/exams/dtz-b1/practise/speaking/3/record', '/en/exams/dtz-b1/mock/4/speaking/12/record'])('also lets %s play the samples recorded and sent there (#133), and nothing more', (pathname) => {
    const policy = directives(contentSecurityPolicy('site', { development: false, nonce: 'abc', pathname }))
    const others = directives(contentSecurityPolicy('site', { development: false, nonce: 'abc', pathname: '/en' }))

    // The words' recordings too: the browser keeps this policy when a `Link` leads on to a word.
    expect(policy).toEqual({ ...others, 'media-src': ['https://upload.wikimedia.org', 'https://tatoeba.org', "'self'", 'blob:'] })
  })

  it.each([
    '/en/exams/dtz-b1/practise/listening/4',
    '/bn/exams/dtz-b1/practise/listening/attempt/12',
    '/en/exams/dtz-b1/practise/dictation',
    '/bn/exams/dtz-b1/practise/dictation/4',
    '/en/exams/dtz-b1/mock/12',
    '/bn/exams/dtz-b1/mock/3',
    // A study letter, read aloud (#197).
    '/en/exams/dtz-b1/practise/learning/writing/letters/beispiel-heizung',
    '/bn/exams/dtz-b1/practise/learning/writing/letters/how',
  ])("lets %s play the site's own listening audio, loaded whole into the page (#146), and nothing more", (pathname) => {
    const policy = directives(contentSecurityPolicy('site', { development: false, nonce: 'abc', pathname }))
    const others = directives(contentSecurityPolicy('site', { development: false, nonce: 'abc', pathname: '/en' }))

    expect(policy).toEqual({ ...others, 'media-src': ['https://upload.wikimedia.org', 'https://tatoeba.org', "'self'", 'blob:'] })
    expect(permissionsPolicy(pathname)).toBe('camera=(), geolocation=(), microphone=()')
  })

  it.each([
    '/en',
    '/en/exams/dtz-b1',
    '/en/exams/dtz-b1/practise',
    '/en/exams/dtz-b1/practise/reading/4',
    '/en/exams/dtz-b1/practise/listening/attempt/12/audio',
    '/en/exams/dtz-b1/practise/learning',
    '/en/exams/dtz-b1/practise/learning/writing',
    '/en/exams/dtz-b1/practise/learning/writing/how',
    '/en/exams/dtz-b1/practise/learning/writing/letters/beispiel-heizung/audio/greeting',
    '/exams/dtz-b1/practise/listening/4',
    '/en/exams/dtz-b1/mock',
    '/en/exams/dtz-b1/mock/12/recording/5',
    '/en/exams/dtz-b1/voice-samples/audio/1',
    '/en/exams/dtz-b1/practise/speaking/12',
    '/en/exams/dtz-b1/practise/speaking/recordings/1',
    '/en/exams/dtz-b1/practise/speaking/x/record',
    '/exams/dtz-b1/voice-samples',
    '/en/shadowing/more',
    '/fr/shadowing',
    '/shadowing',
    '/en/batches/1/reading',
  ])('plays only the recording hosts on %s', (pathname) => {
    const policy = directives(contentSecurityPolicy('site', { development: false, nonce: 'abc', pathname }))

    expect(policy['media-src']).toEqual(['https://upload.wikimedia.org', 'https://tatoeba.org'])
  })

  it.each(['/en/exams/dtz-b1/practise/sheets/12', '/bn/exams/dtz-b1/practise/sheets/3'])("lets %s load YouTube's player and its frame (#257), and nothing more", (pathname) => {
    const policy = directives(contentSecurityPolicy('site', { development: false, nonce: 'abc', pathname }))
    const others = directives(contentSecurityPolicy('site', { development: false, nonce: 'abc', pathname: '/en' }))

    expect(policy).toEqual({
      ...others,
      'frame-src': ['https://www.youtube-nocookie.com/embed/'],
      'script-src': ["'self'", "'nonce-abc'", 'https://www.youtube.com/iframe_api', 'https://www.youtube.com/s/player/'],
    })
    expect(permissionsPolicy(pathname)).toBe('camera=(), geolocation=(), microphone=()')
  })

  it.each([
    '/en/exams/dtz-b1/practise',
    '/en/exams/dtz-b1/practise/sheets',
    '/en/exams/dtz-b1/practise/sheets/12/answers',
    '/en/exams/dtz-b1/practise/sheets/12/check',
    '/en/exams/dtz-b1/practise/sheets/x',
    '/exams/dtz-b1/practise/sheets/12',
    '/en/exams/dtz-b1/practise/listening/4',
    '/en/shadowing',
  ])('loads no script and no frame of another site on %s', (pathname) => {
    const policy = directives(contentSecurityPolicy('site', { development: false, nonce: 'abc', pathname }))

    expect(policy['script-src']).toEqual(["'self'", "'nonce-abc'"])
    expect(policy['frame-src']).toBeUndefined()
  })

  it('allows eval in development only, where React needs it for its error messages', () => {
    const inDevelopment = directives(contentSecurityPolicy('site', { development: true, nonce: 'abc' }))

    expect(inDevelopment['script-src']).toContain("'unsafe-eval'")
  })
})

describe("the admin area's content security policy", () => {
  const admin = directives(contentSecurityPolicy('admin', { development: false, nonce: 'abc' }))
  const site = directives(contentSecurityPolicy('site', { development: false, nonce: 'abc' }))
  const payload = realpathSync('node_modules/@payloadcms/next')

  it('also allows what Payload needs, and only there', () => {
    const editor = 'https://cdn.jsdelivr.net/npm/monaco-editor@0.55.1/min/vs/'
    const changed = Object.fromEntries(
      Object.entries(admin).flatMap(([name, sources]) => {
        const more = sources.filter((source) => !site[name]?.includes(source))
        return more.length > 0 ? [[name, more]] : []
      }),
    )

    expect(changed).toEqual({
      'font-src': ['data:'],
      'img-src': ['blob:', 'data:'],
      'script-src': [expect.stringMatching(/^'sha256-.{43}='$/), editor],
      'style-src': [editor],
      'worker-src': ['blob:'],
    })
  })

  it('never allows every inline script or eval, and no site may frame it', () => {
    expect(admin['script-src']).not.toContain("'unsafe-inline'")
    expect(admin['script-src']).not.toContain("'unsafe-eval'")
    expect(admin['frame-ancestors']).toEqual(["'none'"])
  })

  // Both follow Payload: a new version can bring others.
  it("names Payload's theme script as it is now", async () => {
    const { ResolveThemeOnClient } = await import(/* @vite-ignore */ join(payload, 'dist/layouts/Root/ResolveThemeOnClient.js'))
    const script: string = ResolveThemeOnClient({ serverTheme: 'light' }).props.dangerouslySetInnerHTML.__html

    expect(admin['script-src']).toContain(`'sha256-${createHash('sha256').update(script).digest('base64')}'`)
  })

  it("names the version of the JSON fields' editor that Payload loads now", () => {
    const beside = (folder: string, name: string) => realpathSync(join(realpathSync(folder), '../..', name))
    const react = beside(join(payload, '../ui'), '@monaco-editor/react')
    const config = readFileSync(join(beside(react, '@monaco-editor/loader'), 'lib/cjs/config/index.js'), 'utf8')

    expect(admin['script-src']).toContain(`${/vs: '([^']+)'/.exec(config)?.[1]}/`)
  })
})

describe('the permissions policy', () => {
  it.each(['/en', '/bn/review', '/admin', '/api/words'])('turns camera, microphone and location off on %s', (pathname) => {
    expect(permissionsPolicy(pathname)).toBe('camera=(), geolocation=(), microphone=()')
  })

  it('leaves the location to the start page of the answer sheet (#257), for this site only', () => {
    expect(permissionsPolicy('/en/exams/dtz-b1/practise/sheets')).toBe('camera=(), geolocation=(self), microphone=()')
    expect(permissionsPolicy('/bn/exams/dtz-b1/practise/sheets')).toBe('camera=(), geolocation=(self), microphone=()')
    for (const pathname of ['/exams/dtz-b1/practise/sheets', '/en/exams/dtz-b1/practise', '/en/exams/dtz-b1/practise/sheets/1', '/en/exams/dtz-b1/practise/sheets/more', '']) {
      expect(permissionsPolicy(pathname)).toBe('camera=(), geolocation=(), microphone=()')
    }
  })

  it('leaves the microphone to the shadowing page (#87), for this site only', () => {
    expect(permissionsPolicy('/en/shadowing')).toBe('camera=(), geolocation=(), microphone=(self)')
    expect(permissionsPolicy('/bn/shadowing')).toBe('camera=(), geolocation=(), microphone=(self)')
    for (const pathname of ['/shadowing', '/fr/shadowing', '/en/shadowing/more', '/en/words/shadowing']) {
      expect(permissionsPolicy(pathname)).toBe('camera=(), geolocation=(), microphone=()')
    }
  })

  it('and to the page for voice samples (#133)', () => {
    expect(permissionsPolicy('/en/exams/dtz-b1/voice-samples')).toBe('camera=(), geolocation=(), microphone=(self)')
    expect(permissionsPolicy('/bn/exams/dtz-b1/voice-samples')).toBe('camera=(), geolocation=(), microphone=(self)')
    for (const pathname of ['/exams/dtz-b1/voice-samples', '/en/exams/dtz-b1', '/en/exams/dtz-b1/voice-samples/audio', '/en/exams/dtz-b1/voice-samples/audio/1']) {
      expect(permissionsPolicy(pathname)).toBe('camera=(), geolocation=(), microphone=()')
    }
  })

  it('and to the pages that record an answer to a speaking task (#149), not the task for two', () => {
    expect(permissionsPolicy('/en/exams/dtz-b1/practise/speaking/12/record')).toBe('camera=(), geolocation=(), microphone=(self)')
    expect(permissionsPolicy('/bn/exams/dtz-b1/practise/speaking/12/record')).toBe('camera=(), geolocation=(), microphone=(self)')
    // Sprechen of a mock exam done alone (#151).
    expect(permissionsPolicy('/en/exams/dtz-b1/mock/4/speaking/12/record')).toBe('camera=(), geolocation=(), microphone=(self)')
    for (const pathname of ['/en/exams/dtz-b1/practise/speaking/12', '/en/exams/dtz-b1/practise/speaking/recordings', '/en/exams/dtz-b1/practise/speaking/12/record/x', '/en/exams/dtz-b1/mock/4/speaking']) {
      expect(permissionsPolicy(pathname)).toBe('camera=(), geolocation=(), microphone=()')
    }
  })
})
