import { questionOf, questionsOf, sheetAreas, type SheetPart } from './table'

const names = { hoeren: 'Hören', lesen: 'Lesen' } as const

/** The parts of a sheet in a few German words: "Hören 1, 2 · Lesen 3 · Schreiben". */
export function partsSummary(parts: readonly SheetPart[], letter = false): string {
  const teile = questionsOf(parts)
    .map(({ number }) => questionOf(number)!)
    .filter((question, at, all) => all[at - 1]?.part !== question.part)
  const written = sheetAreas.flatMap((area) => {
    const own = teile.filter((question) => question.area === area)
    return own.length > 0 ? [`${names[area]} ${own.map(({ teil }) => teil).join(', ')}`] : []
  })
  return [...written, ...(letter ? ['Schreiben'] : [])].join(' · ')
}
