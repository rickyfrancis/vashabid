import { describe, expect, it } from 'vitest'

import { frameNavigation, isCurrentPage } from './navigation'

const examUser = { accountStatus: 'active' as const, exams: ['dtz-b1' as const, 'lid' as const] }
const plainUser = { accountStatus: 'active' as const, exams: [] }

describe('frameNavigation', () => {
  it('gives an exam account the five tabs of the exam area', () => {
    const { tabs } = frameNavigation(examUser)
    expect(tabs.map((tab) => tab.href)).toEqual(['/exam', '/exam/practise', '/exam/words', '/exam/lid', '/exam/results'])
    expect(tabs.map((tab) => tab.name)).toEqual(['today', 'practise', 'words', 'lid', 'progress'])
  })

  it('leaves "Leben in Deutschland" out of the tabs of an account that may not use it (#213)', () => {
    const { tabs, more } = frameNavigation({ accountStatus: 'active', exams: ['dtz-b1'] })
    expect(tabs.map((tab) => tab.href)).toEqual(['/exam', '/exam/practise', '/exam/words', '/exam/results'])
    expect(more.map((item) => item.href)).not.toContain('/exam/lid')
  })

  it('gives an account with only "Leben in Deutschland" the tabs of the site with it among them, and nothing of the DTZ (#213)', () => {
    const { tabs, more } = frameNavigation({ accountStatus: 'active', exams: ['lid'] })
    expect(tabs.map((tab) => tab.href)).toEqual(['/', '/words', '/phrases', '/exam/lid', '/review'])
    expect([...tabs, ...more].map((item) => item.href).filter((href) => href.startsWith('/exam'))).toEqual(['/exam/lid'])
    expect(more.map((item) => item.href)).toEqual(expect.arrayContaining(['/grammar', '/progress']))
  })

  it('gives other accounts the main sections of the site, at most five as tabs', () => {
    const { tabs, more } = frameNavigation(plainUser)
    expect(tabs.length).toBeLessThanOrEqual(5)
    expect(tabs[0]?.href).toBe('/')
    expect([...tabs, ...more].map((item) => item.href)).toEqual(
      expect.arrayContaining(['/words', '/batches', '/phrases', '/grammar', '/scenarios', '/shadowing', '/search', '/translate']),
    )
  })

  it('keeps every page of the old header reachable for an exam account', () => {
    const { tabs, more } = frameNavigation(examUser)
    const hrefs = [...tabs, ...more].map((item) => item.href)
    expect(hrefs).toEqual(
      expect.arrayContaining(['/words', '/batches', '/phrases', '/grammar', '/scenarios', '/shadowing', '/search', '/translate']),
    )
  })

  it('offers review and progress to a signed-in account, and neither to a visitor', () => {
    const hrefs = (user: Parameters<typeof frameNavigation>[0]) => {
      const { tabs, more } = frameNavigation(user)
      return [...tabs, ...more].map((item) => item.href)
    }
    expect(hrefs(plainUser)).toEqual(expect.arrayContaining(['/review', '/progress']))
    expect(hrefs(null)).not.toContain('/review')
    expect(hrefs(null)).not.toContain('/progress')
  })
})

describe('isCurrentPage', () => {
  it('marks a section and the pages below it, and the home page only as itself', () => {
    expect(isCurrentPage('/words/der-mann', '/words')).toBe(true)
    expect(isCurrentPage('/words', '/words')).toBe(true)
    expect(isCurrentPage('/wordsmith', '/words')).toBe(false)
    expect(isCurrentPage('/words', '/')).toBe(false)
    expect(isCurrentPage('/', '/')).toBe(true)
  })

  it('does not mark the exam start for the pages below it', () => {
    expect(isCurrentPage('/exam/practise', '/exam')).toBe(false)
    expect(isCurrentPage('/exam', '/exam')).toBe(true)
    expect(isCurrentPage('/exam/practise/reading/1', '/exam/practise')).toBe(true)
  })
})
