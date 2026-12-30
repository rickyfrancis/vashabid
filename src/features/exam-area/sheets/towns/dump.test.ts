// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { townsOf } from './dump'

/** One line of a GeoNames dump: 19 columns between tabs. */
const line = (name: string, latitude: string, longitude: string, code: string, country: string, population: string) =>
  ['1', name, name, '', latitude, longitude, 'P', code, country, '', '', '', '', '', population, '', '', 'Europe/Berlin', '2026-01-01'].join('\t')

/** The list of towns that is made from GeoNames' `cities500` (#257). */
describe('the towns of a GeoNames dump', () => {
  it('are the places of Germany that are towns or villages of their own, with three places of each position', () => {
    const dump = [
      line('Musterstadt', '50.123456', '8.987654', 'PPL', 'DE', '1200'),
      line('Kreisstadt', '51', '9', 'PPLA3', 'DE', ''),
      line('Stadtteil', '52.5', '13.4', 'PPLX', 'DE', '90000'),
      line('Verlassen', '52.5', '13.4', 'PPLQ', 'DE', '0'),
      line('Ailleurs', '48.8', '2.3', 'PPLC', 'FR', '2000000'),
      '',
    ].join('\n')

    expect(townsOf(dump)).toEqual([
      ['Musterstadt', 50.123, 8.988, 1200],
      ['Kreisstadt', 51, 9, 0],
    ])
  })

  it('have their German names', () => {
    const names = ['Munich', 'Nuremberg', 'Meissen', 'Ibbenbueren', 'Gross Meckelsen', 'Grossenbrode', 'Dusslingen', 'Zschadrass', 'Heppenheim an der Bergstrasse', 'Coesfeld', 'Aue']
    const dump = names.map((name) => line(name, '50', '10', 'PPL', 'DE', '1')).join('\n')

    expect(townsOf(dump).map(([name]) => name)).toEqual(['München', 'Nürnberg', 'Meißen', 'Ibbenbüren', 'Groß Meckelsen', 'Großenbrode', 'Dußlingen', 'Zschadraß', 'Heppenheim an der Bergstraße', 'Coesfeld', 'Aue'])
  })
})
