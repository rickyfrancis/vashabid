/**
 * Writes the names of the recordings into a study letter's file (#197) and changes nothing else in it: the file is the
 * author's, so its layout, its order and its escapes stay.
 */

interface Member {
  key: string
  /** Where the white space before the key begins, and where the key does. */
  lead: number
  at: number
  /** The value's place. */
  start: number
  end: number
}

/** The members of every object of a JSON text that is known to parse. */
function objectsOf(json: string): Member[][] {
  const objects: Member[][] = []
  let at = 0
  const space = () => {
    while (/\s/.test(json[at] ?? '')) at++
  }
  const string = (): string => {
    const start = at++
    while (json[at] !== '"') at += json[at] === '\\' ? 2 : 1
    return JSON.parse(json.slice(start, ++at)) as string
  }
  const value = (): void => {
    space()
    if (json[at] === '"') return void string()
    if (json[at] !== '{' && json[at] !== '[') {
      while (at < json.length && !/[\s,\]}]/.test(json[at])) at++
      return
    }
    const isObject = json[at++] === '{'
    const members: Member[] = []
    for (;;) {
      const lead = at
      space()
      if (json[at] === '}' || json[at] === ']') break
      if (isObject) {
        const keyAt = at
        const key = string()
        space()
        at++ // :
        space()
        const start = at
        value()
        members.push({ at: keyAt, end: at, key, lead, start })
      } else value()
      space()
      if (json[at] !== ',') break
      at++
    }
    space()
    at++
    if (isObject) objects.push(members)
  }
  value()
  return objects
}

/** The file's text with `audio` set in the object of every sentence id named. */
export function withAudioNames(json: string, names: ReadonlyMap<string, string>): string {
  const edits: { end: number; start: number; text: string }[] = []
  for (const members of objectsOf(json)) {
    const id = members.find(({ key }) => key === 'id')
    if (!id) continue
    const name = names.get(JSON.parse(json.slice(id.start, id.end)) as string)
    if (name === undefined) continue
    const audio = members.find(({ key }) => key === 'audio')
    if (audio) edits.push({ end: audio.end, start: audio.start, text: JSON.stringify(name) })
    // After the id, laid out as the id is.
    else edits.push({ end: id.end, start: id.end, text: `,${json.slice(id.lead, id.at)}"audio": ${JSON.stringify(name)}` })
  }
  return edits.toSorted((a, b) => b.start - a.start).reduce((text, edit) => text.slice(0, edit.start) + edit.text + text.slice(edit.end), json)
}
