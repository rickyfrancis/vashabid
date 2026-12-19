import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@/test/render'
import { Button, Checkbox, Field, IconButton, Radio, SegmentedControl, Switch, Tabs } from '.'

describe('Button', () => {
  it('does nothing while disabled', () => {
    const onClick = vi.fn()
    render(<Button disabled onClick={onClick}>Save</Button>)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onClick).not.toHaveBeenCalled()
  })

  it('while loading keeps its label, says it is busy and ignores clicks', () => {
    const onClick = vi.fn()
    render(<Button loading loadingLabel="Saving" onClick={onClick}>Save</Button>)
    const button = screen.getByRole('button', { name: /Save/ })
    expect(button).toHaveAttribute('aria-busy', 'true')
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByText('Saving')).toBeInTheDocument()
    fireEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('is a button of type button unless told otherwise, in the variant asked', () => {
    render(<Button variant="danger" size="lg">Delete</Button>)
    const button = screen.getByRole('button', { name: 'Delete' })
    expect(button).toHaveAttribute('type', 'button')
    expect(button).toHaveClass('ds-btn', 'ds-btn-danger', 'ds-btn-lg')
  })
})

describe('IconButton', () => {
  it('is named by its label', () => {
    render(<IconButton label="Close"><svg /></IconButton>)
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument()
  })
})

describe('Field', () => {
  it('ties label, hint and error to the control', () => {
    render(<Field label="Email" hint="We never share it" error="Enter an address" kind="email" name="email" />)
    const input = screen.getByLabelText('Email')
    expect(input).toHaveAttribute('type', 'email')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    const described = input.getAttribute('aria-describedby') ?? ''
    expect(document.getElementById(described.split(' ')[0])).toHaveTextContent('We never share it')
    expect(document.getElementById(described.split(' ')[1])).toHaveTextContent('Enter an address')
  })

  it('is valid without an error', () => {
    render(<Field label="Name" kind="text" name="name" />)
    expect(screen.getByLabelText('Name')).not.toHaveAttribute('aria-invalid')
  })

  it('shows and hides a password with a button of one name, pressed or not', () => {
    render(<Field label="Password" kind="password" name="pw" showLabel="Show password" />)
    const input = screen.getByLabelText('Password')
    const button = screen.getByRole('button', { name: 'Show password' })
    expect(input).toHaveAttribute('type', 'password')
    expect(button).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(button)
    expect(input).toHaveAttribute('type', 'text')
    expect(screen.getByRole('button', { name: 'Show password' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('renders a select and a textarea with the same label rules', () => {
    render(
      <>
        <Field label="Level" kind="select" name="level"><option value="a">A</option></Field>
        <Field label="Note" kind="textarea" name="note" />
      </>,
    )
    expect(screen.getByLabelText('Level').tagName).toBe('SELECT')
    expect(screen.getByLabelText('Note').tagName).toBe('TEXTAREA')
  })
})

describe('Checkbox and Radio', () => {
  it('are native inputs named by their label', () => {
    render(
      <>
        <Checkbox label="Remind me" name="remind" />
        <Radio label="Daily" name="rhythm" value="daily" />
      </>,
    )
    expect(screen.getByRole('checkbox', { name: 'Remind me' })).not.toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: 'Daily' }))
    expect(screen.getByRole('radio', { name: 'Daily' })).toBeChecked()
  })
})

describe('Switch', () => {
  it('toggles and reports the new state', () => {
    const onChange = vi.fn()
    render(<Switch label="Weekly email" onCheckedChange={onChange} />)
    const sw = screen.getByRole('switch', { name: 'Weekly email' })
    expect(sw).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(sw)
    expect(sw).toHaveAttribute('aria-checked', 'true')
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('does not toggle while disabled', () => {
    render(<Switch label="Weekly email" disabled />)
    fireEvent.click(screen.getByRole('switch'))
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'false')
  })
})

describe('SegmentedControl', () => {
  it('passes its description and its error state to the group', () => {
    render(<SegmentedControl aria-describedby="help" aria-invalid label="Mode" name="m" options={[{ value: 'a', label: 'A' }]} />)
    const group = screen.getByRole('radiogroup', { name: 'Mode' })
    expect(group).toHaveAttribute('aria-describedby', 'help')
    expect(group).toHaveAttribute('aria-invalid', 'true')
  })

  function Example({ onChange }: { onChange?: (v: string) => void }) {
    return (
      <SegmentedControl
        label="Mode"
        name="mode"
        defaultValue="system"
        onValueChange={onChange}
        options={[
          { value: 'system', label: 'System' },
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
        ]}
      />
    )
  }

  it('is a radio group with one selected option', () => {
    render(<Example />)
    expect(screen.getByRole('radiogroup', { name: 'Mode' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'System' })).toBeChecked()
  })

  it('selects another option and says which', () => {
    const onChange = vi.fn()
    render(<Example onChange={onChange} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }))
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked()
    expect(onChange).toHaveBeenCalledWith('dark')
  })
})

describe('Tabs, with a disabled tab', () => {
  function Example() {
    const [value, setValue] = useState('a')
    return (
      <Tabs
        label="Sections"
        value={value}
        onValueChange={setValue}
        tabs={[
          { value: 'a', label: 'One', panel: <p>first</p> },
          { value: 'b', label: 'Two', panel: <p>second</p>, disabled: true },
          { value: 'c', label: 'Three', panel: <p>third</p> },
        ]}
      />
    )
  }

  it('skips it with the arrows and does not select it by a click', () => {
    render(<Example />)
    expect(screen.getByRole('tab', { name: 'Two' })).toBeDisabled()
    fireEvent.keyDown(screen.getByRole('tab', { name: 'One' }), { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'Three' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Three' }), { key: 'ArrowLeft' })
    expect(screen.getByRole('tab', { name: 'One' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(screen.getByRole('tab', { name: 'Two' }))
    expect(screen.getByRole('tab', { name: 'One' })).toHaveAttribute('aria-selected', 'true')
  })

  it('wraps around it, and Home and End land on tabs that can be used', () => {
    render(<Example />)
    fireEvent.keyDown(screen.getByRole('tab', { name: 'One' }), { key: 'End' })
    expect(screen.getByRole('tab', { name: 'Three' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Three' }), { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'One' })).toHaveAttribute('aria-selected', 'true')
  })
})

describe('Tabs', () => {
  function Example() {
    const [value, setValue] = useState('a')
    return (
      <Tabs
        label="Sections"
        value={value}
        onValueChange={setValue}
        tabs={[
          { value: 'a', label: 'One', panel: <p>first</p> },
          { value: 'b', label: 'Two', panel: <p>second</p> },
          { value: 'c', label: 'Three', panel: <p>third</p> },
        ]}
      />
    )
  }

  it('shows the selected panel only', () => {
    render(<Example />)
    expect(screen.getByRole('tab', { name: 'One' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel')).toHaveTextContent('first')
    expect(screen.queryByText('second')).toBeNull()
  })

  it('moves with the arrow keys, wraps, and keeps only the selected tab in the tab order', () => {
    render(<Example />)
    const one = screen.getByRole('tab', { name: 'One' })
    fireEvent.keyDown(one, { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'Two' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Two' })).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('tab', { name: 'One' })).toHaveAttribute('tabindex', '-1')
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Two' }), { key: 'End' })
    expect(screen.getByRole('tab', { name: 'Three' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Three' }), { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'One' })).toHaveAttribute('aria-selected', 'true')
  })
})
