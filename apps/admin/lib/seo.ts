export const OFFICIAL_SITE_URL = "https://www.feconecta.com.br";

const configuredSiteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ||
  OFFICIAL_SITE_URL;

export const SITE_DESCRIPTION =
  'FéConecta é uma rede social cristã em português para compartilhar mensagens de fé, acompanhar a Bíblia, ouvir música gospel e participar da comunidade.';

export const SITE_URL = configuredSiteUrl.replace(/\/+$/, '');

