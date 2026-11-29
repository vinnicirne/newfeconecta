import { Metadata } from 'next';
import RootClient from './RootClient';
import { SITE_DESCRIPTION, SITE_URL } from '@/lib/seo';

export const metadata: Metadata = {
  title: 'FéConecta | Rede Social Cristã, Bíblia e Conteúdos Gospel',
  description: SITE_DESCRIPTION,
  openGraph: {
    title: 'FéConecta',
    description: SITE_DESCRIPTION,
    url: SITE_URL,
    siteName: 'FéConecta',
    images: [
      {
        url: `${SITE_URL}/icons/icon-512.png`,
        width: 512,
        height: 512,
        alt: 'FéConecta, a rede social cristã',
      }
    ],
    locale: 'pt_BR',
    type: 'website',
  },
  alternates: { canonical: SITE_URL },
};

export default function Page() {
  return <RootClient />;
}
