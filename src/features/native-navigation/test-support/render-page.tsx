/**
 * Renders a page of `app/(frontend)/[locale]` by its address, as a fetch ahead does, with the layouts of its folders but
 * not the root layout. The caller mocks what Next.js gives a request (`next/headers`, `next/navigation`, …).
 */
import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'

import { NextIntlClientProvider } from 'next-intl'
import type { ReactNode } from 'react'
import { renderToReadableStream } from 'react-dom/server.edge'

import messages from '../../../../messages/en.json'

const ROOT = path.resolve(import.meta.dirname, '../../../../app/(frontend)/[locale]')

const groupsIn = (folder: string) => readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory() && /^\(.*\)$/.test(entry.name))

/** The folders from `folder` down to the page at these segments, route groups among them; null without such a page. */
function foldersTo(folder: string, segments: readonly string[]): null | string[] {
  if (segments.length === 0 && existsSync(path.join(folder, 'page.tsx'))) return [folder]
  const [next, ...rest] = segments
  if (next && existsSync(path.join(folder, next))) {
    const found = foldersTo(path.join(folder, next), rest)
    if (found) return [folder, ...found]
  }
  for (const group of groupsIn(folder)) {
    const found = foldersTo(path.join(folder, group.name), segments)
    if (found) return [folder, ...found]
  }
  return null
}

type Component = (props: { children?: ReactNode; params?: unknown; searchParams?: unknown }) => ReactNode

const load = async (file: string): Promise<Component> => ((await import(/* @vite-ignore */ file)) as { default: Component }).default

/** The HTML of the page at `address` (without its locale), in English. A render that fails throws. */
export async function renderPage(address: string): Promise<string> {
  const folders = foldersTo(ROOT, address.split('/').filter(Boolean))
  if (!folders) throw new Error(`There is no page at ${address}`)
  const props = { params: Promise.resolve({ locale: 'en' }), searchParams: Promise.resolve({}) }
  const Page = await load(path.join(folders.at(-1)!, 'page.tsx'))
  let tree: ReactNode = <Page {...props} />
  for (const folder of folders.slice(1).reverse()) {
    const layout = path.join(folder, 'layout.tsx')
    if (!existsSync(layout)) continue
    const Layout = await load(layout)
    tree = <Layout params={props.params}>{tree}</Layout>
  }
  const failed: unknown[] = []
  const stream = await renderToReadableStream(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="Europe/Berlin">
      {tree}
    </NextIntlClientProvider>,
    { onError: (error: unknown) => void failed.push(error) },
  )
  await stream.allReady
  const html = await new Response(stream).text()
  if (failed.length > 0) throw failed[0]
  return html
}
