import { describe, expect, it } from 'vitest'

import { checkTranscription, keyWordsOf } from './compare'

const transcript =
  'Achtung bitte. Der Zug nach Hamburg fährt heute um vierzehn Uhr zwanzig von Gleis sieben ab. Die Fahrkarte kostet neunzehn Euro fünfzig. Frau Becker, bitte kommen Sie am dritten Mai zur Information.'

describe('checking a recording by transcribing it again', () => {
  it('passes what was said, whatever the case, the punctuation and digits of the transcription', () => {
    const heard = 'Achtung, bitte! Der Zug nach Hamburg fährt heute um 14.20 Uhr von Gleis 7 ab. Die Fahrkarte kostet 19,50 €. Frau Becker, bitte kommen Sie am 3. Mai zur Information.'

    expect(checkTranscription(transcript, heard, 0.05)).toEqual({ difference: 0, differences: [], missing: [], passed: true })
  })

  it('lets a few words differ, up to the limit', () => {
    const heard = transcript.replace('Fahrkarte', 'Karte')

    expect(checkTranscription(transcript, heard, 0.05)).toMatchObject({ differences: ['fahrkarte → karte'], missing: [], passed: true })
    expect(checkTranscription(transcript, heard, 0.02)).toMatchObject({ passed: false })
  })

  it('fails when a number, time, price or name is not there exactly', () => {
    expect(checkTranscription(transcript, transcript.replace('neunzehn Euro', 'neun Euro'), 0.05)).toMatchObject({ missing: ['neunzehn'], passed: false })
    expect(checkTranscription(transcript, transcript.replace('Becker', 'Decker'), 0.05)).toMatchObject({ missing: ['becker'], passed: false })
    expect(checkTranscription(transcript, transcript.replace(' Mai', ' Mal'), 0.05)).toMatchObject({ missing: ['mai'], passed: false })
  })

  it('takes a name as heard when it sounds the same, however speech-to-text spells it', () => {
    expect(checkTranscription('Guten Tag, Herr Okoye, hier ist Frau Becker.', 'Guten Tag, Herr Okoje, hier ist Frau Bäcker.', 0)).toEqual({ difference: 0, differences: [], missing: [], passed: true })
    expect(checkTranscription('Das ist Dr. Weber.', 'Das ist Doktor Weber.', 0)).toMatchObject({ passed: true })
  })

  it('reads a digit with a full stop before a capital as the transcript has it: a number that ends a sentence, or an ordinal', () => {
    const numbers = 'Beim Würfeln hatte Paul zuerst die Sieben. Danach kam die Neun. So gewann er.'
    expect(checkTranscription(numbers, 'Beim Würfeln hatte Paul zuerst die 7. Danach kam die 9. So gewann er.', 0)).toMatchObject({ passed: true })
    expect(checkTranscription('Wir wohnen im zweiten Stock.', 'Wir wohnen im 2. Stock.', 0)).toMatchObject({ passed: true })
    // Either reading, but what was said still counts exactly.
    expect(checkTranscription(numbers, 'Beim Würfeln hatte Paul zuerst die 8. Danach kam die 9. So gewann er.', 0.05)).toMatchObject({ missing: ['sieben'], passed: false })
    expect(checkTranscription('Wir wohnen im zweiten Stock.', 'Wir wohnen im zwei Stock.', 0.05)).toMatchObject({ missing: ['zweiten'], passed: false })
  })

  it('shows what is missing and what was heard in addition', () => {
    const { difference, differences } = checkTranscription('Bitte kommen Sie morgen.', 'Bitte kommen Sie doch nicht.', 0.05)

    expect(differences).toEqual(['+ doch', 'morgen → nicht'])
    expect(difference).toBe(0.5)
  })
})

describe('the words that must be there exactly', () => {
  it('are numbers, times, prices, dates, and names after Herr or Frau or spelled', () => {
    expect(keyWordsOf('Frau Becker, kommen Sie am dritten Mai um 9:30 Uhr. Es kostet einen Euro.')).toEqual(['becker', 'dritten', 'mai', 'neun', 'uhr', 'dreißig', 'euro'])
    expect(keyWordsOf('Mein Name ist S-C-H-U-L-Z.')).toEqual(['es', 'ce', 'ha', 'u', 'el', 'zett'])
    expect(keyWordsOf('Guten Tag, ich habe eine Frage.')).toEqual([])
  })
})
