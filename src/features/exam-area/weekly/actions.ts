'use server'

import { weeklyEmails } from './weekly-emails'

export type StopState = { status: 'dead-link' | 'idle' | 'stopped' }

/** Stops the weekly email with the link from an email (#161): no sign-in, the link's token is the proof. */
export async function stopWeeklyEmail(_previous: StopState, form: FormData): Promise<StopState> {
  return { status: (await weeklyEmails().stop(form.get('account'), form.get('token'))) ? 'stopped' : 'dead-link' }
}
