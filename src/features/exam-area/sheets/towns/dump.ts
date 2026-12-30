/** `[name, latitude, longitude, population]`. */
export type Town = [string, number, number, number]

/** Places that are a town or a village of their own; `PPLX`, a quarter of one, is not among them. */
const codes = new Set(['PPL', 'PPLA', 'PPLA2', 'PPLA3', 'PPLA4', 'PPLC'])

/** Where GeoNames has an English name or one without the German letters. */
const german: Record<string, string> = {
  Dusslingen: 'Dußlingen',
  'Gross Meckelsen': 'Groß Meckelsen',
  Grossenbrode: 'Großenbrode',
  'Heppenheim an der Bergstrasse': 'Heppenheim an der Bergstraße',
  Ibbenbueren: 'Ibbenbüren',
  Meissen: 'Meißen',
  Munich: 'München',
  Nuremberg: 'Nürnberg',
  Zschadrass: 'Zschadraß',
}

const threePlaces = (value: string) => Math.round(Number(value) * 1000) / 1000

/** The towns of Germany in a GeoNames dump: one place a line, its columns between tabs. */
export function townsOf(dump: string): Town[] {
  return dump.split('\n').flatMap((line): Town[] => {
    const [, name, , , latitude, longitude, , code, country, , , , , , population] = line.split('\t')
    if (country !== 'DE' || !codes.has(code)) return []
    return [[german[name] ?? name, threePlaces(latitude), threePlaces(longitude), Number(population) || 0]]
  })
}
