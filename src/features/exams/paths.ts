/**
 * Every address of an exam (#215), built from the registry: nothing else spells one out (`literal-paths.test.ts`).
 * Imported by `next.config.ts` through the redirects, so no path aliases here.
 */
import { examKeys, exams, type ExamKey } from './registry'

/** The hub, which lists the exams an account may use. */
export const examsHubPath = '/exams'

/** The hub's folder under `app/`, as `revalidatePath` names it: as a layout, it covers the hub and every exam. */
export const examsHubAppPath = `/(frontend)/[locale]${examsHubPath}`

/** A page of an exam, without the locale; its home with no segments. A segment may also be a route's `[param]`. */
export const examPath = (exam: ExamKey, ...segments: (number | string)[]): string => [exams[exam].home, ...segments].join('/')

/** The folder of a page under `app/`, as `revalidatePath` names it. */
export const examAppPath = (exam: ExamKey, ...segments: string[]): string => `/(frontend)/[locale]${examPath(exam, ...segments)}`

/** Whether an address without its locale is a page of an exam. The hub belongs to none. */
export const isExamAddress = (pathname: string): boolean => examKeys.some((key) => pathname === exams[key].home || pathname.startsWith(`${exams[key].home}/`))
