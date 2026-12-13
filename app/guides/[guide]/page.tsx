import { GatewayModels } from '../GatewayModels';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { JsonLd } from '@/components/JsonLd';
import { pageMetadata } from '@/lib/seo';
import { getSiteUrl } from '@/lib/site';
import { GUIDES, guideHref } from '../content';

type GuidePageProps = { readonly params: Promise<{ readonly guide: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return GUIDES.map(({ slug }) => ({ guide: slug }));
}

async function getGuide({ params }: GuidePageProps) {
  const { guide: slug } = await params;
  const guide = GUIDES.find((item) => item.slug === slug);
  if (!guide) notFound();
  return guide;
}

export async function generateMetadata(props: GuidePageProps) {
  const guide = await getGuide(props);
  return pageMetadata(guideHref(guide), guide.title, guide.summary);
}

const linkClassName = 'text-emerald-400 underline underline-offset-4 hover:text-emerald-300';

export default async function GuidePage(props: GuidePageProps) {
  const guide = await getGuide(props);
  const siteUrl = getSiteUrl();

  return (
    <article className="mx-auto max-w-3xl space-y-6 text-sm leading-relaxed text-zinc-300">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'FreeBench', item: `${siteUrl}/` },
            { '@type': 'ListItem', position: 2, name: 'Setup guides', item: `${siteUrl}/guides` },
            { '@type': 'ListItem', position: 3, name: guide.title, item: `${siteUrl}${guideHref(guide)}` },
          ],
        }}
      />
      <nav aria-label="Breadcrumb" className="text-xs">
        <ol className="flex flex-wrap gap-2 text-zinc-400">
          <li><Link href="/" className={linkClassName}>FreeBench</Link></li>
          <li>
            <span aria-hidden="true" className="mr-2">/</span>
            <Link href="/guides" className={linkClassName}>Setup guides</Link>
          </li>
          <li aria-current="page"><span aria-hidden="true" className="mr-2">/</span>{guide.agent}</li>
        </ol>
      </nav>

      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">{guide.title}</h1>
        <p>{guide.access}</p>
        <p className="text-xs text-zinc-400">
          Vendor documentation reviewed <time dateTime={guide.reviewed}>{guide.reviewed}</time>. Use the checks below to validate your account and model.
        </p>
      </header>

      {guide.slug === 'vercel-ai-gateway' && <GatewayModels />}

      <section className="space-y-3" aria-labelledby="setup-steps">
        <h2 id="setup-steps" className="text-lg font-semibold text-zinc-100">Setup steps</h2>
        <ol className="list-decimal space-y-4 pl-5 marker:text-zinc-400">
          {guide.steps.map((step) => (
            <li key={step.title} className="space-y-2 pl-1">
              <h3 className="font-semibold text-zinc-100">{step.title}</h3>
              <p>{step.detail}</p>
              {step.command && (
                <pre className="whitespace-pre-wrap break-words rounded-lg border border-zinc-800 bg-zinc-900/60 p-3 text-xs text-zinc-100">
                  <code>{step.command}</code>
                </pre>
              )}
            </li>
          ))}
        </ol>
      </section>

      <section className="space-y-2" aria-labelledby="verify-setup">
        <h2 id="verify-setup" className="text-lg font-semibold text-zinc-100">Verify your setup</h2>
        <p>{guide.verification}</p>
      </section>

      <section className="space-y-2" aria-labelledby="rate-limits">
        <h2 id="rate-limits" className="text-lg font-semibold text-zinc-100">When a free route stops working</h2>
        <p>{guide.fallback}</p>
        <Link href="/proxy" className={linkClassName}>Set up FreeBench Local Proxy for rate-limit failover</Link>
      </section>

      {guide.slug === 'opencode' && (
        <section className="space-y-2" aria-labelledby="opencode-go">
          <h2 id="opencode-go" className="text-lg font-semibold text-zinc-100">OpenCode Go subscription</h2>
          <p>OpenCode Go is a separate paid subscription with its own models and limits. For zero-cost access, follow the Console or OpenRouter options above.</p>
          <a href="https://opencode.ai/docs/console/go/" className={linkClassName}>OpenCode Go setup, pricing and quotas</a>
        </section>
      )}

      <section className="space-y-2 border-t border-zinc-800 pt-5" aria-labelledby="guide-sources">
        <h2 id="guide-sources" className="text-lg font-semibold text-zinc-100">Official sources</h2>
        <ul className="space-y-1">
          {guide.sources.map((source) => (
            <li key={source.href}><a href={source.href} className={linkClassName}>{source.label}</a></li>
          ))}
        </ul>
      </section>

      <section className="space-y-2" aria-labelledby="related-models">
        <h2 id="related-models" className="text-lg font-semibold text-zinc-100">Model and provider evidence</h2>
        <ul className="space-y-1">
          {guide.related.map((link) => (
            <li key={link.href}><Link href={link.href} className={linkClassName}>{link.label}</Link></li>
          ))}
        </ul>
      </section>
    </article>
  );
}
