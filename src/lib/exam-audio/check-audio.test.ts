// @vitest-environment node
import { writeFileSync } from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, test } from 'vitest'

import { readExamBundle } from '../exam-import/bundle'
import { bundleCopy } from '../exam-import/test-support/bundle-copy'

let copy: ReturnType<typeof bundleCopy>
beforeEach(() => {
  copy = bundleCopy()
})
afterEach(() => copy.drop())

const audioFindings = () =>
  readExamBundle(copy.directory)
    .findings.filter(({ file }) => file.startsWith('audio/'))
    .map(({ field, file, message, severity, task }) => `${severity} ${file} ${task ?? ''} ${field ?? ''}: ${message}`.replace(/\s+/g, ' '))

describe('checking the audio of an exam bundle', () => {
  test("the example's audio fits its transcripts", () => {
    expect(audioFindings()).toEqual([])
  })

  test('errs when a recording was made from an older transcript', () => {
    copy.change('tasks/beispiel-hoeren-2.json', (task) => {
      task.transcript.turns[0].text += ' Schönes Wochenende!'
    })

    expect(audioFindings()).toEqual([
      'error audio/manifest.json beispiel-hoeren-2 tasks.beispiel-hoeren-2: was made from an older transcript: run pnpm exam:audio',
    ])
  })

  test('errs when a file is missing or not the one that was checked', () => {
    copy.remove('audio/tasks/beispiel-hoeren-1.mp3')
    writeFileSync(path.join(copy.directory, 'audio/dictation/beispiel-hoeren-2-1.mp3'), 'something else')

    expect(audioFindings()).toEqual([
      'error audio/manifest.json beispiel-hoeren-1 tasks.beispiel-hoeren-1.recording: audio/tasks/beispiel-hoeren-1.mp3 does not exist',
      'error audio/manifest.json beispiel-hoeren-2 tasks.beispiel-hoeren-2.sentences[0]: audio/dictation/beispiel-hoeren-2-1.mp3 is not the file that was checked',
    ])
  })

  test('warns of files that failed their check: they are not imported', () => {
    copy.change('audio/manifest.json', (manifest) => {
      manifest.tasks['beispiel-hoeren-3'].recording.check.passed = false
      manifest.tasks['beispiel-hoeren-1'].sentences[1].check.passed = false
    })

    expect(audioFindings()).toEqual([
      'warning audio/manifest.json beispiel-hoeren-1 tasks.beispiel-hoeren-1.sentences[1]: failed its check, so it is not imported',
      'warning audio/manifest.json beispiel-hoeren-3 tasks.beispiel-hoeren-3.recording: failed its check, so it is not imported',
    ])
  })

  test('warns of audio for a task the folder does not have', () => {
    copy.remove('tasks/beispiel-hoeren-3.json')

    expect(audioFindings()).toEqual(['warning audio/manifest.json beispiel-hoeren-3 tasks.beispiel-hoeren-3: is audio for a listening task this folder does not have'])
  })

  test('errs on a broken manifest, and has nothing to say without audio', () => {
    copy.change('audio/manifest.json', (manifest) => {
      manifest.tasks['beispiel-hoeren-1'].recording.seconds = 'long'
    })
    expect(audioFindings()).toEqual(['error audio/manifest.json tasks.beispiel-hoeren-1.recording.seconds: Invalid input: expected number, received string'])

    copy.remove('audio')
    expect(readExamBundle(copy.directory).findings.filter(({ severity }) => severity === 'error')).toEqual([])
  })
})
