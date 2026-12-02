import { getServerSupabaseClient } from "@/lib/supabase-server";

// Mirrors getAccountAccessBlockReason in the platform (lib/auth/account-status.ts); keep both in sync.

type AccountAccessInput = {
  user_type?: unknown;
  account_status?: unknown;
  locked_until?: unknown;
  profile_data?: unknown;
};

function asObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

function futureDate(value: unknown): Date | null {
  if (!value) return null;
  const date = new Date(String(value));
  return !Number.isNaN(date.getTime()) && date.getTime() > Date.now() ? date : null;
}

export function getAccountAccessBlockReason(input: AccountAccessInput): string | null {
  const status = String(input.account_status || "").trim().toLowerCase();
  const moderation = asObject(asObject(input.profile_data).admin_moderation);

  if (status === "banned" || status === "deactivated" || moderation.permanently_banned === true) {
    return "This account has been permanently banned.";
  }

  const until = futureDate(input.locked_until) || futureDate(moderation.suspended_until);
  if (until) {
    return `This account is suspended until ${until.toISOString().slice(0, 10)}.`;
  }

  if (status === "suspended") {
    return "This account is currently suspended.";
  }

  return null;
}

/**
 * Re-checks the live account behind a signed PWA session.
 * Session roles are application claims, not Supabase Auth identities, so compare
 * them with the current users.user_type row before returning protected data.
 */
export async function findAccountBlockReason(
  userId: number,
  expectedUserType?: "ngo" | "individual"
): Promise<string | null> {
  const { data, error } = await getServerSupabaseClient()
    .from("users")
    .select("user_type, account_status, locked_until, profile_data")
    .eq("id", userId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return "Account not found.";

  if (
    expectedUserType &&
    String(data.user_type || "").trim().toLowerCase() !== expectedUserType
  ) {
    return "This account is no longer eligible for this field app session.";
  }

  return getAccountAccessBlockReason(data);
}
