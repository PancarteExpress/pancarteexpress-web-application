import type { MetadataRoute } from 'next';
 
const SITE_URL = (process.env.SITE_URL ?? 'https://pancarteexpress.com').replace(/\/$/, '');
 
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/*/admin', '/*/dashboard', '/*/cart', '/*/complete-profile'],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
 