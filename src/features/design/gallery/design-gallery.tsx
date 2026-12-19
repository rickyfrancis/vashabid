'use client'

import { Archive, BookOpen, Headphones, Mic, PenLine, Settings, X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useId, useState, type ReactNode } from 'react'
import {
  Avatar,
  Badge,
  Button,
  Card,
  Checkbox,
  Dialog,
  EmptyState,
  Field,
  IconButton,
  Kbd,
  ListGroup,
  ListRow,
  Logo,
  Meter,
  Notice,
  ProgressBar,
  ProgressRing,
  Radio,
  SegmentedControl,
  SegmentedProgress,
  Sheet,
  Skeleton,
  Spinner,
  Switch,
  Tabs,
  ToastProvider,
  useToast,
  type ButtonVariant,
} from '@/components/ds'
import type { DesignPreferences } from '../preferences'
import { ThemePicker } from '../theme-picker'

function Section({ children, title }: { children: ReactNode; title: string }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="ds-gallery-section">
      <h2 className="ds-t-title1" id={id}>{title}</h2>
      {children}
    </section>
  )
}

function Cell({ caption, children, wide }: { caption: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? 'ds-gallery-cell ds-gallery-wide' : 'ds-gallery-cell'}>
      {children}
      <span className="ds-gallery-caption">{caption}</span>
    </div>
  )
}

