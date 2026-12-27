import type { NextAuthConfig } from "next-auth"

// These check access themselves: with a password, a registration code or a bearer token.
const PUBLIC_PREFIXES = ["/api/auth/", "/api/oauth/", "/api/mcp", "/api/ray-i", "/.well-known/"]

/** Shared with the middleware, so nothing here may use Node-only code. */
export const authConfig: NextAuthConfig = {
  providers: [],
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  pages: { signIn: "/login" },
  callbacks: {
    authorized({ auth, request }) {
      const isLoggedIn = !!auth?.user
      const { pathname } = request.nextUrl
      if (pathname === "/login" || pathname === "/register") {
        if (isLoggedIn) return Response.redirect(new URL("/", request.nextUrl))
        return true
      }
      if (pathname === "/mcp" || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) return true
      return isLoggedIn
    },
    jwt({ token, user }) {
      if (user) return { ...token, method: "password" }
      // Sessions from before password accounts carry an id that matches no account.
      return token.method === "password" ? token : null
    },
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub
      return session
    },
  },
}
