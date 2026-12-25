/**
 * The addresses of the exams before #215, each moved for good: bookmarks, links in emails already sent and the installed
 * app keep working. Imported by `next.config.ts`, so no path aliases here.
 */
import { examPath } from './paths'

/** The study pages had moved under Practise's Learning tab (#206): from their first address in one step. */
const STUDY = '/exam/practise/writing/study'
const study = (...segments: string[]) => examPath('dtz-b1', 'practise', 'learning', 'writing', ...segments)

/** The first that matches counts: the study pages, then "Leben in Deutschland", which had its pages below the DTZ's. */
const MOVES = [
  [STUDY, study()],
  [`${STUDY}/how`, study('how')],
  [`${STUDY}/:key`, study('letters', ':key')],
  [`${STUDY}/:key/audio/:sentence`, study('letters', ':key', 'audio', ':sentence')],
  ['/exam/lid/:path*', examPath('lid', ':path*')],
  ['/exam/:path*', examPath('dtz-b1', ':path*')],
].map(([from, to]) => ({ destination: `/:locale${to}`, source: `/:locale(en|bn)${from}` }))

/**
 * How a page from before the move asks, where a redirect would be read as a session that ended: it sends a body, which
 * says what it is, or a script of it reads (`Sec-Fetch-Dest: empty`). Opening an address does neither.
 */
const FROM_AN_OPEN_PAGE = [
  { key: 'content-type', type: 'header' as const },
  { key: 'sec-fetch-dest', type: 'header' as const, value: 'empty' },
]

export const oldExamRedirects = MOVES.map((move) => ({ ...move, missing: FROM_AN_OPEN_PAGE, permanent: true }))

/**
 * Those requests are answered at the new place instead (`beforeFiles`), so that a tab left open across the deploy keeps
 * saving. Temporary: remove them, and `missing` above, one release after #216.
 */
export const oldExamRewrites = FROM_AN_OPEN_PAGE.flatMap((asked) => MOVES.map((move) => ({ ...move, has: [asked] })))
