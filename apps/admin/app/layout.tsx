import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "sonner";
import { AuthGuard } from "@/components/auth-guard";
import { ErrorInitializer } from "@/components/error-initializer";
import { SWRProvider } from "@/components/swr-provider";
import { GoogleProvider } from "@/components/google-provider";
import { PresenceTracker } from "@/components/presence-tracker";
import { GlobalShellFeatures } from "@/components/GlobalShellFeatures";
import { LegacyPwaCacheReset } from "@/components/LegacyPwaCacheReset";
import { SITE_DESCRIPTION, SITE_URL } from "@/lib/seo";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "FéConecta | Um lugar de adoração",
  description: SITE_DESCRIPTION,
  keywords: ["FéConecta", "Rede Social Cristã", "Gospel", "Cristão", "Igreja", "Comunidade Cristã"],
  authors: [{ name: "FéConecta", url: SITE_URL }],
  verification: { google: "whfCNbaKWbNnFm2dsoiirur9448-DncagdqTg6INj2k" },
  publisher: "FéConecta",
  robots: "index, follow",
  manifest: "/manifest.json",
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/icon-512.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "FéConecta",
  },
  openGraph: {
    title: "FéConecta | Um lugar de adoração",
    description: SITE_DESCRIPTION,
    url: SITE_URL,
    siteName: "FéConecta",
    images: [
      {
        url: "/icons/icon-512.png",
        width: 512,
        height: 512,
        alt: "Logotipo FéConecta",
      },
    ],
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "FéConecta | Um lugar de adoração",
    description: SITE_DESCRIPTION,
    images: ["/icons/icon-512.png"],
  },
};

export const viewport = {
  themeColor: "#3fff8b",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <meta name="mobile-web-app-capable" content="yes" />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              window.addEventListener('unhandledrejection', function(event) {
                var reason = event.reason || {};
                var msg = String(reason.message || reason || '');
                var stack = String(reason.stack || '');
                if (stack.indexOf('chrome-extension://') !== -1 || msg.indexOf('M_ID') !== -1 || stack.indexOf('moz-extension://') !== -1) {
                  event.preventDefault();
                  event.stopImmediatePropagation();
                  return true;
                }
              }, true);
              window.addEventListener('error', function(event) {
                var filename = String(event.filename || '');
                var msg = String(event.message || '');
                var stack = String((event.error && event.error.stack) || '');
                if (filename.indexOf('chrome-extension://') !== -1 || msg.indexOf('M_ID') !== -1 || stack.indexOf('chrome-extension://') !== -1 || filename.indexOf('moz-extension://') !== -1) {
                  event.preventDefault();
                  event.stopImmediatePropagation();
                  return true;
                }
              }, true);
            `
          }}
        />
      </head>

      <body className="antialiased font-sans bg-white dark:bg-black text-gray-900 dark:text-white transition-colors duration-300" style={{ fontFamily: "'Poppins', sans-serif" }} suppressHydrationWarning>
        <LegacyPwaCacheReset />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@graph": [
                {
                  "@type": "WebSite",
                  "name": "FéConecta",
                  "url": SITE_URL,
                  "inLanguage": "pt-BR",
                  "description": SITE_DESCRIPTION,
                  "publisher": { "@id": `${SITE_URL}/#organization` }
                },
                {
                  "@type": "Organization",
                  "@id": `${SITE_URL}/#organization`,
                  "name": "FéConecta",
                  "url": SITE_URL,
                  "logo": `${SITE_URL}/icons/icon-512.png`
                },
                {
                  "@type": "SoftwareApplication",
                  "name": "FéConecta",
                  "applicationCategory": "SocialNetworkingApplication",
                  "operatingSystem": "Web, iOS, Android",
                  "offers": {
                    "@type": "Offer",
                    "price": "0",
                    "priceCurrency": "BRL"
                  }
                }
              ]
            })
          }}
        />
        <ErrorInitializer />
        <GoogleProvider>
          <SWRProvider>
            <ThemeProvider
              attribute="class"
              defaultTheme="light"
              enableSystem={false}
              disableTransitionOnChange
            >
              <AuthGuard>
                <PresenceTracker />
                <GlobalShellFeatures />
                {children}
              </AuthGuard>
              <Toaster richColors position="top-center" />
            </ThemeProvider>
          </SWRProvider>
        </GoogleProvider>
      </body>
    </html>
  );
}
