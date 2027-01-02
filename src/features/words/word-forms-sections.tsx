import { ArrowRight, Shapes, Table2, Waypoints } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useId, type ReactNode } from 'react'

import { Badge, Card, ScrollRegion } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import {
  declensionGenders,
  grammaticalCaseNames,
  type GrammaticalCase,
} from './forms'
import type {
  WordDetailAdjectiveViewModel,
  WordDetailFormsViewModel,
  WordDetailNounViewModel,
  WordDetailPrepositionViewModel,
} from './forms-view-model'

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
      <dd className="mt-1 font-semibold text-foreground">{children}</dd>
    </div>
  )
}

function German({ children }: { children: ReactNode }) {
  return <span lang="de">{children}</span>
}

const tableClass = 'w-full min-w-[28rem] border-collapse text-left text-sm'
const captionClass = 'mb-2 text-left text-sm font-bold uppercase tracking-[0.14em] text-muted'
const headClass = 'border-b border-border px-3 py-2 font-semibold text-muted'
const cellClass = 'border-b border-border px-3 py-2 text-foreground'

function CaseName({ grammaticalCase }: { grammaticalCase: GrammaticalCase }) {
  return (
    <th className={`${cellClass} font-semibold`} lang="de" scope="row">
      {grammaticalCaseNames[grammaticalCase]}
    </th>
  )
}

function GenderRuleNote({ headword, noun }: { headword: string; noun: WordDetailNounViewModel }) {
  const t = useTranslations('WordForms')
  const rule = noun.genderRule
  const tendency = noun.genderTendency
  const linkTo = (anchor: string) =>
    function RuleLink(chunks: ReactNode) {
      return (
        <Link
          className="font-semibold text-brand-700 underline underline-offset-4 dark:text-brand-300"
          href={`/gender-rules#${anchor}`}
          lang="de"
        >
          {chunks}
        </Link>
      )
    }

  if (!rule && tendency) {
    return (
      <p className="text-base leading-7 text-foreground" data-testid="noun-gender-rule">
        {t.rich(tendency.exception ? 'genderTendencyException' : 'genderTendency', {
          article: tendency.article,
          ending: tendency.ending,
          headword,
          nounArticle: noun.article ?? '',
          rule: linkTo(tendency.anchor),
          share: tendency.share,
        })}
      </p>
    )
  }

  if (!rule) {
    return (
      <p className="text-sm leading-6 text-muted" data-testid="noun-gender-rule">
        {t('noGenderRule')}{' '}
        <Link
          className="inline-flex items-center gap-1 font-semibold text-brand-700 underline-offset-4 hover:underline dark:text-brand-300"
          href="/gender-rules"
        >
          {t('allGenderRules')}
          <ArrowRight aria-hidden="true" size={14} />
        </Link>
      </p>
    )
  }

  const ruleLink = linkTo(rule.anchor)

  return (
    <p className="text-base leading-7 text-foreground" data-testid="noun-gender-rule">
      {noun.genderException
        ? t.rich('genderException', {
            article: rule.article,
            ending: rule.ending,
            headword,
            nounArticle: noun.article ?? '',
            rule: ruleLink,
          })
        : t.rich('genderRule', {
            article: rule.article,
            ending: rule.ending,
            reliability: rule.reliability ?? 0,
            rule: ruleLink,
          })}
    </p>
  )
}

