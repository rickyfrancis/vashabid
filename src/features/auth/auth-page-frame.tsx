import { PageContainer } from '@/components/layout'
import { Card } from '@/components/ui'

/**
 * The shared frame for signup, login and what an account does by email.
 *
 * All are single-purpose pages with one short form, so they use the narrow
 * container the error and not-found pages already use rather than the standard
 * content width.
 */
export function AuthPageFrame({ children, description, title }: { children: React.ReactNode; description: string; title: string }) {
  return (
    <PageContainer className="flex-1 py-12 sm:py-16" size="narrow">
      <div className="mx-auto max-w-md">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">{title}</h1>
        <p className="mt-3 text-base leading-7 text-muted">{description}</p>

        <Card className="mt-8 p-6 sm:p-8">{children}</Card>
      </div>
    </PageContainer>
  )
}
