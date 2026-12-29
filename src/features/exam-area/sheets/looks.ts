/** The two looks of the answer sheet (#256): as the teal one of a practice book, or the grey one of the exam. */
export const sheetLooks = ['teal', 'grey'] as const
export type SheetLook = (typeof sheetLooks)[number]

export const isSheetLook = (value: unknown): value is SheetLook => (sheetLooks as readonly unknown[]).includes(value)
