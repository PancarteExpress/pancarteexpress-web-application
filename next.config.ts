import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { legacyRedirects } from './src/config/legacyRedirects';

const withNextIntl = createNextIntlPlugin('./src/i18n.ts');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: ['192.168.18.13', '10.0.0.49'],
  outputFileTracingIncludes: {
    '/**': ['./public/email/logo.png'],
  },
  // Anciennes URL WordPress/WooCommerce → nouveau site (actives quand le domaine pointe vers Vercel)
  async redirects() {
    return legacyRedirects();
  },
  serverExternalPackages: ['@react-pdf/renderer'],
};

export default withNextIntl(nextConfig);