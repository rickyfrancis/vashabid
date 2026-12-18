import { setTimeout as sleep } from 'node:timers/promises'

import { kindOf } from '@/lib/error-kind'
import { getPayloadClient } from '@/lib/payload'
import { mayUseAi } from './access'
import { consentSince, giveConsent, hasConsent, withdrawConsent } from './consent'
import type { AiProvider, ProviderAnswer, ProviderMessage, ProviderRequest } from './provider'
import type { AiSettings } from './settings'
import { block, blocks, toProviderRequest } from './request'
import { Spending, type Spent } from './spending'
import {
  AiRequestError,
  pictureLimits,
  type AiAccount,
  type AiConsent,
  type AiData,
  type AiFailure,
  type AiRequest,
  type AiResult,
  type ConversationRequest,
  type Purpose,
  type StructuredRequest,
} from './types'

/** How long an answer may take, with every repetition, in milliseconds. A structured one that is asked for once more has it again. */
const PATIENCE: Record<Purpose, number> = { conversation: 45_000, explanation: 60_000, grading: 330_000, handwriting: 330_000 }

/** How long both answers may take together where a page waits for them. Proxies give up after 100 seconds. */
const PAGE_PATIENCE: Partial<Record<Purpose, number>> = { conversation: 85_000, explanation: 85_000 }

/** How long a reservation counts for an account's day: longer than any request runs. */
const RESERVED_FOR = 2 * Math.max(...Object.values(PATIENCE)) + 2 * 60_000

/** How much of its time must be left to send a request again. With less, it would only be paid for and cut off. */
const WORTH_IT = 1 / 4

/** How often a request is sent again when the provider did nothing with it. */
const REPETITIONS = 2

/** Before the first repetition, in milliseconds, when the provider doesn't say; twice as long before the next. */
const PAUSE = 500

interface Options {
  getPayload?: typeof getPayloadClient
  limits: AiSettings['limits']
  now?: () => number
  patience?: Partial<typeof PATIENCE>
  /** Null: there is no AI here. */
  provider: AiProvider | null
}

type Asker = Pick<AiRequest, 'account' | 'objection' | 'work'>

/** Null: the answer doesn't have the form that was asked for. */
type Read<T> = (text: string) => Promise<{ value: T } | null>

/** What came of sending a request once. */
interface Attempt<T> {
  again?: ProviderAnswer['again']
  /** For the log, if it comes to nothing. */
  problem?: string
  result: AiResult<T>
}

/**
 * The AI, for features: they name a purpose and get an answer, or a reason they can explain to the learner. No method
 * throws.
 *
 * **Grading and handwriting must not run inside a page request**: they can take 11 minutes, and proxies give up after
 * 100 seconds. The feature stores the work first and shows the result when it is there. An explanation or a turn of a
 * conversation can be waited for.
 */
export class AiService {
  private readonly getPayload: typeof getPayloadClient
  private readonly patience: Record<Purpose, number>
  private readonly provider: AiProvider | null
  private readonly spending: Spending

  constructor(options: Options) {
    this.getPayload = options.getPayload ?? getPayloadClient
    this.patience = { ...PATIENCE, ...options.patience }
    this.provider = options.provider
    this.spending = new Spending(options.limits, RESERVED_FOR, options.now ?? Date.now)
  }

  /** An answer in the form of a schema. One that doesn't match is asked for once more. */
  structured<T>({ schema, ...request }: StructuredRequest<T>): Promise<AiResult<T>> {
    const read: Read<T> = async (text) => {
      try {
        return { value: await schema.parseAsync(JSON.parse(text)) }
      } catch {
        // No JSON, not the form, or a check of the schema's own that throws.
        return null
      }
    }
    return this.ask(request, () => [{ from: 'learner', parts: blocks(request.data) }], read, schema)
  }

