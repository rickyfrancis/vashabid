/** The settings of a site whose emails go to a catcher on this port. */
export const emailEnv = (port: number, siteUrl = 'https://www.example.com') => ({
  EMAIL_FROM: 'noreply@example.com',
  EMAIL_FROM_NAME: 'Vashabid',
  SITE_URL: siteUrl,
  SMTP_HOST: '127.0.0.1',
  SMTP_PASSWORD: 'smtp-secret',
  SMTP_PORT: String(port),
  SMTP_USER: 'mailer',
})
