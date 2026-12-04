import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { videoLiveLabEnabled, VIDEO_LIVE_LAB_PATH, VIDEO_LIVE_LAB_SOCKET } from './lib/video-live-lab';
import { warRoomVideoEnabled } from './lib/war-room-video';

const cspHeader = `
  default-src 'self';
  script-src 'self' 'unsafe-eval' 'unsafe-inline' https://accounts.google.com https://www.googletagmanager.com https://cdn.ywxi.net https://*.trustedsite.com https://www.instagram.com https://platform.twitter.com https://www.tiktok.com;
  style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
  img-src 'self' blob: data: https: android-webview-video-poster:;
  font-src 'self' data: https://fonts.gstatic.com;
  media-src 'self' blob: data: https:;
  object-src 'none';
  base-uri 'self';
  form-action 'self';
  frame-ancestors 'self';
  frame-src 'self' https://www.youtube.com https://youtube.com https://www.youtube-nocookie.com https://accounts.google.com https://fenamoro.vercel.app https://vercel.live https://*.trustedsite.com https://www.tiktok.com https://www.instagram.com;
  connect-src 'self' https: wss: blob: data: https://cdn.ywxi.net https://*.trustedsite.com;
  worker-src 'self' blob:;
  upgrade-insecure-requests;
`.replace(/\s{2,}/g, ' ').trim();

function applySecurityHeaders(response: NextResponse): NextResponse {
  response.headers.set('Content-Security-Policy', cspHeader);
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'SAMEORIGIN');
  response.headers.set('X-XSS-Protection', '1; mode=block');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set(
    'Strict-Transport-Security',
    'max-age=63072000; includeSubDomains; preload'
  );
  response.headers.set(
    'Permissions-Policy',
    'camera=(self), microphone=(self), geolocation=(self)'
  );
  response.headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
  response.headers.set('X-Permitted-Cross-Domain-Policies', 'none');

  return response;
}

export function middleware(request: NextRequest) {
  const indexNowKey = process.env.INDEXNOW_KEY?.trim();
  if (indexNowKey && request.nextUrl.pathname === `/${indexNowKey}.txt`) {
    return new NextResponse(indexNowKey, {
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  if (request.headers.get('upgrade') === 'websocket') {
    return NextResponse.next();
  }

  const path = request.nextUrl.pathname;
  const isLab = path === VIDEO_LIVE_LAB_PATH;
  const host = request.headers.get('host');
  if (isLab && !videoLiveLabEnabled(host)) {
    return applySecurityHeaders(new NextResponse(null, { status: 404 }));
  }
  const localWarRoom = path.startsWith('/room/') && warRoomVideoEnabled() && /^127\.0\.0\.1:\d{1,5}$/.test(host ?? '')
    && process.env.NEXT_PUBLIC_LIVEKIT_URL === VIDEO_LIVE_LAB_SOCKET;
  const response = applySecurityHeaders(NextResponse.next());
  if (isLab || localWarRoom) {
    const localSources = [VIDEO_LIVE_LAB_SOCKET, VIDEO_LIVE_LAB_SOCKET.replace('ws:', 'http:')];
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
    if (localWarRoom && /^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(supabaseUrl)) {
      localSources.push(supabaseUrl, supabaseUrl.replace('http:', 'ws:'));
    }
    response.headers.set('Content-Security-Policy', cspHeader
      .replace("connect-src 'self'", `connect-src 'self' ${localSources.join(' ')}`)
      .replace('upgrade-insecure-requests;', ''));
  }
  return response;
}

export const config = {
  matcher: [
    '/((?!_next|favicon.ico|icons/|manifest.json).*)',
  ],
};
