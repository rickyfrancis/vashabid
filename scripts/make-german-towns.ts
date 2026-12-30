/**
 * Makes the list of German towns that a position is matched against (#257), from GeoNames' `cities500` (CC BY 4.0):
 * download `cities500.zip` from https://download.geonames.org/export/dump/, unpack it, then
 * `pnpm tsx scripts/make-german-towns.ts <path to cities500.txt>`. The result is committed; the site never asks GeoNames.
 */
import { readFileSync, writeFileSync } from 'node:fs'

import { townsOf } from '../src/features/exam-area/sheets/towns/dump'

const [dump] = process.argv.slice(2)
if (!dump) throw new Error('Give the path of cities500.txt.')

const towns = townsOf(readFileSync(dump, 'utf8'))
if (towns.length < 10_000) throw new Error(`Only ${towns.length} towns: this does not look like cities500.txt.`)

const source = 'GeoNames cities500 (https://www.geonames.org/), CC BY 4.0: the places of Germany, with German names.'
// One town a line, so that a new list shows what changed.
writeFileSync('src/features/exam-area/sheets/towns/german-towns.json', `{"source":${JSON.stringify(source)},"towns":[\n${towns.map((town) => JSON.stringify(town)).join(',\n')}\n]}\n`)
console.log(`${towns.length} towns written.`)
