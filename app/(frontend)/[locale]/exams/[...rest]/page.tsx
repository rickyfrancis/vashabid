import { notFound } from 'next/navigation'

/** An address in the exam area with no page: its own not-found page, which leads back to the overview (#166). */
export function generateMetadata(): never {
  notFound()
}

export default function ExamCatchAllPage(): never {
  notFound()
}