function Gallery({ initial, viewButton }: { initial: DesignPreferences; viewButton: ReactNode }) {
  const t = useTranslations('Design')
  const g = (key: string) => t(`gallery.sample.${key}` as never)
  const st = (key: string) => t(`gallery.states.${key}` as never)
  const sec = (key: string) => t(`gallery.sections.${key}` as never)
  const toast = useToast()
  const [tab, setTab] = useState('one')
  const [dialog, setDialog] = useState<'alert' | 'card' | null>(null)
  const [sheet, setSheet] = useState(false)
  const variants: ButtonVariant[] = ['primary', 'secondary', 'quiet', 'danger']

  return (
    <main className="ds-root ds-gallery" id="main">
      <header className="ds-gallery-section">
        <div className="ds-gallery-bar">
          <Logo />
          {viewButton}
        </div>
        <h1 className="ds-t-display">{t('gallery.title')}</h1>
        <p className="ds-t-meta">{t('gallery.intro')}</p>
        <Card><ThemePicker initial={initial} /></Card>
      </header>

      <Section title={sec('buttons')}>
        <div className="ds-gallery-grid">
          {variants.map((variant) => (
            <Cell caption={`${g(variant)} · ${st('default')} / ${st('hover')} / ${st('pressed')}`} key={variant} wide>
              <div className="ds-gallery-bar" style={{ justifyContent: 'flex-start' }}>
                <Button variant={variant}>{g(variant)}</Button>
                <Button data-force="hover" variant={variant}>{g(variant)}</Button>
                <Button data-force="pressed" variant={variant}>{g(variant)}</Button>
                <Button data-force="focus" variant={variant}>{g(variant)}</Button>
                <Button disabled variant={variant}>{g(variant)}</Button>
                <Button loading loadingLabel={g('saving')} variant={variant}>{g(variant)}</Button>
              </div>
            </Cell>
          ))}
          <Cell caption={`${g('small')} / ${g('large')}`}>
            <div className="ds-gallery-bar" style={{ justifyContent: 'flex-start' }}>
              <Button size="sm">{g('small')}</Button>
              <Button size="lg">{g('large')}</Button>
            </div>
          </Cell>
        </div>
      </Section>

      <Section title={sec('iconButtons')}>
        <div className="ds-gallery-bar" style={{ justifyContent: 'flex-start' }}>
          <Cell caption={st('default')}><IconButton label={t('close')}><X aria-hidden="true" className="ds-icon" /></IconButton></Cell>
          <Cell caption={st('hover')}><IconButton data-force="hover" label={t('close')}><X aria-hidden="true" className="ds-icon" /></IconButton></Cell>
          <Cell caption={st('focus')}><IconButton data-force="focus" label={t('close')}><X aria-hidden="true" className="ds-icon" /></IconButton></Cell>
          <Cell caption={st('disabled')}><IconButton disabled label={t('close')}><X aria-hidden="true" className="ds-icon" /></IconButton></Cell>
        </div>
      </Section>

      <Section title={sec('fields')}>
        <div className="ds-gallery-grid">
          <Cell caption={st('default')}><Field hint={g('emailHint')} kind="email" label={g('emailLabel')} name="g-email" /></Cell>
          <Cell caption={st('focus')}><Field data-force="focus" kind="text" label={g('emailLabel')} name="g-focus" /></Cell>
          <Cell caption={st('error')}><Field error={g('emailError')} kind="email" label={g('emailLabel')} name="g-error" /></Cell>
          <Cell caption={st('disabled')}><Field disabled kind="text" label={g('emailLabel')} name="g-disabled" /></Cell>
          <Cell caption="password"><Field hideLabel={t('hidePassword')} kind="password" label={g('passwordLabel')} name="g-pw" showLabel={t('showPassword')} /></Cell>
          <Cell caption="select">
            <Field kind="select" label={g('levelLabel')} name="g-level"><option>A1</option><option>A2</option><option>B1</option></Field>
          </Cell>
          <Cell caption="textarea"><Field kind="textarea" label={g('noteLabel')} name="g-note" /></Cell>
        </div>
      </Section>

      <Section title={sec('choices')}>
        <div className="ds-gallery-grid">
          <Cell caption={`${st('default')} / ${st('selected')}`}>
            <Checkbox hint={g('checkboxHint')} label={g('checkboxLabel')} name="g-c1" />
            <Checkbox defaultChecked label={g('checkboxLabel')} name="g-c2" />
          </Cell>
          <Cell caption={st('disabled')}><Checkbox disabled label={g('checkboxLabel')} name="g-c3" /></Cell>
          <Cell caption={`${st('default')} / ${st('selected')}`}>
            <Radio label={g('radioDaily')} name="g-r" value="daily" />
            <Radio defaultChecked label={g('radioWeekly')} name="g-r" value="weekly" />
          </Cell>
          <Cell caption={`${st('default')} / ${st('selected')}`}>
            <Switch label={g('switchLabel')} />
            <Switch defaultChecked label={g('switchLabel')} />
          </Cell>
          <Cell caption={st('disabled')}><Switch disabled label={g('switchLabel')} /></Cell>
        </div>
      </Section>

      <Section title={sec('segmented')}>
        <SegmentedControl
          defaultValue="light"
          label={t('modeLabel')}
          name="g-seg"
          options={[
            { value: 'system', label: t('modes.system') },
            { value: 'light', label: t('modes.light') },
            { value: 'dark', label: t('modes.dark') },
          ]}
        />
      </Section>

      <Section title={sec('tabs')}>
        <Tabs
          label={sec('tabs')}
          onValueChange={setTab}
          tabs={[
            { value: 'one', label: g('tabOne'), panel: <p>{g('panelOne')}</p> },
            { value: 'two', label: g('tabTwo'), panel: <p>{g('panelTwo')}</p> },
            { value: 'three', label: g('tabThree'), panel: <p>{g('panelThree')}</p> },
          ]}
          value={tab}
        />
      </Section>

      <Section title={sec('lists')}>
        <ListGroup>
          <ListRow href="/en/admin-design" leading={<Settings className="ds-icon" />} title={g('rowLink')} value={g('rowLinkValue')} />
          <ListRow force="hover" href="/en/admin-design" leading={<BookOpen className="ds-icon" />} title={`${g('rowLink')} · ${st('hover')}`} />
          <ListRow force="pressed" href="/en/admin-design" leading={<Headphones className="ds-icon" />} title={`${g('rowLink')} · ${st('pressed')}`} />
          <ListRow href="/en/admin-design" leading={<PenLine className="ds-icon" />} selected title={`${g('rowLink')} · ${st('selected')}`} />
          <ListRow description={g('rowHint')} leading={<Mic className="ds-icon" />} onSelect={() => {}} title={g('rowButton')} />
          <ListRow leading={<Archive className="ds-icon" />} title={g('rowPlain')} />
        </ListGroup>
      </Section>

      <Section title={sec('cards')}>
        <Card>{g('cardText')}</Card>
      </Section>

      <Section title={sec('notices')}>
        <div className="ds-gallery-grid">
          {(['info', 'success', 'warning', 'danger'] as const).map((tone) => (
            <Notice key={tone} title={g(`notice${tone[0].toUpperCase()}${tone.slice(1)}`)} tone={tone}>{g('noticeBody')}</Notice>
          ))}
        </div>
      </Section>

      <Section title={sec('toasts')}>
        <div><Button onClick={() => toast(g('toastMessage'))} variant="secondary">{g('toastShow')}</Button></div>
      </Section>

      <Section title={sec('dialogs')}>
        <div className="ds-gallery-bar" style={{ justifyContent: 'flex-start' }}>
          <Button onClick={() => setDialog('card')} variant="secondary">{g('dialogCard')}</Button>
          <Button onClick={() => setDialog('alert')} variant="secondary">{g('dialogAlert')}</Button>
        </div>
        {(['card', 'alert'] as const).map((style) => (
          <Dialog
            actions={
              <>
                <Button onClick={() => setDialog(null)} variant="secondary">{g('dialogCancel')}</Button>
                <Button onClick={() => setDialog(null)} variant={style === 'alert' ? 'quiet' : 'danger'}>{g('dialogConfirm')}</Button>
              </>
            }
            key={style}
            onClose={() => setDialog(null)}
            open={dialog === style}
            style={style}
            title={g('dialogTitle')}
          >
            {g('dialogBody')}
          </Dialog>
        ))}
      </Section>

      <Section title={sec('sheet')}>
        <div><Button onClick={() => setSheet(true)} variant="secondary">{g('sheetOpen')}</Button></div>
        <Sheet closeLabel={t('close')} doneLabel={t('done')} onClose={() => setSheet(false)} open={sheet} title={g('sheetTitle')}>
          <p>{g('sheetBody')}</p>
        </Sheet>
      </Section>

      <Section title={sec('progress')}>
        <div className="ds-gallery-grid">
          <Cell caption="bar"><div style={{ width: '100%' }}><ProgressBar label={g('progressLabel')} value={55} /></div></Cell>
          <Cell caption="steps"><div style={{ width: '100%' }}><SegmentedProgress done={3} label={g('stepsLabel')} total={8} /></div></Cell>
          <Cell caption="ring"><ProgressRing label={g('ringLabel')} size={72} value={65}><span className="ds-num">39</span></ProgressRing></Cell>
          {(['lesen', 'hoeren', 'schreiben', 'sprechen', 'lid'] as const).map((area, index) => (
            <Cell caption={area} key={area}>
              <div className={`ds-a-${area}`} style={{ width: '100%' }}><ProgressBar label={`${g('progressLabel')} ${area}`} value={30 + index * 15} /></div>
            </Cell>
          ))}
        </div>
      </Section>

      <Section title={sec('meters')}>
        <div className="ds-gallery-grid">
          <Cell caption="marks">
            <div style={{ width: '100%' }}>
              <Meter label={g('meterLabel')} marks={[{ at: 60, label: g('markPass') }, { at: 80, label: g('markAim') }]} value={68} />
            </div>
          </Cell>
          <Cell caption="no data"><div style={{ width: '100%' }}><Meter label={g('meterLabel')} noDataLabel={g('meterNoData')} value={null} /></div></Cell>
        </div>
      </Section>

      <Section title={sec('placeholders')}>
        <div className="ds-gallery-grid">
          <Cell caption="skeleton"><Skeleton style={{ width: '100%', height: 20 }} /></Cell>
          <Cell caption="spinner"><Spinner label={g('spinnerLabel')} /></Cell>
        </div>
      </Section>

      <Section title={sec('small')}>
        <div className="ds-gallery-bar" style={{ justifyContent: 'flex-start' }}>
          <Badge>{g('badge')}</Badge>
          <Badge tone="info">{g('badge')}</Badge>
          <Badge tone="success">{g('badge')}</Badge>
          <Badge tone="warning">{g('badge')}</Badge>
          <Badge tone="danger">{g('badge')}</Badge>
          <Avatar name={g('avatarName')} />
          <span>{g('kbdHint')} <Kbd>Esc</Kbd></span>
        </div>
        <EmptyState action={<Button variant="secondary">{g('emptyAction')}</Button>} icon={<Archive className="ds-icon" />} title={g('emptyTitle')}>
          {g('emptyBody')}
        </EmptyState>
      </Section>

      <Section title={sec('logo')}>
        <div className="ds-gallery-bar" style={{ justifyContent: 'flex-start', gap: 32 }}>
          <Logo />
          <Logo markOnly size={48} />
        </div>
      </Section>
    </main>
  )
}

export function DesignGallery(props: { initial: DesignPreferences; viewButton: ReactNode }) {
  const t = useTranslations('Design')
  return (
    <ToastProvider dismissLabel={t('dismiss')}>
      <Gallery {...props} />
    </ToastProvider>
  )
}
