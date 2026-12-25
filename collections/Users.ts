import type { CollectionConfig } from 'payload'

import {
  accountStatuses,
  canAccessAdminPanel,
  canCreateUsers,
  canDeleteUsers,
  canManageUserSecurityFields,
  canReadUsers,
  canUnlockUsers,
  canUpdateOwnEmail,
  canUpdateUsers,
  nobodyField,
  userRoles,
} from '../src/lib/payload/access'
import type { AccountFeature } from '../src/features/account-features/features'
import { examKeys, exams } from '../src/features/exams/registry'
import { startPages } from '../src/features/exams/start-page'
import { locales } from '../src/features/i18n/types'
import { supportModes } from '../src/features/i18n/support-mode'
import { modePreferences, textSizes, themes } from '../src/features/design/themes'
import { loginLock, sessionRules } from '../src/features/auth/sign-in-rules'
import { noteDecisions } from '../src/lib/payload/old-decisions'
import { parseHttpsOnly } from '../src/lib/security-headers/https-only'
import { forgottenPasswordEndpoints } from './endpoints/forgotten-password'
import { invitationEndpoint } from './endpoints/invitation'
import { keepPasswordUnknown, sendInvitation } from './hooks/invitations'
import { forgetSuccessfulLogin, limitFailedLogins } from './hooks/login-limit'
import { keepSessionEnd } from './hooks/session-end'
import { hashWherePayloadWillNot } from './hooks/sign-in-timing'
import {
  confirmEditorialAddress,
  endOpenLinks,
  enforceSignupRateLimit,
  enforceSignupSubmission,
  forceLearnerDefaults,
  keepLastAdmin,
  refuseClosedSignup,
  rejectSuspendedLogin,
  removeAccountData,
} from './hooks/users'

/**
 * Identity: credentials, role, account status, and the two preferences every
 * role has. How a *learner* wants to study lives next door in
 * `learner-profiles`.
 *
 * `create` is open to anonymous visitors, because signing up must not require
 * an account to already exist. Payload cannot disable its public REST endpoint
 * per collection, so every signup rule lives in the hooks below rather than in
 * the server action — that is what keeps `POST /api/users` and the public form
 * subject to exactly the same constraints. Two guards make that safe:
 *
 * - `role` and `accountStatus` carry admin-only *field* access, and field
 *   access deletes a value the caller may not write rather than raising, so an
 *   injected `role: 'admin'` is gone before any collection hook runs.
 * - `forceLearnerDefaults` then sets the trusted values outright.
 *
 * With `SIGNUP=invitation` or `MEMBERS_ONLY=true` only an admin makes accounts:
 * `refuseClosedSignup` sees every way to make one (#130).
 *
 * There is deliberately no first-user promotion. Admins are provisioned by
 * `pnpm seed`; nothing reachable from the network can mint one.
 */
