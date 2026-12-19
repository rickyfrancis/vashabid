// The server's clock, ahead by CLOCK_AHEAD_MS: as if the app ran that much later. Loaded with `node --import`.
const ahead = Number(process.env.CLOCK_AHEAD_MS ?? 0)
if (ahead) {
  const RealDate = globalThis.Date
  class LaterDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(RealDate.now() + ahead)
      else super(...args)
    }
    static now() {
      return RealDate.now() + ahead
    }
  }
  globalThis.Date = LaterDate
}
