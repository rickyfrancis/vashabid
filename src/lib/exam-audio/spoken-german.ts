/**
 * German text as German speakers say it, for a speech model that reads digits badly (#146): times, prices, dates,
 * percentages, numbers and spelled names become words. The transcripts write most numbers as words already; this is
 * for the rest, and for what speech-to-text writes in digits when its transcription is compared with a transcript.
 */

const ones = ['null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn']
const tens = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig']

/** 1 to 99 as part of a longer number: "ein" in "einundzwanzig", "eins" at the end of "hunderteins". */
function belowHundred(number: number, atEnd: boolean): string {
  if (number === 1) return atEnd ? 'eins' : 'ein'
  if (number < 20) return ones[number]
  const unit = number % 10
  return unit === 0 ? tens[Math.floor(number / 10)] : `${unit === 1 ? 'ein' : ones[unit]}und${tens[Math.floor(number / 10)]}`
}

function belowThousand(number: number, atEnd: boolean): string {
  const hundreds = Math.floor(number / 100)
  const rest = number % 100
  const head = hundreds === 0 ? '' : `${hundreds === 1 ? '' : belowHundred(hundreds, false)}hundert`
  return rest === 0 ? head : head + belowHundred(rest, atEnd)
}

/** A whole number in words: 117 is "hundertsiebzehn", 1250 "tausendzweihundertfünfzig". */
export function numberInWords(number: number): string {
  if (!Number.isSafeInteger(number) || number < 0) throw new Error(`Not a whole number: ${number}`)
  if (number === 0) return 'null'
  const millions = Math.floor(number / 1_000_000)
  const thousands = Math.floor((number % 1_000_000) / 1000)
  const rest = number % 1000
  const words = [
    millions === 0 ? '' : millions === 1 ? 'eine Million ' : `${numberInWords(millions)} Millionen `,
    thousands === 0 ? '' : `${thousands === 1 ? '' : belowThousand(thousands, false)}tausend`,
    rest === 0 ? '' : belowThousand(rest, true),
  ]
  return words.join('').trim()
}

/** The year as it is said: 1998 is "neunzehnhundertachtundneunzig", 2026 "zweitausendsechsundzwanzig". */
const yearInWords = (year: number) =>
  year >= 1100 && year < 2000 && year % 100 !== 0 ? `${belowHundred(Math.floor(year / 100), false)}hundert${belowHundred(year % 100, true)}` : numberInWords(year)

/** "dritte" after an article or "ist", else "dritten" (am, vom, bis zum). */
function ordinal(number: number, after: string): string {
  const special: Record<number, string> = { 1: 'erst', 3: 'dritt', 7: 'siebt', 8: 'acht' }
  const stem = special[number] ?? (number < 20 ? `${numberInWords(number)}t` : `${numberInWords(number)}st`)
  return `${stem}${/^(der|die|das|ist)$/i.test(after) ? 'e' : 'en'}`
}

const capitalised = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)

const letterNames: Record<string, string> = {
  a: 'a', b: 'be', c: 'ce', d: 'de', e: 'e', f: 'ef', g: 'ge', h: 'ha', i: 'i', j: 'jot', k: 'ka', l: 'el', m: 'em', n: 'en', o: 'o', p: 'pe', q: 'ku',
  r: 'er', s: 'es', t: 'te', u: 'u', v: 'vau', w: 'we', x: 'ix', y: 'ypsilon', z: 'zett', ä: 'ä', ö: 'ö', ü: 'ü', ß: 'eszett',
}

const months = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']

/** The word before a place in the text. */
const wordBefore = (text: string, offset: number) => /(\p{L}+)\s*$/u.exec(text.slice(0, offset))?.[1] ?? ''

/** Digits with thousands points: "1.250" is 1250. */
const wholeOf = (digits: string) => Number(digits.replaceAll('.', ''))

