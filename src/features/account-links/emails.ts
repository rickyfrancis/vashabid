import { createTranslator } from 'next-intl'

import type { Locale } from '@/features/i18n/types'
import bn from '../../../messages/bn.json'
import en from '../../../messages/en.json'

export type AccountEmailKind = 'confirm-address' | 'invitation' | 'password-changed' | 'reset-password'

const keys = {
  'confirm-address': 'confirm',
  invitation: 'invite',
  'password-changed': 'changed',
  'reset-password': 'reset',
} as const satisfies Record<AccountEmailKind, string>

/**
 * One of the emails about an account, in its language, around one link.
 *
 * It says nothing the account holder wrote, such as their display name: anyone can sign up with somebody else's
 * address, and the email must not carry a stranger's words there.
 */
export function accountEmail(kind: AccountEmailKind, locale: Locale, url: string): { html: string; subject: string; text: string } {
  const t = createTranslator({ locale, messages: { bn, en }[locale], namespace: 'AccountEmails' })
  const key = keys[kind]
  const says = {
    action: t(`${key}Action`),
    hint: t('linkHint'),
    intro: t(`${key}Intro`),
    outro: t(`${key}Outro`),
    signature: t('signature'),
    subject: t(`${key}Subject`),
  }

  return {
    html: html(locale, says, url),
    subject: says.subject,
    text: [says.intro, url, says.outro, says.signature, ''].join('\n\n').trimEnd() + '\n',
  }
}

const paragraph = 'margin:0 0 20px;font-size:16px;line-height:1.6'

function html(locale: Locale, says: Record<'action' | 'hint' | 'intro' | 'outro' | 'signature' | 'subject', string>, url: string) {
  const [action, hint, intro, outro, signature, subject] = [says.action, says.hint, says.intro, says.outro, says.signature, says.subject].map(escape)
  const link = escape(url)

  return `<!doctype html>
<html lang="${locale}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${subject}</title></head>
<body style="margin:0;padding:24px 16px;background:#f1f5f9;color:#0f172a;font-family:system-ui,-apple-system,'Segoe UI','Noto Sans Bengali',sans-serif">
<div style="max-width:520px;margin:0 auto;padding:28px;background:#ffffff;border-radius:12px">
<p style="${paragraph}">${intro}</p>
<p style="${paragraph}"><a href="${link}" style="display:inline-block;padding:12px 20px;background:#1e40af;color:#ffffff;border-radius:10px;font-weight:600;text-decoration:none">${action}</a></p>
<p style="${paragraph}">${outro}</p>
<p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#475569">${hint}<br><span style="word-break:break-all">${link}</span></p>
<p style="margin:0;font-size:14px;color:#475569">${signature}</p>
</div>
</body>
</html>
`
}

const entities: Record<string, string> = { '"': '&quot;', '&': '&amp;', "'": '&#39;', '<': '&lt;', '>': '&gt;' }
const escape = (text: string) => text.replace(/["&'<>]/g, (character) => entities[character])
