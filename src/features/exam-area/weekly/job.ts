/**
 * Whether this server sends the weekly emails (#161): only where `WEEKLY_EMAIL_JOB=true`, on the public server. Off by
 * default, so that a copy of the database, or a developer with real email settings, sends nobody anything.
 */
export const weeklyEmailJobOn = (env: Record<string, string | undefined>): boolean => env.WEEKLY_EMAIL_JOB === 'true'
