import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

type Json = Record<string, unknown>

/** The example bundle in a folder of its own, for a test to change. */
export function bundleCopy() {
  const directory = mkdtempSync(path.join(tmpdir(), 'exam-bundle-'))
  cpSync(path.resolve(import.meta.dirname, '../example'), directory, { recursive: true })
  const write = (file: string, content: string | Json) =>
    writeFileSync(path.join(directory, file), typeof content === 'string' ? content : JSON.stringify(content))
  const read = (file: string) => JSON.parse(readFileSync(path.join(directory, file), 'utf8'))
  return {
    /** Changes a file's JSON in place. */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests write what the types forbid
    change: (file: string, edit: (json: any) => void) => {
      const json = read(file)
      edit(json)
      write(file, json)
    },
    directory,
    drop: () => rmSync(directory, { force: true, recursive: true }),
    read,
    remove: (file: string) => rmSync(path.join(directory, file), { recursive: true }),
    write,
  }
}
