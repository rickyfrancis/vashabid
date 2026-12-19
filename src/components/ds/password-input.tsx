'use client'

import { Eye, EyeOff } from 'lucide-react'
import { useState, type ComponentPropsWithoutRef } from 'react'

export function PasswordInput({
  hideLabel,
  showLabel,
  ...props
}: Omit<ComponentPropsWithoutRef<'input'>, 'type'> & { hideLabel: string; showLabel: string }) {
  const [shown, setShown] = useState(false)
  return (
    <div className="ds-input-wrap">
      <input {...props} type={shown ? 'text' : 'password'} />
      <button
        aria-label={shown ? hideLabel : showLabel}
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
