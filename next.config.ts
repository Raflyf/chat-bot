import type { NextConfig } from 'next';

const cspDirectives = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https:",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
].join('; ');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
  serverExternalPackages: [
    'wreq-js',
    '@wreq-js/binding-linux-x64-gnu',
    'sharp',
    '@audio/encode-opus',
    '@whiskeysockets/baileys',
    '@andresaya/edge-tts',
    'pdf-parse',
    'mammoth',
    'node-telegram-bot-api',
    'pino',
  ],
  outputFileTracingIncludes: {
    '/api/**': [
      './node_modules/@wreq-js/**/*',
      './node_modules/@audio/encode-opus*/**/*',
      './node_modules/sharp/**/*',
      './package.json',
    ],
  },
  webpack: (config) => {
    config.resolve.extensionAlias = {
      '.js': ['.ts', '.tsx', '.js'],
      '.mjs': ['.mts', '.mjs'],
    };
    return config;
  },
  async redirects() {
    return [
      {
        source: '/dashboard.html',
        destination: '/dashboard',
        permanent: false,
      },
      {
        source: '/privacy.html',
        destination: '/privacy',
        permanent: false,
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/api/(.*)',
        headers: [
          { key: 'Cache-Control', value: 'no-store, max-age=0' },
        ],
      },
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
          { key: 'Content-Security-Policy', value: cspDirectives },
        ],
      },
    ];
  },
};

export default nextConfig;
