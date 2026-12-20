// @vitest-environment node
import { createHash } from 'node:crypto'

import { afterEach, beforeEach, expect, test } from 'vitest'

import { readExamBundle } from './bundle'
import { bundleVersion } from './load'
import { bundleCopy } from './test-support/bundle-copy'
import { canonicalJson } from '../worter-import/fingerprint'

let copy: ReturnType<typeof bundleCopy>
beforeEach(() => {
  copy = bundleCopy()
})
afterEach(() => copy.drop())

/** The version of a bundle before study letters and strategy pages existed: tasks, forms and phrases. */
const earlier = (bundle: ReturnType<typeof readExamBundle>) =>
  createHash('sha256').update(canonicalJson([bundle.tasks, bundle.forms, bundle.phrases])).digest('hex').slice(0, 12)

test('a bundle without study letters and strategy pages keeps the version it had before they existed (#193)', () => {
  copy.remove('study')
  copy.remove('strategy')
  const bundle = readExamBundle(copy.directory)
  expect(bundleVersion(bundle)).toBe(earlier(bundle))
})

test('study letters and strategy pages change the version, each on its own', () => {
  const bare = (() => {
    copy.remove('study')
    copy.remove('strategy')
    return bundleVersion(readExamBundle(copy.directory))
  })()
  const copyWith = bundleCopy()
  try {
    copyWith.remove('strategy')
    const letters = bundleVersion(readExamBundle(copyWith.directory))
    const other = bundleCopy()
    try {
      other.remove('study')
      const pages = bundleVersion(readExamBundle(other.directory))
      expect(new Set([bare, letters, pages]).size).toBe(3)
    } finally {
      other.drop()
    }
  } finally {
    copyWith.drop()
  }
})
