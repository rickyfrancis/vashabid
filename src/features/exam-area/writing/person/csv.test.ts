// @vitest-environment node
import { expect, test } from 'vitest'

import { csvField, csvText, parseCsv } from './csv'

test('quotes a field with a comma, a quote or a line break, and reads it back (review 1)', () => {
  const fields = ['plain', 'mit, Komma', 'mit "Zitat"', 'zwei\nZeilen', '', '3']
  expect(fields.map(csvField).join(',')).toBe('plain,"mit, Komma","mit ""Zitat""","zwei\nZeilen",,3')
  expect(parseCsv(`${fields.map(csvField).join(',')}\r\n`)).toEqual([fields])
})

test.each(['=HYPERLINK("x")', '+1', '-1', '@SUM(A1)', '\tTab', '\rWagen'])('puts a quote before text a spreadsheet would run: %j (review 1)', (written) => {
  expect(csvText(written)).toBe(`'${written}`)
})

test('leaves other text as it is (review 1)', () => {
  expect(csvText('Liebe Frau Lorenz')).toBe('Liebe Frau Lorenz')
  expect(csvText("'schon mit Strich")).toBe("'schon mit Strich")
  expect(csvText(null)).toBe('')
})
