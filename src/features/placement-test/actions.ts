'use server'

import type { PlacementTestState } from './types'

/**
 * The next question of a placement test, or its suggestion. Open to visitors;
 * the service checks everything the browser sends, and nothing is stored.
 */
export async function nextPlacementQuestion(input: unknown): Promise<PlacementTestState> {
  try {
    // Loaded on use: the forms that import this action stay light.
    const [{ PayloadPlacementWords }, { PlacementTestService }] = await Promise.all([
      import('./repository'),
      import('./service'),
    ])
    return await new PlacementTestService(new PayloadPlacementWords()).next(input)
  } catch {
    return { kind: 'error' }
  }
}
