import path from 'path'
import { fileURLToPath } from 'url'
import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig } from 'payload'
import sharp from 'sharp'

import { AccountLinks } from './collections/AccountLinks'
import { AiConsents } from './collections/AiConsents'
import { AiSpending } from './collections/AiSpending'
import { AiUsage } from './collections/AiUsage'
import { Batches } from './collections/Batches'
import { EmailCounts } from './collections/EmailCounts'
import { Examples } from './collections/Examples'
import { ExamProfiles } from './collections/ExamProfiles'
import { ExamAttempts } from './collections/ExamAttempts'
import { ExamConversationTurns } from './collections/ExamConversationTurns'
import { ExamRecordings } from './collections/ExamRecordings'
import { ExamSpeakingAnswers } from './collections/ExamSpeakingAnswers'
import { ExamSubmissions } from './collections/ExamSubmissions'
import { ExamHandwritings } from './collections/ExamHandwritings'
import { ExamLetterPhotos } from './collections/ExamLetterPhotos'
import { ExamAudio } from './collections/ExamAudio'
import { ExamDictations } from './collections/ExamDictations'
import { ExamForms } from './collections/ExamForms'
import { ExamPhrases } from './collections/ExamPhrases'
import { ExamStrategyPages } from './collections/ExamStrategyPages'
import { ExamStudyLetters } from './collections/ExamStudyLetters'
import { ExamListEntries } from './collections/ExamListEntries'
import { ExamOutsideTests } from './collections/ExamOutsideTests'
import { LidQuestions } from './collections/LidQuestions'
import { ExamTasks } from './collections/ExamTasks'
import { ReadingPool } from './collections/ReadingPool'
import { GradedInputLinks } from './collections/GradedInputLinks'
import { Phrases } from './collections/Phrases'
import { Sources } from './collections/Sources'
import { Feedback } from './collections/Feedback'
import { GenderRules } from './collections/GenderRules'
import { GrammarTopics } from './collections/GrammarTopics'
import { GrammarExercises } from './collections/GrammarExercises'
import { GrammarMistakes } from './collections/GrammarMistakes'
import { LearnerErrors } from './collections/LearnerErrors'
import { FalseFriends } from './collections/FalseFriends'
import { ImportConflicts } from './collections/ImportConflicts'
import { withImportConflictAdmin } from './collections/import-conflict-admin'
import { withNestedFieldsKept } from './collections/nested-fields-kept'
import { ImportRuns } from './collections/ImportRuns'
import { LearnerProfiles } from './collections/LearnerProfiles'
import { Vocabulary } from './collections/Vocabulary'
import { VoiceSamples } from './collections/VoiceSamples'
import { LearnerHooks } from './collections/LearnerHooks'
import { ReviewCards } from './collections/ReviewCards'
import { schemaIndexes } from './collections/schema-indexes'
import { ReviewLogs } from './collections/ReviewLogs'
import { ExerciseResults } from './collections/ExerciseResults'
import { GrammarDoneMarks } from './collections/GrammarDoneMarks'
import { ExamStudyAttempts } from './collections/ExamStudyAttempts'
import { ExamStudyMarks } from './collections/ExamStudyMarks'
import { ReadMarks } from './collections/ReadMarks'
import { ProgressSnapshots } from './collections/ProgressSnapshots'
import { ShadowedSentences } from './collections/ShadowedSentences'
import { MemoryHooks } from './collections/MemoryHooks'
import { Media } from './collections/Media'
import { Scenarios } from './collections/Scenarios'
import { TopicTags } from './collections/TopicTags'
import { Users } from './collections/Users'
import { Words } from './collections/Words'
import { CefrMilestones } from './globals/CefrMilestones'
import { DesignPreview } from './globals/DesignPreview'
import { GenderImages } from './globals/GenderImages'
import { OutsideLinks } from './globals/OutsideLinks'
import { withContentLimits } from './src/lib/api-limits'
import { emailAdapter, parseEmailSettings } from './src/lib/email'
import { withPagesReadByID } from './src/lib/paged-reads'
import { keepDeletedUsersDeleted } from './src/lib/payload/deleted-users'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

const databasePush =
  process.env.DATABASE_PUSH !== 'false' && process.env.NODE_ENV !== 'production'

const emailSettings = parseEmailSettings()

const config = buildConfig({
  admin: {
    // Not Payload's default, Gravatar: it would get a hash of every editor's email address.
    avatar: 'default',
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  // Every imported collection shows its open import conflict (#19), and an
  // update keeps the import-only fields nested in groups and rows.
  collections: withImportConflictAdmin([
    Users,
    LearnerProfiles,
    Vocabulary,
    LearnerHooks,
    ReviewCards,
    ReviewLogs,
    ExerciseResults,
    GrammarDoneMarks,
    ExamStudyMarks,
    ExamStudyAttempts,
    ReadMarks,
    ProgressSnapshots,
    ShadowedSentences,
    VoiceSamples,
    ExamProfiles,
    ExamAttempts,
    ExamOutsideTests,
    ExamSubmissions,
    ExamHandwritings,
    ExamLetterPhotos,
    ExamSpeakingAnswers,
    ExamRecordings,
    ExamConversationTurns,
    Media,
    TopicTags,
    Words,
    MemoryHooks,
    GenderRules,
    Batches,
    GrammarTopics,
    GrammarExercises,
    GrammarMistakes,
    LearnerErrors,
    FalseFriends,
    Examples,
    ReadingPool,
    GradedInputLinks,
    Phrases,
    Sources,
    Scenarios,
    ExamTasks,
    ExamForms,
    ExamAudio,
    ExamDictations,
    ExamPhrases,
    ExamStudyLetters,
    ExamStrategyPages,
    ExamListEntries,
    LidQuestions,
    Feedback,
    ImportRuns,
    ImportConflicts,
    AccountLinks,
    EmailCounts,
    AiUsage,
    AiConsents,
    AiSpending,
  ]).map(withNestedFieldsKept),
  globals: [CefrMilestones, OutsideLinks, GenderImages, DesignPreview].map(withNestedFieldsKept),
  editor: lexicalEditor(),
  email: emailSettings ? emailAdapter(emailSettings) : undefined,
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: keepDeletedUsersDeleted(
    withPagesReadByID(
      postgresAdapter({
        afterSchemaInit: [schemaIndexes],
        pool: {
          connectionString: process.env.DATABASE_URL || '',
        },
        push: databasePush,
        migrationDir: './migrations',
      }),
    ),
  ),
  sharp,
  // Payload would report each start, and who opens the admin area (as a hash), to its maker.
  telemetry: false,
})

// After `buildConfig`, so the endpoints Payload adds itself are included.
export default config.then(withContentLimits)
