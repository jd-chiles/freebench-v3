import { ImageResponse } from 'next/og';
import { getLeaderboardData } from '@/lib/data/queries';
import { getProvidersConfig } from '@/lib/providers/types';
import { APP_VERSION_TAG } from '@/lib/version';

export const alt = `FreeBench ${APP_VERSION_TAG} — Best Free LLMs Right Now`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function OpenGraphImage() {
  const { models } = await getLeaderboardData();
  const topThree = models.slice(0, 3);
  const providerCount = Object.keys(getProvidersConfig()).length;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#f5f8f7',
          color: '#103c40',
          padding: '56px',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '10px',
                backgroundColor: '#e9f5f3',
                border: '2px solid #08746e',
                color: '#08746e',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 700,
                fontSize: '20px',
              }}
            >
              FB
            </div>
            <div style={{ fontSize: '28px', fontWeight: 700 }}>{`FreeBench ${APP_VERSION_TAG}`}</div>
          </div>
          <div style={{ fontSize: '18px', color: '#08746e' }}>
            {`${providerCount} Free Providers · Epoch ECI · LiveBench · BFCL`}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ fontSize: '48px', fontWeight: 800, lineHeight: 1.1 }}>
            Best Free LLMs You Can Use Right Now
          </div>
          <div style={{ fontSize: '22px', color: '#5b7072' }}>
            Verified live every 6 hours with zero-data-training filters and agentic coding scores.
          </div>
        </div>

        <div style={{ display: 'flex', gap: '16px' }}>
          {topThree.map((model, idx) => (
            <div
              key={model.canonical_id}
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                padding: '20px',
                borderRadius: '12px',
                backgroundColor: '#ffffff',
                border: '1px solid #d9e4e1',
              }}
            >
              <div style={{ fontSize: '15px', color: '#08746e' }}>{`#${idx + 1} Free`}</div>
              <div style={{ fontSize: '22px', fontWeight: 700 }}>{model.display_name}</div>
              <div style={{ fontSize: '16px', color: '#5b7072' }}>
                {`Composite ${model.freebench_score?.toFixed(1) ?? '—'} · ${model.providers.length} providers`}
              </div>
            </div>
          ))}
        </div>
      </div>
    ),
    size
  );
}
