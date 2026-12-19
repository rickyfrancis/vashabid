'use client'

import { Eye, EyeOff } from 'lucide-react'
import { useState, type ComponentPropsWithoutRef } from 'react'

export function PasswordInput({
  showLabel,
  ...props
}: Omit<ComponentPropsWithoutRef<'input'>, 'type'> & { showLabel: string }) {
  const [shown, setShown] = useState(false)
  return (
    <div className="ds-input-wrap">
      <input {...props} type={shown ? 'text' : 'password'} />
      <button
        // One name, pressed or not: the state says which it is.
        aria-label={showLabel}
        aria-pressed={shown}
        className="ds-icon-btn ds-input-action"
        onClick={() => setShown(!shown)}
        type="button"
      >
        {shown ? <EyeOff aria-hidden="true" className="ds-icon" /> : <Eye aria-hidden="true" className="ds-icon" />}
      </button>
    </div>
  )
}
