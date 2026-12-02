import { notFound, permanentRedirect } from 'next/navigation';

const rankings = new Map([
  ['coding', '/best/coding'],
  ['tool-calling', '/best/tool-calling'],
  ['agentic-workflows', '/best/agentic-coding'],
]);

export default async function BenchmarkTopicPage({
  params,
}: {
  readonly params: Promise<{ readonly topic: string }>;
}) {
  const { topic } = await params;
  const destination = rankings.get(topic);
  if (!destination) notFound();
  permanentRedirect(destination);
}
