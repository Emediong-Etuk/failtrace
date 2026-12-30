import type { NextConfig } from 'next';
const dev = process.env.NODE_ENV === 'development';
const csp = `default-src 'self'; script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://avatars.githubusercontent.com; media-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'`;
export default {
  output: 'standalone', poweredByHeader: false, serverExternalPackages: ['pg'], outputFileTracingIncludes: { '/**': ['./src/lib/schema.sql'] },
  headers: async () => [{ source: '/((?!api/setup).*)', headers: [{ key: 'content-security-policy', value: csp }, { key: 'x-content-type-options', value: 'nosniff' }, { key: 'x-frame-options', value: 'DENY' }, { key: 'referrer-policy', value: 'same-origin' }, { key: 'strict-transport-security', value: 'max-age=31536000' }, { key: 'permissions-policy', value: 'camera=(), microphone=(), geolocation=()' }] }],
} satisfies NextConfig;
