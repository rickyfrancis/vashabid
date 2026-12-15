import type { DeleteAccountResult } from './service'

/** Why the account is still there after the form was sent. */
export type DeleteAccountRefusal = Exclude<DeleteAccountResult['kind'], 'deleted'> | 'failed' | 'unconfirmed'

export type DeleteAccountFormState = { status: 'idle' } | { status: DeleteAccountRefusal }