function NounForms({ headword, noun }: { headword: string; noun: WordDetailNounViewModel }) {
  const t = useTranslations('WordForms')
  const casesID = useId()

  return (
    <section aria-labelledby="noun-forms-title" data-testid="noun-forms">
      <SectionHeading
        icon={<Table2 aria-hidden="true" size={18} strokeWidth={1.8} />}
        id="noun-forms-title"
        title={t('nounTitle')}
      />
      <Card className="mt-6 space-y-6 p-6">
        <dl className="grid gap-3 sm:grid-cols-3">
          {noun.article ? (
            <Fact label={t('articleLabel')}>
              <German>{noun.article}</German>
            </Fact>
          ) : null}
          {noun.gender ? <Fact label={t('genderLabel')}>{t(`genders.${noun.gender}`)}</Fact> : null}
          {noun.allArticles.length > 1 ? (
            <Fact label={t('allArticlesLabel')}>
              <German>{noun.allArticles.join(' / ')}</German>
            </Fact>
          ) : null}
          {noun.pluralForm ? (
            <Fact label={t('pluralLabel')}>
              <German>{noun.pluralForm}</German>
            </Fact>
          ) : null}
          {noun.genitive ? (
            <Fact label={t('genitiveLabel')}>
              <German>{noun.genitive}</German>
            </Fact>
          ) : null}
          {noun.pluralPattern ? (
            <Fact label={t('pluralPatternLabel')}>
              <German>{noun.pluralPattern}</German>
            </Fact>
          ) : null}
          {noun.pluralIssue ? <Fact label={t('pluralIssueLabel')}>{noun.pluralIssue}</Fact> : null}
        </dl>
        {noun.pluralOnly || noun.singularOnly ? (
          <div className="flex flex-wrap gap-2">
            {noun.pluralOnly ? <Badge>{t('pluralOnly')}</Badge> : null}
            {noun.singularOnly ? <Badge>{t('singularOnly')}</Badge> : null}
          </div>
        ) : null}

        {noun.cases.length > 0 ? (
          <ScrollRegion labelledBy={casesID}>
            <table className={tableClass}>
              <caption className={captionClass} id={casesID}>
                {t('casesCaption')}
              </caption>
              <thead>
                <tr>
                  <th className={headClass} scope="col">
                    {t('caseHeader')}
                  </th>
                  <th className={headClass} scope="col">
                    {t('singularHeader')}
                  </th>
                  <th className={headClass} scope="col">
                    {t('pluralHeader')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {noun.cases.map((row) => (
                  <tr key={row.grammaticalCase}>
                    <CaseName grammaticalCase={row.grammaticalCase} />
                    <td className={cellClass} lang="de">
                      {row.singular ?? '—'}
                    </td>
                    <td className={cellClass} lang="de">
                      {row.plural ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
        ) : null}

        <div className="border-t border-border pt-5">
          <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-muted">
            {t('genderRuleTitle')}
          </h3>
          <div className="mt-2">
            <GenderRuleNote headword={headword} noun={noun} />
          </div>
        </div>
      </Card>
    </section>
  )
}

function AdjectiveForms({ adjective }: { adjective: WordDetailAdjectiveViewModel }) {
  const t = useTranslations('WordForms')
  const captionsID = useId()

  return (
    <section aria-labelledby="adjective-forms-title" data-testid="adjective-forms">
      <SectionHeading
        icon={<Shapes aria-hidden="true" size={18} strokeWidth={1.8} />}
        id="adjective-forms-title"
        title={t('adjectiveTitle')}
      />
      <Card className="mt-6 space-y-6 p-6">
        {adjective.comparative || adjective.superlative ? (
          <dl className="grid gap-3 sm:grid-cols-2">
            {adjective.comparative ? (
              <Fact label={t('comparativeLabel')}>
                <German>{adjective.comparative}</German>
              </Fact>
            ) : null}
            {adjective.superlative ? (
              <Fact label={t('superlativeLabel')}>
                <German>{adjective.superlative}</German>
              </Fact>
            ) : null}
          </dl>
        ) : null}
        {adjective.declensions.map((table) => (
          <ScrollRegion key={table.declension} labelledBy={`${captionsID}-${table.declension}`}>
            <table className={tableClass}>
              <caption className={captionClass} id={`${captionsID}-${table.declension}`}>
                {t(`declensionCaptions.${table.declension}`)}
              </caption>
              <thead>
                <tr>
                  <th className={headClass} scope="col">
                    {t('caseHeader')}
                  </th>
                  {declensionGenders.map((gender) => (
                    <th className={headClass} key={gender} scope="col">
                      {t(`declensionGenders.${gender}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row) => (
                  <tr key={row.grammaticalCase}>
                    <CaseName grammaticalCase={row.grammaticalCase} />
                    {declensionGenders.map((gender) => (
                      <td className={cellClass} key={gender} lang="de">
                        {row.forms[gender] ?? '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
        ))}
      </Card>
    </section>
  )
}

function PrepositionForms({
  headword,
  preposition,
}: {
  headword: string
  preposition: WordDetailPrepositionViewModel
}) {
  const t = useTranslations('WordForms')

  return (
    <section aria-labelledby="preposition-forms-title" data-testid="preposition-forms">
      <SectionHeading
        icon={<Waypoints aria-hidden="true" size={18} strokeWidth={1.8} />}
        id="preposition-forms-title"
        title={t('prepositionTitle')}
      />
      <Card className="mt-6 space-y-4 p-6">
        {preposition.contractionOf ? (
          <p className="font-display text-2xl font-semibold text-foreground" data-testid="contraction" lang="de">
            <span className="sr-only">{t('contractionLabel')}: </span>
            {headword} = {preposition.contractionOf}
          </p>
        ) : null}
        {preposition.governedCases.length > 0 ? (
          <p className="text-lg text-foreground">
            <span>{t('takesThe')}</span>{' '}
            {preposition.governedCases.map((grammaticalCase, index) => (
              <span key={grammaticalCase}>
                {index > 0 ? ` ${t('caseOr')} ` : null}
                <strong lang="de">{grammaticalCaseNames[grammaticalCase]}</strong>
              </span>
            ))}
          </p>
        ) : null}
        {preposition.caseNote ? (
          <p className="text-sm leading-6 text-muted">{preposition.caseNote}</p>
        ) : null}
      </Card>
    </section>
  )
}

/**
 * The word page's forms sections (#20), each shown only when the word has
 * its data: a noun's articles, cases and gender rule, an adjective's
 * comparison and declension, a preposition's case and a contraction's parts.
 */
export function WordFormsSections({
  forms,
  headword,
}: {
  forms: WordDetailFormsViewModel
  /** The headword without its article (Frau), as the notes name the word. */
  headword: string
}) {
  if (!forms.noun && !forms.adjective && !forms.preposition) return null

  return (
    <>
      {forms.noun ? <NounForms headword={headword} noun={forms.noun} /> : null}
      {forms.adjective ? <AdjectiveForms adjective={forms.adjective} /> : null}
      {forms.preposition ? (
        <PrepositionForms headword={headword} preposition={forms.preposition} />
      ) : null}
    </>
  )
}
