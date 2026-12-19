/** The three areas the new design is switched on for, one at a time (spec #167). */
export const designAreas = ['frame', 'exam', 'players'] as const
export type DesignArea = (typeof designAreas)[number]
export type DesignSwitches = Record<DesignArea, boolean>

export const noDesignSwitches: DesignSwitches = { frame: false, exam: false, players: false }

/**
 * Whether a person sees the new design in an area. Admins always do, unless they asked to look at the old interface;
 * everyone else only once the area is switched on. A learner's own choice never matters.
 */
export function isNewDesign(
  area: DesignArea,
  user: { role: string } | null,
  switches: DesignSwitches,
  options: { adminViewsOld?: boolean } = {},
): boolean {
  if (user?.role === 'admin') return !options.adminViewsOld
  return switches[area]
}
