/** A field of CSV: quoted when it has a comma, a quote or a line break. */
export function csvField(value: unknown): string {
  const plain = value === null || value === undefined ? '' : String(value)
  return /[",\r\n]/.test(plain) ? `"${plain.replaceAll('"', '""')}"` : plain
}

/** Text someone wrote, for a spreadsheet: it must not be taken for a formula. */
export const csvText = (value: unknown) => {
  const written = typeof value === 'string' ? value : ''
  return /^[=+\-@\t\r]/.test(written) ? `'${written}` : written
}

/** The records of CSV as the export writes it (RFC 4180): quoted fields may hold commas, quotes and line breaks. */
export function parseCsv(text: string): string[][] {
  const records: string[][] = []
  let record: string[] = []
  let field = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"'
        index += 1
      } else if (char === '"') quoted = false
      else field += char
    } else if (char === '"') quoted = true
    else if (char === ',') {
      record.push(field)
      field = ''
    } else if (char === '\n') {
      record.push(field)
      records.push(record)
      record = []
      field = ''
    } else if (char !== '\r') field += char
  }
  if (field !== '' || record.length > 0) records.push([...record, field])
  return records
}
