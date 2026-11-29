const configuredSiteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.NEXT_PUBLIC_APP_URL ||
  'https://newfeconecta.vercel.app';

export const SITE_DESCRIPTION =
  'FéConecta é uma rede social cristã em português para compartilhar mensagens de fé, acompanhar a Bíblia, ouvir música gospel e participar da comunidade.';

export const SITE_URL = configuredSiteUrl.replace(/\/+$/, '');


const productionOrigins = new Set([
  'https://newfeconecta.vercel.app',
  'https://feconecta.com.br',
  SITE_URL,
]);

export function getSiteOrigin(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get('host') || url.host;
  const productionOrigin = `https://${host}`;

  if (productionOrigins.has(productionOrigin)) return productionOrigin;
  if (process.env.NODE_ENV === 'development' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    return url.origin;
  }
  return productionOrigins.has(url.origin) ? url.origin : SITE_URL;
}