  text(request: AiRequest): Promise<AiResult<string>> {
    return this.ask(request, () => [{ from: 'learner', parts: blocks(request.data) }], asIs)
  }

  /** The AI's next turn; with no turns so far, the first one. */
  converse({ turns, ...request }: ConversationRequest): Promise<AiResult<string>> {
    const messages = (): ProviderMessage[] => {
      const before = blocks(request.data)
      // Providers want a message before they speak.
      if (before.length === 0 && turns[0]?.from !== 'learner') before.push('(The conversation begins.)')
      return [
        ...(before.length > 0 ? [{ from: 'learner' as const, parts: before }] : []),
        ...turns.map(({ from, text }) => ({ from, parts: [from === 'learner' ? block('learner', text) : text] })),
      ]
    }
    return this.ask(request, messages, asIs)
  }

  /** To whom the account's data would go, and whether it agrees to that. */
  async consent(account: AiAccount): Promise<AiConsent> {
    if (!this.provider) return { kind: 'not-available' }
    const { name: provider } = this.provider
    try {
      const givenAt = await consentSince(await this.getPayload(), account, provider)
      return givenAt ? { givenAt, kind: 'agreed', provider } : { kind: 'not-agreed', provider }
    } catch (error) {
      return consentFailed('read', error)
    }
  }

  /**
   * The signed-in account agrees that its data goes to the provider that the page named. Nothing is stored when that is
   * not the provider (any more).
   */
  async giveConsent(account: AiAccount, provider: string): Promise<{ kind: 'agreed' | 'failed' | 'other-provider' }> {
    if (provider !== this.provider?.name) return { kind: 'other-provider' }
    try {
      await giveConsent(await this.getPayload(), account, provider)
      return { kind: 'agreed' }
    } catch (error) {
      return consentFailed('given', error)
    }
  }

  /** Whether there is an agreement to withdraw, with whichever provider. Works without one too. */
  async hasConsent(account: AiAccount): Promise<boolean> {
    try {
      return await hasConsent(await this.getPayload(), account)
    } catch (error) {
      consentFailed('read', error)
      return false
    }
  }

  /** Works without a provider too. `failed`: the account still agrees, and has to be told so. */
  async withdrawConsent(account: AiAccount): Promise<{ kind: 'failed' | 'withdrawn' }> {
    try {
      await withdrawConsent(await this.getPayload(), account)
      return { kind: 'withdrawn' }
    } catch (error) {
      return consentFailed('withdrawn', error)
    }
  }

  private async ask<T>(
    { account, data, instructions, objection, purpose, work }: AiRequest,
    messages: () => ProviderMessage[],
    read: Read<T>,
    schema?: ProviderRequest['schema'],
  ): Promise<AiResult<T>> {
    if (!this.provider) return { kind: 'not-available' }
    if (!picturesFit(data)) return { kind: 'too-large' }
    try {
      const request = toProviderRequest({ data, instructions, purpose, schema }, messages())
      const started = Date.now()
      const patience = this.patience[purpose]
      const result = await this.answer(this.provider, { account, objection, work }, request, read, patience)
      if (result.kind !== 'invalid-answer') return result
      const left = (PAGE_PATIENCE[purpose] ?? Infinity) - (Date.now() - started)
      return left < patience * WORTH_IT ? result : await this.answer(this.provider, { account, objection, work }, request, read, Math.min(patience, left))
    } catch (error) {
      console.error(`An AI request failed (${error instanceof AiRequestError ? error.message : kindOf(error)}).`)
      return { kind: 'failed' }
    }
  }

  /** An answer in this time. The request is sent again only if the provider did nothing with it. */
  private async answer<T>(
    provider: AiProvider,
    asker: Asker,
    request: ProviderRequest,
    read: Read<T>,
    patience: number,
  ): Promise<AiResult<T>> {
    const end = Date.now() + patience
    const signal = AbortSignal.timeout(patience)

    for (let repetition = 0; ; repetition += 1) {
      const { again, problem, result } = await this.attempt(provider, asker, request, read, signal)
      const pause = again?.afterMs ?? PAUSE * 2 ** repetition
      if (!again || repetition === REPETITIONS || end - Date.now() - pause < patience * WORTH_IT) {
        if (problem) console.error(problem)
        return result
      }
      await sleep(pause)
    }
  }