/** The unit as it was written, `uhr` in a learner's text too; as it is spelled where there was none. */
const unitIn = (found: string, unit: string) => new RegExp(unit, 'i').exec(found)?.[0] ?? unit

const hourAndMinutes = (hours: string, minutes: string, uhr = 'Uhr') => {
  const hour = Number(hours) === 1 ? 'ein' : numberInWords(Number(hours))
  return Number(minutes) === 0 ? `${hour} ${uhr}` : `${hour} ${uhr} ${numberInWords(Number(minutes))}`
}

function price(euros: number, cents: number, unit = 'Euro'): string {
  if (euros === 0) return `${numberInWords(cents)} Cent`
  const euro = `${euros === 1 ? 'ein' : numberInWords(euros)} ${unit}`
  return cents === 0 ? euro : `${euro} ${numberInWords(cents)}`
}

/** A number on its own: digits one by one after a leading zero, a year as a year. */
function plainNumber(digits: string): string {
  if (/^0\d/.test(digits)) return [...digits].map((digit) => ones[Number(digit)]).join(' ')
  const number = wholeOf(digits)
  return /^\d{4}$/.test(digits) ? yearInWords(number) : numberInWords(number)
}

/** In order: what is longer and surer first, so that "9:30 Uhr" is a time before "9" and "30" are numbers. */
type Rule = [RegExp, (match: string[], text: string, offset: number) => string]

