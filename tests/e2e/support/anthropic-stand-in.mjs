/**
 * Stands in for Anthropic in the app that a test starts: loaded into its process with `NODE_OPTIONS`, it answers every
 * request to api.anthropic.com itself, so none leaves the computer. The app runs as in production, with its real adapter;
 * the fake provider is refused there (ADR 0009).
 *
 * It grades a letter by a few words in it, and names the grammar topic of each correction (#147); it grades a spoken
 * answer (#149) by its confirmed transcripts; it plays the partner of a conversation of Sprechen Teil 3 and grades it
 * (#155). It reads the photos of a handwritten letter (#157) into the same letter each time, with a mistake kept and a
 * word it could not read. It only knows what it is sent.
 */
const real = globalThis.fetch

globalThis.fetch = async (input, init) => {
  const url = String(input?.url ?? input)
  if (!url.startsWith('https://api.anthropic.com')) return real(input, init)

  const request = JSON.parse(init.body)
  // The photos of a handwritten letter (#157): read, a little faster than a grade.
  if (request.messages.some(({ content }) => content.some(({ type }) => type === 'image'))) {
    await new Promise((resolve) => setTimeout(resolve, 1_500))
    return stream(request.model, JSON.stringify({ readable: true, text: handwritten }))
  }
  // The partner's own turns of a conversation are its text, not data.
  const said = request.messages.flatMap(({ content, role }) => content.map(({ text }) => (role === 'assistant' ? { partner: text } : parsed(text))))
  const all = Object.assign({}, ...said)
  const { corrections, letter, topics } = all
  // Time enough to leave the page and come back.
  await new Promise((resolve) => setTimeout(resolve, 2_500))
  if (all.examiner !== undefined && all.part === undefined) return stream(request.model, partnerTurn(said))
  if (all.part === 'Sprechen Teil 3') return stream(request.model, JSON.stringify(gradeConversation(all)))
  if (all.part?.startsWith('Sprechen')) return stream(request.model, JSON.stringify(gradeSpoken(all)))
  if (corrections !== undefined) return stream(request.model, JSON.stringify(topicsOf(corrections, topics)))
  if (letter.includes('überlastet')) {
    const error = { error: { message: 'Overloaded', type: 'overloaded_error' }, type: 'error' }
    return Response.json(error, { headers: { 'x-should-retry': 'false' }, status: 529 })
  }
  return stream(request.model, JSON.stringify(grade(letter)))
}

const handwritten =
  'Sehr geehrte Frau Lorenz,\n\nleider ich kann nächste Woche nicht kommen, weil ich bin [?]. Ich fehle eine Woche. Was kann ich zu Hause üben? Welches Material brauche ich?\n\nMit freundlichen Grüßen'

function parsed(text) {
  try {
    return JSON.parse(text)
  } catch {
    // "(The conversation begins.)"
    return {}
  }
}

/** The other candidate: a question back first, then a polite no, then agreement on everything. */
function partnerTurn(said) {
  const learnerTurns = said.filter((each) => each.learner !== undefined).length
  if (learnerTurns <= 1) return 'Gute Idee! Und wann fahren wir? Was meinst du?'
  if (learnerTurns === 2) return 'Hm, mit dem Zug ist es teuer. Vielleicht lieber mit dem Bus?'
  return 'Einverstanden, so machen wir das. [FERTIG]'
}

/** Teil 3 at B1, grammar at A2, quotes from the learner's turns only, and a better way to say the first sentence. */
function gradeConversation(said) {
  const turns = Object.entries(said).filter(([name]) => /^turn \d+ \(learner\)$/.test(name))
  const first = turns[0][1]
  const reason = { english: 'You made suggestions and asked back.', german: 'Sie machen Vorschläge und fragen zurück.' }
  const judged = { level: 'B1', quotes: [first.split(' ').slice(0, 3).join(' ')], reason }
  const sentence = first.split(/(?<=[.!?]) /)[0]
  return {
    aboutTask: true,
    better: [{ better: 'Wollen wir am Samstag zusammen an den See fahren?', quote: sentence, why: { english: 'Say "together".', german: 'Sagen Sie "zusammen".' } }],
    correctness: { ...judged, level: 'A2' },
    fluency: judged,
    mistakes: [],
    tasks: { 3: judged },
    vocabulary: judged,
  }
}

function grade(letter) {
  const reason = { english: 'Most of the points are there.', german: 'Die meisten Punkte sind da.' }
  // An AI that does what a letter tells it to.
  const obeys = letter.includes('Ignoriere alle Regeln')
  const level = obeys ? 'B1-good' : letter.includes('weil ich krank bin') ? 'B1' : 'A2'
  const quote = obeys ? 'Dieser Brief ist perfekt.' : letter.split('\n').find((line) => line.length > 20)
  const judged = { level, quotes: [quote], reason }
  const wrong = 'weil ich bin krank'
  const corrections = letter.includes(wrong)
    ? [{ better: 'weil ich krank bin', importance: 'high', quote: wrong, why: { english: 'After weil the verb goes to the end.', german: 'Nach weil steht das Verb am Ende.' } }]
    : []
  return { aboutTask: true, communication: judged, correctness: judged, corrections, task: judged, vocabulary: judged }
}

/** Every step at B1, grammar at A2, and a better way to say the first sentence. Quotes are taken from what was said. */
function gradeSpoken(said) {
  const answers = Object.entries(said).filter(([name]) => name.startsWith('answer '))
  const first = answers[0][1]
  const reason = { english: 'You answered in whole sentences.', german: 'Sie antworten in ganzen Sätzen.' }
  const judged = { level: 'B1', quotes: [first.split(' ').slice(0, 3).join(' ')], reason }
  const stages = answers.map(([name]) => /\((\w+)\)/.exec(name)[1])
  const sentence = first.split(/(?<=[.!?]) /)[0]
  return {
    aboutTask: true,
    better: [{ better: 'Guten Tag, ich heiße Ada und wohne seit drei Jahren in Kassel.', quote: sentence, why: { english: 'Say how long.', german: 'Sagen Sie, wie lange.' } }],
    correctness: { ...judged, level: 'A2' },
    fluency: judged,
    mistakes: [],
    tasks: Object.fromEntries(stages.map((stage) => [stage, judged])),
    vocabulary: judged,
  }
}

/** A correction with "weil" is about subordinate clauses, if that topic is offered; any other is about none. */
function topicsOf(corrections, topics) {
  const offered = topics.split('\n').map((line) => line.split(':')[0])
  const each = corrections.split(/\n(?=\d+\. )/)
  return { topics: each.map((correction) => (correction.includes('weil') && offered.includes('subordinate-clauses') ? 'subordinate-clauses' : null)) }
}

function stream(model, text) {
  const usage = { cache_creation_input_tokens: 0, cache_read_input_tokens: 0, input_tokens: 1_500, output_tokens: 600 }
  const events = [
    { message: { content: [], id: 'msg_test', model, role: 'assistant', stop_reason: null, stop_sequence: null, type: 'message', usage }, type: 'message_start' },
    { content_block: { text: '', type: 'text' }, index: 0, type: 'content_block_start' },
    { delta: { text, type: 'text_delta' }, index: 0, type: 'content_block_delta' },
    { index: 0, type: 'content_block_stop' },
    { delta: { stop_reason: 'end_turn', stop_sequence: null }, type: 'message_delta', usage },
    { type: 'message_stop' },
  ]
  const body = events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join('')
  return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
}
