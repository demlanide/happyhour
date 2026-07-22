import NextAuth from "next-auth";
import Google from "next-auth/providers/google";

/** Google sign-in is active only when OAuth credentials are configured in .env.local. */
export const authEnabled = !!(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  secret: process.env.AUTH_SECRET ?? "happyhour-dev-secret-change-me",
  providers: authEnabled
    ? [Google({ authorization: { params: { prompt: "select_account" } } })]
    : [],
  callbacks: {
    session({ session, token }) {
      // Expose the stable Google account id to the client & API routes.
      if (session.user && token.sub) {
        (session.user as { id?: string }).id = token.sub;
      }
      return session;
    },
  },
});

/**
 * The identity a like/report/venue is keyed by: the Google account when signed in,
 * otherwise the anonymous per-device id the client sends.
 */
export async function resolveActor(fallbackDeviceId: string | null | undefined): Promise<{
  actor: string;
  user: { id: string; name: string | null; image: string | null } | null;
}> {
  const session = await auth();
  const u = session?.user as
    | { id?: string; name?: string | null; image?: string | null }
    | undefined;
  if (u?.id) {
    return {
      actor: `google:${u.id}`,
      user: { id: u.id, name: u.name ?? null, image: u.image ?? null },
    };
  }
  return { actor: (fallbackDeviceId ?? "").trim(), user: null };
}
