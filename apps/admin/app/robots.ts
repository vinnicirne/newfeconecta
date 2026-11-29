import { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/seo';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: ['*', 'Googlebot', 'bingbot', 'OAI-SearchBot'],
      allow: '/',
      disallow: [
        '/admin', '/api', '/dashboard', '/settings', '/configuracoes',
        '/messages', '/chat', '/saved', '/notifications',
        '/login', '/register', '/complete-profile', '/guardian',
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
