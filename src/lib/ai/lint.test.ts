// @vitest-environment node
import { ESLint } from 'eslint'
import { expect, test } from 'vitest'

const eslint = new ESLint()
const complaints = async (code: string, filePath: string) =>
  (await eslint.lintText(code, { filePath }))[0].messages.filter(({ message }) => message.includes('Anthropic')).length

const imports = [
  "import Anthropic from '@anthropic-ai/sdk'\nnew Anthropic()\n",
  "import type Anthropic from '@anthropic-ai/sdk'\nexport type Message = Anthropic.Message\n",
  "export { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'\n",
  "export const load = () => import('@anthropic-ai/sdk')\n",
  "export const other = import('@anthropic-ai/bedrock-sdk')\n",
  "export const load = () => import(`@anthropic-ai/sdk`)\n",
  "export const sdk = require('@anthropic-ai/sdk')\n",
]

test('lint lets only the Anthropic adapter import the Anthropic SDK', async () => {
  for (const code of imports) {
    for (const file of ['src/features/writing/service.ts', 'src/lib/ai/service.ts', 'src/lib/ai/anthropic/models.ts', 'app/page.tsx', 'scripts/try.mjs']) {
      expect(await complaints(code, file), `${file}: ${code}`).toBe(1)
    }
  }
  for (const code of imports.slice(0, 4)) expect(await complaints(code, 'src/lib/ai/anthropic/adapter.ts'), code).toBe(0)
}, 60_000)
