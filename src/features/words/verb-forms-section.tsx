import { Route, Table2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { Badge, Card } from '@/components/ui'
import { grammaticalCaseNames } from './forms'
import { verbPersonNames, verbTenseNames, type VerbAuxiliary } from './verb-forms'
import type { WordDetailVerbViewModel } from './verb-view-model'

function SectionHeading({ icon, id, title }: { icon: ReactNode; id: string; title: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-10 place-items-center rounded-xl bg-brand-100 text-brand-800 dark:bg-brand-950 dark:text-brand-200">
        {icon}
      </span>
      <h2
        className="font-display text-3xl font-semibold tracking-tight text-foreground"
        id={id}
      >
        {title}
      </h2>
    </div>
  )
}

function Fact({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface px-4 py-3">
      <dt className="text-xs font-bold uppercase tracking-[0.14em] text-muted">{label}</dt>
      <dd className="mt-1 font-semibold text-foreground" lang="de">
        {children}
      </dd>
    </div>
  )
}

const subheadingClass = 'text-xs font-bold uppercase tracking-[0.14em] text-muted'
const cellClass = 'border-b border-border px-3 py-1.5 text-foreground'

/** The perfect's third person: ist gegangen, hat gegangen. */
const auxiliaryThirdPerson: Record<VerbAuxiliary, string> = { haben: 'hat', sein: 'ist' }

function Auxiliary({ verb }: { verb: WordDetailVerbViewModel }) {
  const t = useTranslations('VerbForms')
  const { partizip2 } = verb.principalParts
  if (verb.auxiliaries.length === 0) return null

  return (
    <div className="space-y-1" data-testid="verb-auxiliary">
      <p className="text-base text-foreground">
        {t('perfectWith')}{' '}
        {verb.auxiliaries.map((auxiliary, index) => (
          <span key={auxiliary}>
            {index > 0 ? ` ${t('or')} ` : null}
            <strong lang="de">{auxiliary}</strong>
          </span>
        ))}
        {partizip2 ? (
          <>
            {': '}
            <span lang="de">
              {verb.auxiliaries
                .map((auxiliary) => `${auxiliaryThirdPerson[auxiliary]} ${partizip2}`)
                .join(' / ')}
            </span>
          </>
        ) : null}
      </p>
      {verb.auxiliaryNote ? (
        <p className="text-sm leading-6 text-muted">{verb.auxiliaryNote}</p>
      ) : null}
    </div>
  )
}

function VerbType({ verb }: { verb: WordDetailVerbViewModel }) {
  const t = useTranslations('VerbForms')
  const badges = [
    verb.verbType ? t(`verbTypes.${verb.verbType}`) : null,
    verb.ablaut ? t('ablaut', { ablaut: verb.ablaut }) : null,
    verb.strongClass !== null ? t('strongClass', { strongClass: verb.strongClass }) : null,
    verb.separablePrefix ? t('separablePrefix', { prefix: verb.separablePrefix }) : null,
  ].filter((badge) => badge !== null)
  if (badges.length === 0 && !verb.presentChange) return null

  return (
    <div className="space-y-2" data-testid="verb-type">
      {badges.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {badges.map((badge) => (
            <Badge key={badge}>{badge}</Badge>
          ))}
        </div>
      ) : null}
      {verb.presentChange ? (
        <p className="text-sm text-muted">
          {t('presentChange')}: <span lang="de">{verb.presentChange}</span>
        </p>
      ) : null}
    </div>
  )
}

