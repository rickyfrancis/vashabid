'use client'

import Image from 'next/image'
import { useTranslations } from 'next-intl'

import { cn } from '@/lib/cn'
import type { HookImage, ImageCredit } from './types'

function CreditLink({ children, href }: { children: React.ReactNode; href: null | string }) {
  const t = useTranslations('MemoryHooks')
  if (!href) return children
  return (
    <a className="underline underline-offset-2 hover:text-foreground" href={href} rel="noopener noreferrer" target="_blank">
      {children}
      <span className="sr-only"> ({t('opensInNewTab')})</span>
    </a>
  )
}

/** Who made the image and its license, each with its link where there is one. */
function Credit({ credit }: { credit: ImageCredit }) {
  const t = useTranslations('MemoryHooks')
  const license = () => <CreditLink href={credit.licenseUrl}>{credit.licenseName}</CreditLink>
  const author = credit.attribution ?? (credit.sourceUrl ? t('creditSource') : null)

  return (
    <p className="mt-2 text-xs text-muted">
      {author
        ? t.rich('credit', {
            author: () => <CreditLink href={credit.sourceUrl}>{author}</CreditLink>,
            license,
          })
        : t.rich('creditNoAuthor', { license })}
    </p>
  )
}

/** An image with its credit, wherever an image shows (#86). `altLang`: the language of its description, if it is not the interface's. */
export function CreditedImage({ altLang, image, small = false }: { altLang?: string; image: HookImage; small?: boolean }) {
  return (
    <div>
      <Image
        alt={image.alt}
        className={cn('h-auto w-auto max-w-full rounded-xl', small ? 'max-h-32' : 'max-h-64')}
        height={image.height}
        lang={altLang}
        sizes="(min-width: 640px) 24rem, 100vw"
        src={image.src}
        width={image.width}
      />
      {image.credit ? <Credit credit={image.credit} /> : null}
    </div>
  )
}
