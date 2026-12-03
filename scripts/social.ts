import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { parseEnvFile } from '@/lib/keys/manager';
import { fetchJsonWithTimeout } from '@/lib/providers/http';
import { getSiteUrl } from '@/lib/site';
import { generateSocialDrafts, type SocialDraft } from '@/lib/social/generator';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import type {
  AvailabilityEventRecord,
  EvalRunRecord,
  LeaderboardModel,
  PulseItemRecord,
} from '@/lib/supabase/types';

interface SocialCliFlags {
  limit: number;
  notify: boolean;
  write: boolean;
  bluesky: boolean;
}

const BlueskySessionSchema = z.object({
  did: z.string(),
  accessJwt: z.string(),
});

const BlueskyPostResultSchema = z.object({
  uri: z.string(),
});

function loadEnvLocal(): void {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const parsed = parseEnvFile(fs.readFileSync(envPath, 'utf8'));
  for (const [k, v] of Object.entries(parsed)) {
    if (!process.env[k] && v) {
      process.env[k] = v;
    }
  }
}

function parseFlags(argv: string[]): SocialCliFlags {
  const args = argv.slice(2);
  let limit = 3;
  let notify = false;
  let write = false;
  let bluesky = process.env.BLUESKY_AUTOPOST === 'true';

  for (const arg of args) {
    if (arg === '--notify') notify = true;
    else if (arg === '--write') write = true;
    else if (arg === '--bluesky') bluesky = true;
    else if (arg.startsWith('--limit=')) {
      const n = Number(arg.slice('--limit='.length));
      if (Number.isFinite(n) && n > 0) limit = Math.min(12, Math.floor(n));
    }
  }

  return { limit, notify, write, bluesky };
}

