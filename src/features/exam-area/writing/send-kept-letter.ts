import type { SendResult } from '@/features/installable-app/outbox/outbox'
import { LetterKeeper, type KeeperState } from './letter-keeper'
import { letterBackup } from './letter-backup'
import { whyRefused, type LetterConnection } from './requests'
import type { WritingView } from './types'

const GOING_ON: ReadonlyArray<KeeperState['status']> = ['opening', 'saving', 'unsaved']
const MAY_WAIT: ReadonlyArray<KeeperState['status']> = ['offline', 'signed-out', 'unreachable']

/**
 * Sends a letter that its page could not send and that is no longer open (#169). The letter keeper does it, as the page
 * would: it stays the one that writes to the server, with its rules for what goes on from what. Whatever it will not send
 * by itself (another text on the server, a letter handed in meanwhile) stays in the browser, for the learner's own visit.
 */
export async function sendKeptLetter({ account, id, task }: { account: number; id: number; task: number }, server: LetterConnection): Promise<SendResult> {
  if (letterBackup.find(account, { id }).length === 0) return 'sent'
  let view: null | WritingView
  try {
    view = await server.load()
  } catch (error) {
    const why = whyRefused(error)
    return why === 'switched-off' ? 'dropped' : why === 'other-account' ? why : 'retry'
  }
  const draft = [view?.first, view?.second].find((letter) => letter?.id === id && letter.state === 'draft')
  if (!draft) return 'dropped'

  const keeper = new LetterKeeper(draft, { account, task }, { closed: () => {}, load: server.load, save: server.save })
  const settled = new Promise<void>((resolve) => {
    const look = () => {
      if (!GOING_ON.includes(keeper.current().status)) resolve()
    }
    keeper.subscribe(look)
  })
  keeper.start()
  await settled
  // Read once it is over: what waits beside the editor is set after the status.
  const { offered, origin, status } = keeper.current()
  keeper.stop()
  if (status === 'other-account') return status
  if (MAY_WAIT.includes(status)) return 'retry'
  // `saved` with the server's own text on the page: the kept one waits beside it, for the learner to take or not.
  return status === 'saved' && !(origin === 'saved' && offered) ? 'sent' : 'dropped'
}
