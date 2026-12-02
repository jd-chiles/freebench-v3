import type { NextConfig } from 'next';

const SECURITY_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload',
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  async redirects() {
    return [
      { source: '/offers', destination: '/providers', permanent: true },
      { source: '/free', destination: '/best/always-free', permanent: true },
      { source: '/workloads/coding-agent', destination: '/best/agentic-coding', permanent: true },
      { source: '/workloads/zero-budget', destination: '/best/always-free', permanent: true },
      { source: '/workloads/research', destination: '/best/long-context', permanent: true },
      { source: '/workloads/tool-pipeline', destination: '/best/tool-calling', permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: SECURITY_HEADERS,
      },
    ];
  },
};

export default nextConfig;
