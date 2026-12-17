import { connect, createServer, type AddressInfo, type Socket } from 'node:net'

/** Stands between the app and its database, and can fall silent as a database does that hangs: nothing closes, nothing answers. */
export async function silentDatabase(databaseUrl: string) {
  const real = new URL(databaseUrl)
  const sockets = new Set<Socket>()
  let silent = false
  const server = createServer((client) => {
    const database = connect(Number(real.port || 5432), real.hostname)
    for (const socket of [client, database]) {
      sockets.add(socket)
      socket.on('error', () => {})
    }
    client.on('data', (data) => silent || database.write(data))
    database.on('data', (data) => silent || client.write(data))
    client.on('close', () => database.destroy())
    database.on('close', () => client.destroy())
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo

  return {
    close: async () => {
      for (const socket of sockets) socket.destroy()
      await new Promise((resolve) => server.close(resolve))
    },
    fallSilent: () => {
      silent = true
    },
    url: Object.assign(new URL(real), { hostname: '127.0.0.1', port: String(port) }).href,
  }
}
