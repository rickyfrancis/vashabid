/**
 * What the server says when it starts and a test knob of mock exams (#151) is set: `MOCK_CLOCK_FACTOR` shortens every
 * clock, `MOCK_SHORT_FORMS` lets forms be taken that are not whole. A live site sets neither; null where none is set.
 */
export function mockClockWarning(env: Record<string, string | undefined>): null | string {
  const said = [
    env.MOCK_CLOCK_FACTOR ? 'MOCK_CLOCK_FACTOR is set: every clock of a mock exam is shortened. It is for tests only.' : null,
    env.MOCK_SHORT_FORMS ? 'MOCK_SHORT_FORMS is set: forms that are not whole can be taken as mock exams. It is for tests only.' : null,
  ].filter((each) => each !== null)
  return said.length > 0 ? said.join(' ') : null
}
