/**
 * The addresses of the exams before #215, each moved for good: bookmarks, links in emails already sent and the installed
 * app keep working. Imported by `next.config.ts`, so no path aliases here.
 */
import { examPath } from './paths'

const move = ([from, to]: string[]) => ({ destination: `/:locale${to}`, permanent: true, source: `/:locale(en|bn)${from}` })

/** The study pages had moved under Practise's Learning tab (#206): from their first address in one step. */
const STUDY = '/exam/practise/writing/study'
const study = (...segments: string[]) => examPath('dtz-b1', 'practise', 'learning', 'writing', ...segments)

/** The first that matches counts: the study pages, then "Leben in Deutschland", which had its pages below the DTZ's. */
export const oldExamRedirects = [
  [STUDY, study()],
  [`${STUDY}/how`, study('how')],
  [`${STUDY}/:key`, study('letters', ':key')],
  [`${STUDY}/:key/audio/:sentence`, study('letters', ':key', 'audio', ':sentence')],
  ['/exam/lid/:path*', examPath('lid', ':path*')],
  ['/exam/:path*', examPath('dtz-b1', ':path*')],
].map(move)
