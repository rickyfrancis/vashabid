/**
 * The id of a rule on the gender rules page (`-chen` → `rule-chen`), so a
 * word page can link straight to the rule its noun follows.
 */
export function genderRuleAnchor(ending: string): string {
  const slug = ending
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `rule-${slug}`
}
