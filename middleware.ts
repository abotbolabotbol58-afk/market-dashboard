import { NextResponse, type NextRequest } from 'next/server';

// Edge gate: pages need a session cookie (the API validates the session itself).
export function middleware(req: NextRequest) {
  const has = req.cookies.has('md_session');
  const { pathname } = req.nextUrl;
  if (!has && pathname !== '/login') {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next|sw.js|manifest.webmanifest|icon-|apple-touch-icon|splash/|favicon).*)'],
};
