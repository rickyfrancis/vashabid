import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import {
  bundleCollections,
  bundleGlobals,
  type BundleManifest,
  type PreparedBundle,
  type PreparedCollections,
  type PreparedGlobals,
} from './bundle'

const MANIFEST_FILE = 'manifest.json'

function collectionFile(collection: string): string {
  return `${collection}.json`
}

function writeJson(file: string, value: unknown): void {
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`)
}

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, 'utf8'))
}

/** Writes `manifest.json`, one `<collection>.json` per target collection and one `<global>.json` per global. */
export function writeBundle(directory: string, bundle: PreparedBundle): void {
  mkdirSync(directory, { recursive: true })
  writeJson(path.join(directory, MANIFEST_FILE), bundle.manifest)
  for (const collection of bundleCollections) {
    writeJson(
      path.join(directory, collectionFile(collection)),
      bundle.collections[collection],
    )
  }
  for (const global of bundleGlobals) {
    writeJson(path.join(directory, collectionFile(global)), bundle.globals[global])
  }
}

/** Reads a bundle directory and checks every file against the manifest counts. */
export function readBundle(directory: string): PreparedBundle {
  const manifest = readJson(path.join(directory, MANIFEST_FILE)) as BundleManifest
  const collections = {} as PreparedCollections

  for (const collection of bundleCollections) {
    const rows = readJson(path.join(directory, collectionFile(collection)))
    if (!Array.isArray(rows)) {
      throw new Error(`${collectionFile(collection)} is not a list`)
    }
    if (rows.length !== manifest.counts[collection]) {
      throw new Error(
        `${collection}: ${rows.length} rows, manifest says ${manifest.counts[collection]}`,
      )
    }
    collections[collection] = rows
  }

  const globals = {} as PreparedGlobals
  for (const global of bundleGlobals) {
    const document = readJson(path.join(directory, collectionFile(global)))
    if (document === null || typeof document !== 'object' || Array.isArray(document)) {
      throw new Error(`${collectionFile(global)} is not one document`)
    }
    // Each global takes its own document; TypeScript can't pair them in a loop.
    ;(globals as unknown as Record<string, unknown>)[global] = document
  }

  return { collections, globals, manifest }
}
