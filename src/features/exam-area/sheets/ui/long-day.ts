/** A day in the words of the interface: 12 June 2026. */
export const longDay = (day: string, locale: string) =>
  new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC', year: 'numeric' }).format(new Date(`${day}T00:00:00Z`))
