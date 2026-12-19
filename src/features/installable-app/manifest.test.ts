import { existsSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import { appManifest } from './manifest'

describe('the manifest of the installable app', () => {
  const manifest = appManifest()

  it('opens as an app of its own, at the start page, inside the whole site', () => {
    expect(manifest).toMatchObject({ display: 'standalone', id: '/', scope: '/', start_url: '/start' })
    expect(manifest.name).toBe('Vashabid')
    expect(manifest.short_name).toBe('Vashabid')
  })

  it('has icons of the sizes a browser asks for, as files that exist, one of them maskable', () => {
    const icons = manifest.icons ?? []
    expect(icons.map(({ sizes }) => sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']))
    expect(icons.some(({ purpose }) => purpose === 'maskable')).toBe(true)
    for (const { src } of icons) expect(existsSync(path.join('public', src)), src).toBe(true)
  })

  it('has colours and shortcuts to Today and Practise', () => {
    expect(manifest.theme_color).toMatch(/^#[0-9a-f]{6}$/i)
    expect(manifest.background_color).toMatch(/^#[0-9a-f]{6}$/i)
    expect((manifest.shortcuts ?? []).map(({ url }) => url)).toEqual(['/start?source=shortcut', '/en/review?source=shortcut'])
    expect((appManifest('bn').shortcuts ?? []).map(({ url }) => url)).toEqual(['/start?source=shortcut', '/bn/review?source=shortcut'])
    expect(appManifest('bn')).toMatchObject({ dir: 'ltr', lang: 'bn' })
  })

  it('names the shortcuts in the language of the learner', () => {
    expect((manifest.shortcuts ?? []).map(({ name }) => name)).toEqual(['Today', 'Practise'])
    expect((appManifest('bn').shortcuts ?? []).map(({ name }) => name)).toEqual(['আজ', 'অনুশীলন'])
  })
})