function Conjugation({ verb }: { verb: WordDetailVerbViewModel }) {
  const t = useTranslations('VerbForms')
  if (verb.conjugation.length === 0) return null

  return (
    <section aria-labelledby="verb-conjugation-title" data-testid="verb-conjugation">
      <SectionHeading
        icon={<Table2 aria-hidden="true" size={18} strokeWidth={1.8} />}
        id="verb-conjugation-title"
        title={t('conjugationTitle')}
      />
      <Card className="mt-6 p-6">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {verb.conjugation.map((table) => (
            <table className="w-full border-collapse text-left text-sm" key={table.tense} lang="de">
              <caption className="mb-2 text-left text-sm font-bold uppercase tracking-[0.14em] text-muted">
                {verbTenseNames[table.tense]}
              </caption>
              <tbody>
                {table.rows.map((row) => (
                  <tr key={row.person}>
                    <th className={`${cellClass} w-24 font-semibold text-muted`} scope="row">
                      {verbPersonNames[row.person]}
                    </th>
                    <td className={cellClass}>{row.form}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </div>
      </Card>
    </section>
  )
}

function Valency({ verb }: { verb: WordDetailVerbViewModel }) {
  const t = useTranslations('VerbForms')
  const hasValency =
    verb.objectCases.length > 0 ||
    verb.transitivity !== null ||
    verb.meaningPatterns.length > 0 ||
    verb.prepositions.length > 0
  if (!hasValency) return null

  return (
    <div className="space-y-4 border-t border-border pt-5" data-testid="verb-valency">
      <h3 className={subheadingClass}>{t('valencyTitle')}</h3>
      {verb.objectCases.length > 0 ? (
        <p className="text-base text-foreground">
          <span>{t('takesObject')}</span>{' '}
          {verb.objectCases.map((grammaticalCase, index) => (
            <span key={grammaticalCase}>
              {index > 0 ? ', ' : null}
              <strong lang="de">{grammaticalCaseNames[grammaticalCase]}</strong>
            </span>
          ))}
        </p>
      ) : null}
      {verb.transitivity ? (
        <p className="text-base text-foreground">
          <Badge>{t(`transitivities.${verb.transitivity}`)}</Badge>
        </p>
      ) : null}
      {verb.prepositions.length > 0 ? (
        <div>
          <h4 className="text-sm font-semibold text-muted">{t('prepositionsTitle')}</h4>
          <ul className="mt-2 flex flex-wrap gap-2" data-testid="verb-prepositions" lang="de">
            {verb.prepositions.map((row) => (
              <li
                className="rounded-full border border-border bg-surface px-3 py-1 text-sm font-semibold text-foreground"
                key={`${row.preposition}-${row.grammaticalCase ?? ''}`}
              >
                {row.grammaticalCase
                  ? `${row.preposition} + ${grammaticalCaseNames[row.grammaticalCase]}`
                  : row.preposition}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {verb.meaningPatterns.length > 0 ? (
        <div>
          <h4 className="text-sm font-semibold text-muted">{t('meaningPatternsTitle')}</h4>
          <ul className="mt-2 space-y-2">
            {verb.meaningPatterns.map((row) => (
              <li className="text-sm leading-6" key={row.pattern}>
                <span className="font-semibold text-foreground">{row.pattern}</span>
                {row.englishMeaning ? (
                  <>
                    {' — '}
                    <span className="text-muted">{row.englishMeaning}</span>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

function Reflexive({ verb }: { verb: WordDetailVerbViewModel }) {
  const t = useTranslations('VerbForms')
  const reflexive = verb.reflexive
  if (!reflexive) return null

  return (
    <div className="space-y-2 border-t border-border pt-5" data-testid="verb-reflexive">
      <h3 className={subheadingClass}>{t('reflexiveTitle')}</h3>
      <p className="font-display text-2xl font-semibold text-foreground" lang="de">
        {reflexive.infinitive}
      </p>
      {reflexive.use ? (
        <p className="text-base text-foreground">
          {reflexive.share !== null
            ? t('reflexiveUseWithShare', { share: reflexive.share, use: reflexive.use })
            : t(`reflexiveUses.${reflexive.use}`)}
        </p>
      ) : null}
    </div>
  )
}

/**
 * The word page's verb section (#21), only for verbs: principal parts, the
 * auxiliary with its note, the verb type, valency and prepositions, reflexive
 * use, and the full conjugation per tense and mood.
 */
export function VerbFormsSection({ verb }: { verb: WordDetailVerbViewModel }) {
  const t = useTranslations('VerbForms')
  const { principalParts } = verb

  return (
    <>
      <section aria-labelledby="verb-forms-title" data-testid="verb-forms">
        <SectionHeading
          icon={<Route aria-hidden="true" size={18} strokeWidth={1.8} />}
          id="verb-forms-title"
          title={t('title')}
        />
        <Card className="mt-6 space-y-6 p-6">
          <div className="space-y-3">
            <h3 className={subheadingClass}>{t('principalPartsTitle')}</h3>
            <dl className="grid gap-3 sm:grid-cols-4" data-testid="verb-principal-parts">
              <Fact label={t('infinitiveLabel')}>{principalParts.infinitive}</Fact>
              {principalParts.present3sg ? (
                <Fact label={t('present3sgLabel')}>{principalParts.present3sg}</Fact>
              ) : null}
              {principalParts.praeteritum ? (
                <Fact label={t('praeteritumLabel')}>{principalParts.praeteritum}</Fact>
              ) : null}
              {principalParts.partizip2 ? (
                <Fact label={t('partizip2Label')}>{principalParts.partizip2}</Fact>
              ) : null}
            </dl>
          </div>
          <Auxiliary verb={verb} />
          <VerbType verb={verb} />
          <Reflexive verb={verb} />
          <Valency verb={verb} />
        </Card>
      </section>
      <Conjugation verb={verb} />
    </>
  )
}
