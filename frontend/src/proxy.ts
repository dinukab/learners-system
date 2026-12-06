import { NextResponse, type NextRequest } from "next/server";

/** Must match the API's session cookie (`__Host-sid`, or `sid` without HTTPS). */
const SESSION_COOKIES = ["__Host-sid", "sid"];

/**
 * Optimistic check only: sends visitors without a session cookie to the
 * login page. The API still checks the session and permissions on every
 * request; this just avoids flashing protected pages.
 */
export function proxy(request: NextRequest) {
  const hasSession = SESSION_COOKIES.some((name) => request.cookies.has(name));
  const { pathname, search } = request.nextUrl;

  if (pathname === "/") {
    return NextResponse.redirect(
      new URL(hasSession ? "/dashboard" : "/auth/login", request.url),
    );
  }

  // Learners (and the installed app, which starts at /portal) sign in with
  // their personal link, not a password.
  if (!hasSession && pathname.startsWith("/portal")) {
    return NextResponse.redirect(new URL("/p", request.url));
  }

  if (!hasSession) {
    const login = new URL("/auth/login", request.url);
    login.searchParams.set("next", pathname + search);
    return NextResponse.redirect(login);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/dashboard/:path*", "/portal/:path*"],
};
