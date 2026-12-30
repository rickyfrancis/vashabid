import { mockClockWarning } from '@/features/exam-area/mock/clock-settings'
import { parseAiSettings } from '@/lib/ai/settings'
import { parseEmailSettings } from '@/lib/email/settings'
import { parseOperator } from '@/lib/operator'
import { parsePrivateHosts } from '@/lib/private-hosts'
import { parseMembersOnly, parseSignupSetting } from '@/lib/private-installation'
import { parseHttpsOnly } from '@/lib/security-headers'
import { parseSpeechSettings } from '@/lib/speech/settings'

/** Runs once when the server starts. A setting that can't be followed stops the app here, with the reason in its log. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return

  try {
    parsePrivateHosts(process.env.PRIVATE_HOSTS)
    parseHttpsOnly(process.env.HTTPS_ONLY)
    parseEmailSettings(process.env)
    parseOperator(process.env)
    const { warning } = parseAiSettings(process.env)
    if (warning) console.warn(warning)
    parseSpeechSettings(process.env)
    parseSignupSetting(process.env.SIGNUP)
    parseMembersOnly(process.env.MEMBERS_ONLY)
    const mockKnobs = mockClockWarning(process.env)
    if (mockKnobs) console.warn(mockKnobs)
  } catch (error) {
    // An error thrown here only goes to the log: Next.js keeps running and answers every request with a 500.
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  }
  // A build runs this too, without a database.
  if (process.env.NEXT_PHASE === 'phase-production-build') return
  const { cleanUpEveryHour } = await import('@/features/voice-samples/clean-up')
  const { voiceSampleService } = await import('@/features/voice-samples/create-service')
  const { cleanUpSpeaking } = await import('@/features/exam-area/speaking/practice/clean-up')
  // Each on its own: one that fails leaves the other to run (the 7 days of spoken recordings are a promise).
  cleanUpEveryHour(() => voiceSampleService().cleanUp(), 'the voice samples')
  cleanUpEveryHour(() => cleanUpSpeaking(), 'the spoken recordings')
  const { cleanUpLetterPhotos } = await import('@/features/exam-area/writing/handwriting/clean-up')
  cleanUpEveryHour(() => cleanUpLetterPhotos(), 'the photos of letters')
  const { keepGrading } = await import('@/features/exam-area/writing/keep-grading')
  const { gradingRunner } = await import('@/features/exam-area/writing/runner')
  keepGrading(() => gradingRunner().work())
  const { speakingDesk } = await import('@/features/exam-area/speaking/practice/grader')
  keepGrading(() => gradingRunner(speakingDesk).work())
  const { readingDesk } = await import('@/features/exam-area/writing/handwriting/reader')
  keepGrading(() => gradingRunner(readingDesk).work())
  const { studyDesk } = await import('@/features/exam-area/study/check/desk')
  keepGrading(() => gradingRunner(studyDesk).work())
  const { transcriptionRunner } = await import('@/features/exam-area/speaking/practice/transcriber')
  keepGrading(() => transcriptionRunner().work())
  // The partner's turns of conversations with the AI (#155) that a server left waiting, or whose lease ran out.
  const { partnerRunner } = await import('@/features/exam-area/speaking/conversation/partner')
  keepGrading(() => partnerRunner().work())
  // The weekly email (#161): every hour, it sends what is due; the database keeps it to one a week per account. Only on
  // the server that is meant to send it.
  const { weeklyEmailJobOn } = await import('@/features/exam-area/weekly/job')
  if (weeklyEmailJobOn(process.env)) {
    const { sendWeeklyEmailsEveryHour } = await import('@/features/exam-area/weekly/weekly-emails')
    sendWeeklyEmailsEveryHour()
  }
}
