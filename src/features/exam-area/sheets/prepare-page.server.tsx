import 'server-only'

import { PayloadExamProfiles } from '../profile-repository'
import { preparedTests } from './prepared'
import { requirePreparer } from './preparer.server'
import { PrepareScreen } from './ui/prepare-screen'

/** The tests with their keys: an admin's page, asked for by nobody else. */
export async function preparePage() {
  const { user } = await requirePreparer()
  const [tests, { look }] = await Promise.all([preparedTests().all(), new PayloadExamProfiles(user).findSheetSettings()])
  return <PrepareScreen look={look} tests={tests} />
}
