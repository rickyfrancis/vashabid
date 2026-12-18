import { runLidCatalogueCommand } from './commands'

/** Imported late: checking needs no Payload, its config or a database. */
async function payload() {
  const { getPayloadClient } = await import('../payload/getPayload')
  return getPayloadClient()
}

try {
  process.exit(await runLidCatalogueCommand(process.argv.slice(2), { payload, print: console.info }))
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
