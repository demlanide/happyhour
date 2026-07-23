import { auth } from "@/auth";

/**
 * The signed-in user's email when it's in ADMIN_EMAILS (comma-separated), else null.
 * ADMIN_DEV_BYPASS=1 skips the check outside production so the dashboard can be
 * opened locally without Google OAuth configured.
 */
export async function adminEmail(): Promise<string | null> {
  if (process.env.NODE_ENV !== "production" && process.env.ADMIN_DEV_BYPASS === "1") {
    return "dev@localhost";
  }
  const session = await auth();
  const email = session?.user?.email?.trim().toLowerCase();
  if (!email) return null;
  const admins = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return admins.includes(email) ? email : null;
}