export const Users: CollectionConfig = {
  slug: 'users',
  access: {
    admin: canAccessAdminPanel,
    create: canCreateUsers,
    delete: canDeleteUsers,
    read: canReadUsers,
    unlock: canUnlockUsers,
    update: canUpdateUsers,
  },
  admin: {
    defaultColumns: ['email', 'displayName', 'role', 'accountStatus'],
    useAsTitle: 'email',
  },
  auth: {
    // With `HTTPS_ONLY=true` the session cookie goes over HTTPS only (Payload sends it without `Secure` by default).
    // Read when the app starts, like the header that keeps browsers on HTTPS.
    cookies: { secure: parseHttpsOnly(process.env.HTTPS_ONLY) },
    // Stated rather than inherited, because the signup and login rules below
    // depend on them. A session lasts 30 days and is renewed while it is used
    // (`SessionKeeper`); the lockout is Payload's own brute-force defence and
    // complements the per-client limiters of signups and failed logins.
    // The sign-in form tells every failed sign-in about the pause (#166).
    lockTime: loginLock.minutes * 60 * 1000,
    maxLoginAttempts: loginLock.attempts,
    tokenExpiration: sessionRules.lastsSeconds,
    verify: false,
  },
  endpoints: [...forgottenPasswordEndpoints, invitationEndpoint],
  hooks: {
    afterChange: [sendInvitation],
    afterOperation: [forgetSuccessfulLogin],
    // `noteDecisions` last: it looks at what the others made of the data.
    beforeChange: [endOpenLinks, noteDecisions],
    beforeLogin: [rejectSuspendedLogin],
    beforeDelete: [removeAccountData],
    // `hashWherePayloadWillNot` after the limit: a refused visitor costs no hash.
    beforeOperation: [refuseClosedSignup, enforceSignupRateLimit, limitFailedLogins, hashWherePayloadWillNot, keepSessionEnd, keepLastAdmin],
    // Order matters: validate the payload, then force the trusted role and
    // status, which runs after field access has already stripped any injected
    // value. Whether the address counts as confirmed follows from the role.
    // On a site with accounts by invitation it is not confirmed until the person has used theirs.
    beforeValidate: [enforceSignupSubmission, forceLearnerDefaults, confirmEditorialAddress, keepPasswordUnknown],
  },
  fields: [
    {
      name: 'invitation',
      type: 'ui',
      admin: {
        components: { Field: '/src/components/admin/users/invitation-field#InvitationField' },
        disableListColumn: true,
      },
    },
    {
      name: 'email',
      type: 'email',
      access: {
        update: canUpdateOwnEmail,
      },
    },
    {
      name: 'displayName',
      type: 'text',
      label: 'Display name',
    },
    {
      name: 'role',
      type: 'select',
      access: {
        create: canManageUserSecurityFields,
        update: canManageUserSecurityFields,
      },
      admin: {
        position: 'sidebar',
      },
      defaultValue: 'learner',
      options: userRoles.map((role) => ({
        label: role[0].toUpperCase() + role.slice(1),
        value: role,
      })),
      required: true,
      saveToJWT: true,
    },
    {
      name: 'accountStatus',
      type: 'select',
      access: {
        create: canManageUserSecurityFields,
        update: canManageUserSecurityFields,
      },
      admin: {
        position: 'sidebar',
      },
      defaultValue: 'active',
      label: 'Account status',
      options: accountStatuses.map((status) => ({
        label: status[0].toUpperCase() + status.slice(1),
        value: status,
      })),
      required: true,
      saveToJWT: true,
    },
    {
      name: 'addressConfirmed',
      type: 'checkbox',
      access: {
        create: canManageUserSecurityFields,
        update: canManageUserSecurityFields,
      },
      admin: {
        description: 'Whoever has this account can read its email. Only then can it get a link for a new password.',
        position: 'sidebar',
      },
      defaultValue: false,
      label: 'Email address confirmed',
    },
    {
      // When a link from an email last set the password. `withoutOldCredentials` tells older copies of a user by it.
      name: 'passwordResetAt',
      type: 'date',
      access: { create: nobodyField, update: nobodyField },
      hidden: true,
    },
    {
      // Not in the session token: `hasFeature` asks the user from the database, so a change counts at once.
      name: 'features',
      type: 'select',
      access: {
        create: canManageUserSecurityFields,
        read: canManageUserSecurityFields,
        update: canManageUserSecurityFields,
      },
      admin: {
        description: 'Parts of the site only this account gets. An admin gets none by being one.',
        position: 'sidebar',
      },
      hasMany: true,
      options: [
        { label: 'Exam area', value: 'exam' },
        { label: 'AI', value: 'ai' },
      ] satisfies { label: string; value: AccountFeature }[],
    },
    {
      // Not in the session token either: `hasExam` asks the user from the database.
      name: 'exams',
      type: 'select',
      access: {
        create: canManageUserSecurityFields,
        read: canManageUserSecurityFields,
        update: canManageUserSecurityFields,
      },
      admin: {
        description: 'The exams only this account may use. An admin gets none by being one.',
        position: 'sidebar',
      },
      hasMany: true,
      label: 'Exams',
      options: examKeys.map((key) => ({ label: exams[key].name, value: key })),
    },
    {
      // Where signing in and the installed app lead (#213). One the account may not use (any more) counts as `home`.
      name: 'startPage',
      type: 'select',
      defaultValue: 'home',
      label: 'Start page',
      options: startPages.map((value) => ({ label: value === 'home' ? 'Home' : exams[value].name, value })),
      required: true,
    },
    {
      name: 'uiLocale',
      type: 'select',
      defaultValue: 'en',
      label: 'Interface language',
      options: locales.map((locale) => ({
        label: locale === 'en' ? 'English' : 'Bangla',
        value: locale,
      })),
      required: true,
    },
    {
      name: 'supportMode',
      type: 'select',
      defaultValue: 'en',
      label: 'Learning support',
      options: supportModes.map((mode) => ({
        label:
          mode === 'both'
            ? 'English and Bangla'
            : mode === 'en'
              ? 'English'
              : 'Bangla',
        value: mode,
      })),
      required: true,
    },
    // How the interface looks (#168): the account's choice follows the learner to another browser. Empty until chosen.
    {
      name: 'theme',
      type: 'select',
      label: 'Theme',
      options: themes.map((theme) => ({ label: theme, value: theme })),
    },
    {
      name: 'colorMode',
      type: 'select',
      label: 'Light or dark',
      options: modePreferences.map((mode) => ({ label: mode, value: mode })),
    },
    {
      name: 'textSize',
      type: 'select',
      label: 'German text size',
      options: textSizes.map((size) => ({ label: size, value: size })),
    },
  ],
}
