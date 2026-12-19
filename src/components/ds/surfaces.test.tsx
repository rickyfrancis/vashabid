import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@/test/render'
import {
  Avatar,
  Badge,
  Card,
  EmptyState,
  Kbd,
  ListGroup,
  ListRow,
  Logo,
  Meter,
  Notice,
  ProgressBar,
  ProgressRing,
  SegmentedProgress,
  Skeleton,
  Spinner,
  VisuallyHidden,
} from '.'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

describe('ListGroup and ListRow', () => {
  it('make a list whose linked rows are links with a value and a chevron', () => {
    render(
      <ListGroup>
        <ListRow href="/en/settings" title="Appearance" value="Coded" />
        <ListRow title="Plain row" />
      </ListGroup>,
    )
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    const link = screen.getByRole('link', { name: /Appearance/ })
    expect(link).toHaveAttribute('href', '/en/settings')
    expect(link).toHaveTextContent('Coded')
    expect(link.querySelector('[data-chevron]')).not.toBeNull()
    expect(screen.queryByRole('link', { name: 'Plain row' })).toBeNull()
  })

  it('a row with an action is a button', () => {
    render(<ListGroup><ListRow onSelect={() => {}} title="Sign out" /></ListGroup>)
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
  })
})

describe('Notice', () => {
  it('says what it is: status for information, alert for danger', () => {
    render(
      <>
        <Notice tone="info" title="Heads up">Plain news</Notice>
        <Notice tone="danger" title="Not saved">Try again</Notice>
      </>,
    )
    expect(screen.getByRole('status')).toHaveTextContent('Plain news')
    expect(screen.getByRole('alert')).toHaveTextContent('Try again')
  })
})

describe('progress', () => {
  it('ProgressBar reports its value', () => {
    render(<ProgressBar label="Reading" value={40} />)
    expect(screen.getByRole('progressbar', { name: 'Reading' })).toHaveAttribute('aria-valuenow', '40')
  })

  it('ProgressBar clamps the value', () => {
    render(<ProgressBar label="Over" value={250} />)
    expect(screen.getByRole('progressbar', { name: 'Over' })).toHaveAttribute('aria-valuenow', '100')
  })

  it('SegmentedProgress says how many steps are done', () => {
    render(<SegmentedProgress label="Questions" total={5} done={2} />)
    const bar = screen.getByRole('progressbar', { name: 'Questions' })
    expect(bar).toHaveAttribute('aria-valuenow', '2')
    expect(bar).toHaveAttribute('aria-valuemax', '5')
  })

  it('ProgressRing reports its value and shows what it is given inside', () => {
    render(<ProgressRing label="Today" value={50}>30</ProgressRing>)
    expect(screen.getByRole('progressbar', { name: 'Today' })).toHaveAttribute('aria-valuenow', '50')
    expect(screen.getByText('30')).toBeInTheDocument()
  })

  it('Meter is a meter with marks that are named', () => {
    render(<Meter label="Lesen" value={62} marks={[{ at: 60, label: 'Pass line' }]} />)
    const meter = screen.getByRole('meter', { name: 'Lesen' })
    expect(meter).toHaveAttribute('aria-valuenow', '62')
    expect(screen.getByText('Pass line')).toBeInTheDocument()
  })

  it('Meter without data says so instead of showing zero', () => {
    render(<Meter label="Sprechen" value={null} noDataLabel="Not enough data yet" />)
    expect(screen.queryByRole('meter')).toBeNull()
    expect(screen.getByText('Not enough data yet')).toBeInTheDocument()
  })
})

describe('small pieces', () => {
  it('Badge, Kbd and EmptyState show their content', () => {
    render(
      <>
        <Badge tone="success">Done</Badge>
        <Kbd>Esc</Kbd>
        <EmptyState title="Nothing yet" action={<button type="button">Start</button>}>Come back soon</EmptyState>
      </>,
    )
    expect(screen.getByText('Done')).toBeInTheDocument()
    expect(screen.getByText('Esc').tagName).toBe('KBD')
    expect(screen.getByRole('heading', { name: 'Nothing yet' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
  })

  it('Avatar shows the initials of a name and is not read out twice', () => {
    render(<Avatar name="Mina Beispiel" />)
    expect(screen.getByText('MB')).toHaveAttribute('aria-hidden', 'true')
  })

  it('Spinner and Skeleton are hidden from screen readers unless labelled', () => {
    const { container } = render(<><Spinner label="Loading" /><Skeleton /></>)
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
    expect(container.querySelector('.ds-skeleton')).toHaveAttribute('aria-hidden', 'true')
  })

  it('VisuallyHidden keeps text for screen readers', () => {
    render(<VisuallyHidden>Only heard</VisuallyHidden>)
    expect(screen.getByText('Only heard')).toHaveClass('ds-sr-only')
  })

  it('Card holds content', () => {
    render(<Card>Inside</Card>)
    expect(screen.getByText('Inside')).toHaveClass('ds-card')
  })

  it('Logo is one image with the name, plus the wordmark', () => {
    render(<Logo />)
    expect(screen.getByRole('img', { name: 'Vashabid' })).toBeInTheDocument()
  })
})
