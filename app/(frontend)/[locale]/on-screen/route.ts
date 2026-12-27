import { onScreen } from '@/features/native-navigation/on-screen-route.server'

/** Stores what a page showed without storing it, once it is on the learner's screen (#221). */
export async function POST(request: Request): Promise<Response> {
  return onScreen(request)
}
