import type { AiAccount } from './types'

/** Whether an account may use AI. Nobody may until something says who. */
export async function mayUseAi(account: AiAccount): Promise<boolean> {
  void account
  return false
}
