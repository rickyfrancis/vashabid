import type { Spent } from '@/lib/ai/offline'

export const count = (amount: number, what: string) => `${amount} ${what}${amount === 1 ? '' : 's'}`
export const number = (value: number) => value.toLocaleString('en')
/** Rounded up: it is the most it can cost. */
export const dollars = (value: number) => `$${(Math.ceil(value * 100) / 100).toFixed(2)}`
export const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

/** What was used, said at the end of a command, also when it stops early: what was asked for is paid for. */
export function usage(spent: Spent): string {
  const { cacheRead, cacheWrite, input, output } = spent.tokens
  return `Tokens: ${number(input + cacheWrite)} in, ${number(output)} out, ${number(cacheRead)} from the cache. Cost: $${spent.costUsd.toFixed(4)}.`
}

/** A situation in a line of a report: its beginning only. */
export const brief = (text: string, length = 60) => (text.length > length ? `${text.slice(0, length).trimEnd()}…` : text)