/** `anyCase`: also `uhr`, `euro` and `mai`, as a learner may write them. */
const rulesOf = (anyCase: boolean, ordinals: boolean): Rule[] => {
  const unit = anyCase ? 'gi' : 'g'
  return [
  // Abbreviations, as they are said.
  [/\bDr\.(?=\s)/g, () => 'Doktor'],
  [/\bNr\.\s*/g, () => 'Nummer '],
  [/(\p{L})str\.(?=[\s,]|$)/gu, ([, before]) => `${before}straße`],
  [/\bStr\.(?=[\s,]|$)/g, () => 'Straße'],
  [/\bz\.\s?B\./g, () => 'zum Beispiel'],
  [/\bca\.(?=\s)/g, () => 'circa'],
  [/\bbzw\.(?=\s)/g, () => 'beziehungsweise'],
  [/\bTel\.(?=\s)/g, () => 'Telefon'],
  // A spelled name: S-C-H-U-L-Z.
  [/(?<![\p{L}-])(?:\p{L}-){2,}\p{L}(?![\p{L}-])/gu, ([spelled]) => spelled.split('-').map((letter) => letterNames[letter.toLowerCase()] ?? letter).join(' ')],
  [new RegExp(String.raw`\b(\d{1,2}):(\d{2})(?:\s*Uhr\b)?`, unit), ([found, hours, minutes]) => hourAndMinutes(hours, minutes, unitIn(found, 'Uhr'))],
  [new RegExp(String.raw`\b(\d{1,2})\.(\d{2})\s*Uhr\b`, unit), ([found, hours, minutes]) => hourAndMinutes(hours, minutes, unitIn(found, 'Uhr'))],
  [new RegExp(String.raw`\b(\d{1,2})\s*Uhr\b`, unit), ([found, hours]) => hourAndMinutes(hours, '00', unitIn(found, 'Uhr'))],
  // Ordinals from one to the other: vom 2. bis 5. Mai, der 2. bis zum 5. Juni. Such a pair ends no sentence, so it is one
  // wherever a transcript or speech-to-text wrote it; the point of the second ends the text too where nothing follows (a
  // capital after it is taken for a noun: "5. Mai", "4. Stock"). Not
  // in a learner's text, who may begin "Bis bald" in small letters after a number.
  ...(anyCase
    ? []
    : ([
        [
          /\b(\d{1,2})\.\s*bis\s+(zum\s+)?(\d{1,2})\.(?!\d)/g,
          ([pair, first, zum, second], text, offset) => {
            const after = wordBefore(text, offset)
            const said = `${ordinal(Number(first), after)} bis ${zum ? 'zum ' : ''}${ordinal(Number(second), zum ? 'zum' : after)}`
            return /^\s*$/.test(text.slice(offset + pair.length)) ? `${said}.` : said
          },
        ],
      ] satisfies Rule[])),
  // A date: 3.4. or 21.12.2026. The point of a date at the end of a sentence ends the sentence too.
  [
    /\b(\d{1,2})\.(\d{1,2})\.(\d{4}\b)?/gu,
    ([date, day, month, year], text, offset) => {
      const after = wordBefore(text, offset)
      const said = `${ordinal(Number(day), after)} ${capitalised(ordinal(Number(month), after))}`
      if (year) return `${said} ${yearInWords(Number(year))}`
      return /^(\s+\p{Lu}|\s*$)/u.test(text.slice(offset + date.length)) ? `${said}.` : said
    },
  ],
  [new RegExp(`\\b(\\d{1,2})\\.\\s*(${months.join('|')})\\b`, unit), ([, day, month], text, offset) => `${ordinal(Number(day), wordBefore(text, offset))} ${month}`],
  // An ordinal before a noun: im 2. Stock. Only after an article or preposition: "kostet 25. Danke" ends a sentence.
  [
    /\b(\d{1,2})\.\s*(?=\p{Lu})/gu,
    ([found, number], text, offset) => {
      const after = wordBefore(text, offset)
      return ordinals && /^(der|die|das|den|dem|des|im|am|zum|zur|vom|beim|ins|ans)$/i.test(after) ? `${ordinal(Number(number), after)} ` : found
    },
  ],
  [new RegExp(String.raw`(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?\s*(?:€|Euro\b)`, unit), ([found, euros, cents]) => price(wholeOf(euros), Number(cents ?? 0), unitIn(found, 'Euro'))],
  [/(\d+)(?:,(\d+))?\s*%/g, ([, whole, decimals]) => `${numberInWords(Number(whole))}${decimals ? ` Komma ${[...decimals].map((digit) => ones[Number(digit)]).join(' ')}` : ''} Prozent`],
  [/\b(\d+),(\d+)\b/g, ([, whole, decimals]) => `${numberInWords(Number(whole))} Komma ${[...decimals].map((digit) => ones[Number(digit)]).join(' ')}`],
  // Letters before a number, as two words: Raum B27, Bus M41.
  [/(?<![\p{L}\p{N}])(\p{L}+)(\d+)(?![\p{L}\p{N}])/gu, ([, letters, digits]) => `${letters} ${plainNumber(digits)}`],
  // A number with a letter: Gleis 2b.
  [/\b(\d+)([a-z])\b/g, ([, digits, letter]) => `${plainNumber(digits)} ${letter}`],
  [/(?<![\d.])(\d{1,3}(?:\.\d{3})+|\d+)(?![\d])/g, ([digits]) => plainNumber(digits)],
]
}
const rules = rulesOf(false, true)
const anyCaseRules = rulesOf(true, true)
const numberRules = rulesOf(false, false)

/**
 * `anyCase`: for a learner's text, where `uhr` is meant as `Uhr`; it stays in the case it was written in.
 * `ordinals: false`: "die 7. Danach" as a number that ends a sentence, not as "die siebte Danach"; speech-to-text writes both
 * alike, so what it heard is read both ways.
 */
export function spokenGerman(text: string, { anyCase = false, ordinals = true }: { anyCase?: boolean; ordinals?: boolean } = {}): string {
  return (anyCase ? anyCaseRules : ordinals ? rules : numberRules).reduce(
    (current, [pattern, say]) => current.replace(pattern, (...found) => {
      const offset = found.findLast((value) => typeof value === 'number') as number
      return say(found.slice(0, found.indexOf(offset)) as string[], current, offset)
    }),
    text,
  )
}
