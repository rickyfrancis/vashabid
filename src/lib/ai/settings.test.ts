import { describe, expect, test } from 'vitest'

import { parseAiSettings } from './settings'

const key = 'sk-ant-test-4711'
const anthropic = { AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: key }

describe('the AI settings', () => {
  test('are off when none is set, or all are empty, without a warning', () => {
    const off = { limits: { dailyRequests: 200, dailyUsd: 2, monthlyUsd: 60 }, provider: null, warning: null }
    expect(parseAiSettings({})).toEqual(off)
    expect(parseAiSettings({ AI_DAILY_LIMIT_USD: '', AI_MONTHLY_LIMIT_USD: ' ', AI_PROVIDER: '', ANTHROPIC_API_KEY: '' })).toEqual(off)
    // A key alone switches nothing on.
    expect(parseAiSettings({ ANTHROPIC_API_KEY: key })).toEqual(off)
  })

  test('are read for Anthropic, with a model for a purpose where one is set', () => {
    expect(parseAiSettings({ ...anthropic, AI_MODEL_CONVERSATION: '', AI_MODEL_GRADING: ' claude-sonnet-5-5 ' })).toEqual({
      limits: { dailyRequests: 200, dailyUsd: 2, monthlyUsd: 60 },
      provider: { apiKey: key, models: { grading: 'claude-sonnet-5-5' }, name: 'anthropic' },
      warning: null,
    })
  })

  test('are off without the key, and say so', () => {
    const settings = parseAiSettings({ AI_PROVIDER: 'anthropic' })
    expect(settings.provider).toBeNull()
    expect(settings.warning).toMatch(/ANTHROPIC_API_KEY/)
  })

  test('set other limits, 0 included', () => {
    expect(parseAiSettings({ AI_DAILY_LIMIT_USD: '0.50', AI_DAILY_REQUESTS: '20', AI_MONTHLY_LIMIT_USD: '0' }).limits).toEqual({ dailyRequests: 20, dailyUsd: 0.5, monthlyUsd: 0 })
  })

  test.each([
    ['AI_PROVIDER', ['openai', 'Anthropic', key]],
    ['AI_DAILY_LIMIT_USD', ['-1', '2 USD', '$2', '1e3', '1,5', 'none', 'Infinity']],
    ['AI_DAILY_REQUESTS', ['-1', '1.5', 'many', '1e3']],
    ['AI_MONTHLY_LIMIT_USD', ['-1', 'unlimited']],
    ['ANTHROPIC_API_KEY', ['sk-ant two words', 'sk-ant\r\nx-other: header', 'sk-ant-ä']],
    // Without a price the cost of a request can't be limited.
    ['AI_MODEL_GRADING', ['claude-opus-4-8', 'gpt-5', 'best', 'toString']],
  ])('refuse a %s that cannot be right, without repeating it', (name, values) => {
    for (const value of values) {
      let message = ''
      try {
        parseAiSettings({ ...anthropic, [name]: value })
      } catch (error) {
        message = (error as Error).message
      }
      expect(message, value).toMatch(new RegExp(`^${name} is not valid\\.`))
      expect(message).not.toContain(value)
      expect(message).not.toContain(key)
    }
  })

  test('allow the fake provider while developing and testing, never in production', () => {
    expect(parseAiSettings({ AI_PROVIDER: 'fake' }).provider).toEqual({ name: 'fake' })
    expect(parseAiSettings({ AI_PROVIDER: 'fake', NODE_ENV: 'development' }).provider).toEqual({ name: 'fake' })
    expect(() => parseAiSettings({ AI_PROVIDER: 'fake', NODE_ENV: 'production' })).toThrow(/^AI_PROVIDER is not valid\..*production/)
  })
})
