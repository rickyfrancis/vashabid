'use client'

import { useForm } from '@payloadcms/ui'
import { useEffect } from 'react'

/**
 * Payload's form asks for a password and can't be told not to. `custom.scss` hides its two fields while an invitation
 * is made, and this fills them, so that the form can be saved. The server sets another password, whatever comes
 * (`keepPasswordUnknown`); this one is random too, in case it ever would not.
 */
export function UnknownPassword() {
  const { dispatchFields } = useForm()

  useEffect(() => {
    const bytes = crypto.getRandomValues(new Uint8Array(32))
    const value = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
    for (const path of ['password', 'confirm-password']) {
      dispatchFields({ path, type: 'UPDATE', valid: true, value })
    }
  }, [dispatchFields])

  return null
}
