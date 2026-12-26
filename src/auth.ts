import NextAuth from "next-auth"
import Credentials from "next-auth/providers/credentials"
import { authConfig } from "./auth.config"
import { authenticate } from "@/lib/accounts"
import { clientIp } from "@/lib/rate-limit"

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      authorize: ({ email, password }, request) =>
        typeof email === "string" && typeof password === "string"
          ? authenticate(email, password, clientIp(request.headers))
          : null,
    }),
  ],
})
