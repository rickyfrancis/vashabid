import type { Payload } from 'payload'

import type { ExamWordList } from './list-file'

export interface ListImportResult {
  placeholder: true
}

export async function loadExamWordList(_payload: Payload, _list: ExamWordList): Promise<ListImportResult> {
  throw new Error('not yet')
}

export const formatListImport = (_result: ListImportResult): string => ''
