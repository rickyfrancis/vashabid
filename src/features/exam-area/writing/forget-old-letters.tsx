'use client'

import { useEffect } from 'react'

import { letterBackup } from './letter-backup'

/** On every page of the site: a letter that never reached the server does not stay in this browser for good. */
export function ForgetOldLetters() {
  useEffect(() => letterBackup.forgetOld(), [])
  return null
}
