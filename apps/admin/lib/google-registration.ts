import type { SupabaseClient, User } from "@supabase/supabase-js";
import { checkAgeCompliance } from "./age-compliance";

const registrationFields = "birthdate, gender, phone, country, state, city, church, guardian_email";

export function usesGoogleAccount(user: User | undefined) {
  const providers = user?.app_metadata?.providers;
  return user?.app_metadata?.provider === "google" || (Array.isArray(providers) && providers.includes("google"))
    || Boolean(user?.identities?.some(identity => identity.provider === "google"));
}

export type RegistrationDetails = Partial<Record<
  "birthdate" | "gender" | "phone" | "country" | "state" | "city" | "church" | "guardian_email",
  string | null
>>;

export type RegistrationProfile = RegistrationDetails & {
  id: string;
  username?: string | null;
  full_name?: string | null;
  first_name?: string | null;
  email?: string | null;
  accepted_terms?: boolean | null;
  accepted_terms_at?: string | null;
  is_minor?: boolean | null;
  guardian_approved?: boolean | null;
};

export async function readRegistrationProfile(client: SupabaseClient, userId: string, google: boolean, signal: AbortSignal) {
  const query = (columns: string) => client.from("profiles").select(columns).eq("id", userId).abortSignal(signal).maybeSingle();
  let result = await query(google ? "*, profile_registration_details(" + registrationFields + ")" : "*");
  const storageReady = !google || !["PGRST200", "PGRST205"].includes(result.error?.code ?? "");
  if (!storageReady) result = await query("*");
  if (result.error) throw result.error;

  const row = result.data as (RegistrationProfile & { profile_registration_details?: RegistrationDetails | null }) | null;
  if (!row) return { profile: null, details: null, storageReady };
  const { profile_registration_details: details, ...profile } = row;
  return { profile, details: details ?? null, storageReady };
}

export function isGoogleRegistrationComplete(profile: RegistrationProfile | null) {
  if (!profile?.accepted_terms || !profile.username?.trim() || !profile.birthdate) return false;
  const age = checkAgeCompliance(profile.birthdate);
  return age.age >= 13 && !age.isBlocked
    && (!age.requiresConsent || (profile.is_minor === true && Boolean(profile.guardian_email?.trim())))
    && (profile.gender === "masculino" || profile.gender === "feminino")
    && (profile.phone?.replace(/\D/g, "").length ?? 0) >= 10
    && Boolean(profile.country?.trim() && profile.state?.trim() && profile.city?.trim())
    && typeof profile.church === "string";
}

export function isAwaitingGuardian(profile: RegistrationProfile | null) {
  return Boolean(profile?.birthdate && checkAgeCompliance(profile.birthdate).requiresConsent && profile.guardian_approved !== true);
}
