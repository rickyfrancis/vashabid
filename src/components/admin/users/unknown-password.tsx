'use client'

import { useAllFormFields } from '@payloadcms/ui'
import { useEffect } from 'react'

const PATHS = ['password', 'confirm-password']

/**
 * Payload's form asks for a password and can't be told not to. `custom.scss` hides its two fields while an invitation
 * is made, and this fills them, so that the form can be saved. The server sets another password, whatever comes
 * (`keepPasswordUnknown`); this one is random too, in case it ever would not.
 */
export function UnknownPassword() {
  const [fields, dispatchFields] = useAllFormFields()

  // With every change of the fields: the form starts them anew once it is shown, which would leave these two empty.
  useEffect(() => {
    if (PATHS.every((path) => Boolean(fields[path]?.value))) return
    const bytes = crypto.getRandomValues(new Uint8Array(32))
    const value = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
    for (const path of PATHS) dispatchFields({ path, type: 'UPDATE', valid: true, value })
  }, [dispatchFields, fields])

  return null
}
