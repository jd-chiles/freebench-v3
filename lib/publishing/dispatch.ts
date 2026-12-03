import { z } from 'zod';
import { fetchJsonWithTimeout } from '@/lib/providers/http';
import { getSiteUrl } from '@/lib/site';
import {
  buildAvailabilityEventDraft,
  buildDegradationAlertDraft,
  type SocialDraft,
} from '@/lib/social/generator';
import type { AvailabilityEventRecord, ProviderSlug } from '@/lib/supabase/types';

export type PendingAvailabilityEvent = Omit<AvailabilityEventRecord, 'id' | 'detected_at'>;

export interface KeyExpiredAlert {
  provider: ProviderSlug;
  envVar: string;
  error: string;
}

export interface ProviderDegradationAlert {
  provider: ProviderSlug;
  displayName: string;
  avgUptime7d: number;
  probedCount: number;
  rateLimitReports24h: number;
}

const BlueskySessionSchema = z.object({
  did: z.string(),
  accessJwt: z.string(),
});

const SEVERITY_PRIORITY: Record<AvailabilityEventRecord['event_type'], number> = {
  model_dropped: 0,
  quota_changed: 1,
  new_leader: 2,
  model_added: 3,
};

const SEVERITY_TAG: Record<AvailabilityEventRecord['event_type'], string> = {
  model_dropped: '[DROPPED]',
  quota_changed: '[QUOTA]',
  new_leader: '[#1 LEADER]',
  model_added: '[ADDED]',
};

const EVENT_EMBED_COLOR: Record<AvailabilityEventRecord['event_type'], number> = {
  model_dropped: 0xf43f5e,
  quota_changed: 0xf59e0b,
  new_leader: 0x10b981,
  model_added: 0x06b6d4,
};

function prioritizeEvents(events: PendingAvailabilityEvent[]): PendingAvailabilityEvent[] {
  return [...events].sort(
    (a, b) => SEVERITY_PRIORITY[a.event_type] - SEVERITY_PRIORITY[b.event_type]
  );
}

function buildDiscordDraftEmbed(
  title: string,
  summary: string,
  draft: SocialDraft,
  color: number
): Record<string, unknown> {
  const cleanSummary = summary.trim();
  const description = [
    cleanSummary ? cleanSummary : null,
    `**Ready-to-Post X Draft (${draft.charCount}/280):**`,
    `\`\`\`\n${draft.text}\n\`\`\``,
    `[Post to X →](${draft.intentUrl})`,
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 4000);

  return {
    title: title.slice(0, 256),
    description,
    url: draft.sourceUrl,
    color,
  };
}