async function postWebhook(url: string, body: unknown): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function postDraftToBluesky(
  handle: string,
  appPassword: string,
  draft: SocialDraft
): Promise<string | null> {
  try {
    const sessionRaw = await fetchJsonWithTimeout<unknown>(
      'https://bsky.social/xrpc/com.atproto.server.createSession',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: handle, password: appPassword }),
      },
      10_000
    );
    const session = BlueskySessionSchema.parse(sessionRaw);
    const createdRaw = await fetchJsonWithTimeout<unknown>(
      'https://bsky.social/xrpc/com.atproto.repo.createRecord',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.accessJwt}`,
        },
        body: JSON.stringify({
          repo: session.did,
          collection: 'app.bsky.feed.post',
          record: {
            $type: 'app.bsky.feed.post',
            text: draft.text.slice(0, 300),
            createdAt: new Date().toISOString(),
          },
        }),
      },
      10_000
    );
    return BlueskyPostResultSchema.parse(createdRaw).uri;
  } catch {
    return null;
  }
}

async function loadInputs(siteUrl: string): Promise<{
  models: LeaderboardModel[];
  events: AvailabilityEventRecord[];
  evalRuns: EvalRunRecord[];
  pulseItems: PulseItemRecord[];
}> {
  if (process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    const supabase = getSupabaseAdminClient();
    const [modelsRes, eventsRes, evalsRes, pulseRes] = await Promise.all([
      supabase
        .from('v_leaderboard_models')
        .select('*')
        .order('freebench_score', { ascending: false, nullsFirst: false }),
      supabase
        .from('availability_events')
        .select('*')
        .order('detected_at', { ascending: false })
        .limit(40),
      supabase
        .from('eval_runs')
        .select('*')
        .order('evaluated_at', { ascending: false })
        .limit(30),
      supabase
        .from('pulse_items')
        .select('*')
        .order('published_at', { ascending: false })
        .limit(40),
    ]);
    return {
      models: (modelsRes.data ?? []) as LeaderboardModel[],
      events: (eventsRes.data ?? []) as AvailabilityEventRecord[],
      evalRuns: (evalsRes.data ?? []) as EvalRunRecord[],
      pulseItems: (pulseRes.data ?? []) as PulseItemRecord[],
    };
  }

  const res = await fetch(`${siteUrl}/api/v1/models`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) {
    throw new Error(`Failed fetching ${siteUrl}/api/v1/models (HTTP ${res.status})`);
  }
  const payload = (await res.json()) as { models?: LeaderboardModel[] };
  return {
    models: payload.models ?? [],
    events: [],
    evalRuns: [],
    pulseItems: [],
  };
}

async function main(): Promise<void> {
  loadEnvLocal();
  const flags = parseFlags(process.argv);
  const siteUrl = getSiteUrl();
  const inputs = await loadInputs(siteUrl);

  let drafts = generateSocialDrafts({
    ...inputs,
    siteUrl,
    maxDrafts: 20,
  });

  const hasAdmin = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );

  if (hasAdmin && drafts.length > 0) {
    const supabase = getSupabaseAdminClient();
    const { data: existingRows, error: existingErr } = await supabase
      .from('social_queue')
      .select('event_key')
      .in(
        'event_key',
        drafts.map((d) => d.eventKey)
      );
    if (!existingErr && existingRows) {
      const seenKeys = new Set(existingRows.map((r) => r.event_key as string));
      drafts = drafts.filter((d) => !seenKeys.has(d.eventKey));
    }
  }

  const selected = drafts.slice(0, flags.limit);
  if (selected.length === 0) {
    process.stdout.write('No new social drafts to generate.\n');
    return;
  }

  process.stdout.write(`\n=== FreeBench Social Drafts (${selected.length}) ===\n\n`);
  for (const [idx, draft] of selected.entries()) {
    process.stdout.write(
      `[${idx + 1}] (${draft.category}, ${draft.charCount}/280 chars) ${draft.title}\n`
    );
    process.stdout.write(`${draft.text}\n`);
    process.stdout.write(`1-Click Post to X: ${draft.intentUrl}\n\n`);
  }

  const blueskyResults = new Map<string, string>();
  if (
    flags.bluesky &&
    process.env.BLUESKY_HANDLE?.trim() &&
    process.env.BLUESKY_APP_PASSWORD?.trim()
  ) {
    for (const draft of selected) {
      const uri = await postDraftToBluesky(
        process.env.BLUESKY_HANDLE.trim(),
        process.env.BLUESKY_APP_PASSWORD.trim(),
        draft
      );
      if (uri) {
        blueskyResults.set(draft.eventKey, uri);
        process.stdout.write(`[Bluesky] Posted ${draft.eventKey} -> ${uri}\n`);
      }
    }
  }

  if (flags.write && hasAdmin) {
    const supabase = getSupabaseAdminClient();
    const rows = selected.map((d) => ({
      event_key: d.eventKey,
      category: d.category,
      title: d.title,
      draft_text: d.text,
      source_url: d.sourceUrl,
      og_image_url: d.ogImageUrl,
      status: blueskyResults.has(d.eventKey) ? 'posted' : 'draft',
      bluesky_uri: blueskyResults.get(d.eventKey) ?? null,
      posted_at: blueskyResults.has(d.eventKey) ? new Date().toISOString() : null,
    }));
    const { error } = await supabase
      .from('social_queue')
      .upsert(rows, { onConflict: 'event_key', ignoreDuplicates: true });
    if (error) {
      process.stdout.write(
        `[social_queue] Skipped DB write (${error.message}). Apply 0005_social_queue.sql to enable persistence.\n`
      );
    } else {
      process.stdout.write(`[social_queue] Saved ${rows.length} draft(s) to Supabase.\n`);
    }
  }

  if (flags.notify) {
    const discordUrl = process.env.DISCORD_WEBHOOK_URL?.trim();
    const slackUrl = process.env.SLACK_WEBHOOK_URL?.trim();

    if (discordUrl) {
      const embeds = selected.slice(0, 10).map((d, idx) => ({
        title: `${idx + 1}. ${d.title}`.slice(0, 256),
        description: `**${d.category}** · ${d.charCount}/280 chars\n\`\`\`\n${d.text}\n\`\`\`\n[Post to X →](${d.intentUrl})`.slice(
          0,
          4000
        ),
        url: d.sourceUrl,
        color: 0x10b981,
      }));
      const ok = await postWebhook(discordUrl, {
        content: `**FreeBench X Post Drafts (${selected.length})** · ${siteUrl}/social`,
        embeds,
      });
      process.stdout.write(`[Discord] Webhook ${ok ? 'sent' : 'failed'}.\n`);
    }
    if (slackUrl) {
      const ok = await postWebhook(slackUrl, {
        text: `FreeBench X Post Drafts (${siteUrl}/social)\n\n${selected
          .map((d, idx) => `${idx + 1}. ${d.title}\n${d.text}\n<${d.intentUrl}|Post to X>`)
          .join('\n\n')}`,
      });
      process.stdout.write(`[Slack] Webhook ${ok ? 'sent' : 'failed'}.\n`);
    }
  }
}

main().catch((err) => {
  process.stderr.write(`social script failed: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
});