  /** Sends the request once, after every check and with its highest cost reserved. */
  private async attempt<T>(
    provider: AiProvider,
    { account, objection, work }: Asker,
    request: ProviderRequest,
    read: Read<T>,
    signal: AbortSignal,
  ): Promise<Attempt<T>> {
    if (signal.aborted) return { result: { kind: 'timeout' } }
    const payload = await this.getPayload()
    if (!(await mayUseAi(payload, account))) return { result: { kind: 'not-allowed' } }
    if (!(await consentSince(payload, account, provider.name))) return { result: { kind: 'no-consent' } }

    const prepared = provider.prepare(request)
    const { maxCostUsd, model } = prepared
    const reservation = await this.spending.reserve(payload, { account, maxCostUsd, model, provider: provider.name, purpose: request.purpose, work })
    if (typeof reservation === 'string') return { result: { kind: reservation } }

    // Reserving can take a while, as requests wait for each other, and consent may be gone by now.
    let against: AiFailure | null = 'failed'
    try {
      against = (await consentSince(payload, account, provider.name)) ? ((await objection?.()) ?? null) : 'no-consent'
    } finally {
      if (against) await store(() => this.spending.release(payload, reservation))
    }
    if (against) return { result: { kind: against } }

    const answer = await prepared.send(signal)
    const found = answer.outcome === 'answered' ? await read(answer.text) : null
    const outcome = answer.outcome === 'answered' && !found ? 'invalid-answer' : answer.outcome
    await store(() => this.spending.settle(payload, reservation, { ...answer, outcome }))
    return found ? { result: { kind: 'answered', ...found } } : { again: answer.again, ...failure<T>(outcome, answer.detail) }
  }
}

/** Writes to our books, twice if need be. Never throws: the learner gets the answer that is paid for, whatever happens here. */
async function store(write: () => Promise<void>): Promise<void> {
  for (const last of [false, true]) {
    try {
      return await write()
    } catch (error) {
      if (last) console.error(`The cost of an AI request could not be stored (${kindOf(error)}). It counts at its highest.`)
    }
  }
}

function failure<T>(outcome: Spent['outcome'], detail = ''): Pick<Attempt<T>, 'problem' | 'result'> {
  const because = (what: string) => [what, detail].filter(Boolean).join(' ')
  switch (outcome) {
    case 'cut-off':
    case 'invalid-answer':
    case 'refused':
      return { result: { kind: outcome } }
    case 'spent':
      return { problem: `The spending limit at the AI provider is reached${detail && ` (${detail})`}.`, result: { kind: 'site-limit' } }
    case 'wrong-key':
      return { problem: `An AI request failed (${because(outcome)}).`, result: { kind: 'not-available' } }
    case 'answered':
    case 'failed':
      return { problem: `An AI request failed (${because('failed')}).`, result: { kind: 'failed' } }
    case 'busy':
    case 'timeout':
      return { problem: `An AI request failed (${because(outcome)}).`, result: { kind: outcome } }
  }
}

function consentFailed(what: 'given' | 'read' | 'withdrawn', error: unknown): { kind: 'failed' } {
  console.error(`AI consent could not be ${what} (${kindOf(error)}).`)
  return { kind: 'failed' }
}

const asIs: Read<string> = async (value) => ({ value })

function picturesFit(data: AiData[]): boolean {
  const sizes = data.flatMap((item) => ('image' in item ? [item.image.byteLength] : []))
  return sizes.length <= pictureLimits.count && sizes.every((size) => size <= pictureLimits.bytes)
}