function formatSlackEventBatch(
  eventDrafts: Array<{ evt: PendingAvailabilityEvent; draft: SocialDraft }>,
  totalCount: number,
  siteUrl: string
): string {
  const blocks = eventDrafts.map(({ evt, draft }) => {
    const cleanSummary = evt.summary_md.replace(/[*`]/g, '').trim();
    return `*${SEVERITY_TAG[evt.event_type]} ${evt.headline}*${cleanSummary ? `\n${cleanSummary}` : ''}\n\`\`\`\n${draft.text}\n\`\`\`\n<${draft.intentUrl}|Post to X>`;
  });
  if (totalCount > eventDrafts.length) {
    blocks.push(`_...and ${totalCount - eventDrafts.length} more updates on ${siteUrl}/changelog_`);
  }
  return `FreeBench Radar Alert (${siteUrl}/changelog)\n\n${blocks.join('\n\n')}`;
}

async function postWebhookJson(url: string, body: unknown): Promise<boolean> {
  try {
    const controller = new AbortController();
    const handle = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      return response.ok;
    } finally {
      clearTimeout(handle);
    }
  } catch {
    return false;
  }
}

async function postToDiscord(
  webhookUrl: string,
  eventDrafts: Array<{ evt: PendingAvailabilityEvent; draft: SocialDraft }>,
  totalCount: number,
  siteUrl: string
): Promise<boolean> {
  const header =
    totalCount > eventDrafts.length
      ? `**FreeBench Radar Alert** (top ${eventDrafts.length} of ${totalCount} updates · ${siteUrl}/changelog)`
      : `**FreeBench Radar Alert** (${siteUrl}/changelog)`;

  return postWebhookJson(webhookUrl, {
    content: header,
    embeds: eventDrafts.map(({ evt, draft }) =>
      buildDiscordDraftEmbed(
        `${SEVERITY_TAG[evt.event_type]} ${evt.headline}`,
        evt.summary_md.replace(/[*`]/g, ''),
        draft,
        EVENT_EMBED_COLOR[evt.event_type]
      )
    ),
  });
}

async function postToSlack(
  webhookUrl: string,
  eventDrafts: Array<{ evt: PendingAvailabilityEvent; draft: SocialDraft }>,
  totalCount: number,
  siteUrl: string
): Promise<boolean> {
  return postWebhookJson(webhookUrl, {
    text: formatSlackEventBatch(eventDrafts, totalCount, siteUrl),
  });
}

async function postToBluesky(
  handle: string,
  appPassword: string,
  topDraft: SocialDraft
): Promise<boolean> {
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
    const text = topDraft.text.slice(0, 300);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch('https://bsky.social/xrpc/com.atproto.repo.createRecord', {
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
            text,
            createdAt: new Date().toISOString(),
          },
        }),
        signal: controller.signal,
      });
      return response.ok;
    } finally {
      clearTimeout(timeout);
    }
  } catch {
    return false;
  }
}

/**
 * Publishes prioritized model availability & drop events to optional outbound
 * channels (Discord, Slack, Bluesky AT Protocol). Never throws on network errors.
 */
export async function dispatchAvailabilityEvents(
  events: PendingAvailabilityEvent[]
): Promise<string[]> {
  if (events.length === 0) return [];

  const siteUrl = getSiteUrl();
  const prioritized = prioritizeEvents(events);
  const eventDrafts = prioritized.slice(0, 5).map((evt) => ({
    evt,
    draft: buildAvailabilityEventDraft(evt, { siteUrl }),
  }));

  const deliveredChannels: string[] = [];
  const discordUrl = process.env.DISCORD_WEBHOOK_URL?.trim();
  const slackUrl = process.env.SLACK_WEBHOOK_URL?.trim();
  const bskyHandle = process.env.BLUESKY_HANDLE?.trim();
  const bskyPassword = process.env.BLUESKY_APP_PASSWORD?.trim();
  const bskyAutopost = process.env.BLUESKY_AUTOPOST === 'true';

  if (discordUrl) {
    const ok = await postToDiscord(discordUrl, eventDrafts, prioritized.length, siteUrl);
    if (ok) deliveredChannels.push('discord');
  }

  if (slackUrl) {
    const ok = await postToSlack(slackUrl, eventDrafts, prioritized.length, siteUrl);
    if (ok) deliveredChannels.push('slack');
  }

  if (bskyAutopost && bskyHandle && bskyPassword && eventDrafts[0]) {
    const ok = await postToBluesky(bskyHandle, bskyPassword, eventDrafts[0].draft);
    if (ok) deliveredChannels.push('bluesky');
  }

  return deliveredChannels;
}

/**
 * Sends private ops alerts to configured Discord/Slack webhooks when a provider poller fails
 * with HTTP 401/403 so expired or revoked API keys can be rotated quickly.
 */
export async function dispatchKeyExpiredAlerts(alerts: KeyExpiredAlert[]): Promise<string[]> {
  if (alerts.length === 0) return [];

  const siteUrl = getSiteUrl();
  const lines = alerts.map(
    (item) => `- [KEY EXPIRED] **${item.provider}** (\`${item.envVar}\`): ${item.error}`
  );
  const message = `FreeBench Ops Alert (Key Rotation Needed):\n${lines.join('\n')}\n\nStatus: ${siteUrl}/status`;

  const deliveredChannels: string[] = [];
  const discordUrl = process.env.DISCORD_WEBHOOK_URL?.trim();
  const slackUrl = process.env.SLACK_WEBHOOK_URL?.trim();

  if (discordUrl) {
    const ok = await postWebhookJson(discordUrl, { content: message });
    if (ok) deliveredChannels.push('discord');
  }

  if (slackUrl) {
    const ok = await postWebhookJson(slackUrl, { text: message });
    if (ok) deliveredChannels.push('slack');
  }

  return deliveredChannels;
}

/**
 * Sends ops alerts to configured Discord/Slack webhooks when a provider's probed
 * 7-day uptime drops below the health threshold (default 80%).
 */
export async function dispatchProviderDegradationAlerts(
  alerts: ProviderDegradationAlert[]
): Promise<string[]> {
  if (alerts.length === 0) return [];

  const siteUrl = getSiteUrl();
  const alertDrafts = alerts.slice(0, 5).map((alert) => ({
    alert,
    draft: buildDegradationAlertDraft(alert, siteUrl),
  }));

  const slackBlocks = alertDrafts.map(
    ({ alert, draft }) =>
      `*[DEGRADED] ${alert.displayName}* (\`${alert.provider}\`): ${alert.avgUptime7d.toFixed(1)}% 7d uptime across ${alert.probedCount} probed endpoint(s) (${alert.rateLimitReports24h}× 429 in 24h)\n\`\`\`\n${draft.text}\n\`\`\`\n<${draft.intentUrl}|Post to X>`
  );
  const slackMessage = `FreeBench Ops Alert (Provider Health Degraded · ${siteUrl}/status)\n\n${slackBlocks.join('\n\n')}`;

  const deliveredChannels: string[] = [];
  const discordUrl = process.env.DISCORD_WEBHOOK_URL?.trim();
  const slackUrl = process.env.SLACK_WEBHOOK_URL?.trim();

  if (discordUrl) {
    const ok = await postWebhookJson(discordUrl, {
      content: `**FreeBench Ops Alert (Provider Health Degraded)** (${siteUrl}/status)`,
      embeds: alertDrafts.map(({ alert, draft }) =>
        buildDiscordDraftEmbed(
          `[DEGRADED] ${alert.displayName}`,
          `${alert.avgUptime7d.toFixed(1)}% 7d uptime across ${alert.probedCount} probed endpoint(s) (${alert.rateLimitReports24h}× 429 in 24h)`,
          draft,
          0xf97316
        )
      ),
    });
    if (ok) deliveredChannels.push('discord');
  }

  if (slackUrl) {
    const ok = await postWebhookJson(slackUrl, { text: slackMessage });
    if (ok) deliveredChannels.push('slack');
  }

  return deliveredChannels;
}
