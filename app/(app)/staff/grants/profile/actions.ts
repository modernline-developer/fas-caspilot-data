"use server";
// Org profile page (Refs F-503): the only write. Admin or staff of their own org, checked here and again by org_settings_save.
// The form is validated here; org_settings_save merges it into org.settings and writes the audit_log row in the same transaction.
// F-602: the function is service-role only (not callable from the browser); it reads the caller's role and org from auth.users by id.
import { revalidatePath } from "next/cache";
import { parseProfileForm, SAVED } from "@/lib/grants/profile-form";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

export type ProfileState = { ok: boolean; message: string } | null;

export async function saveProfile(_prev: ProfileState, form: FormData): Promise<ProfileState> {
  const client = await createClient();
  const user = client ? (await client.auth.getUser()).data.user : null;
  const meta = (user?.app_metadata ?? {}) as { role?: string; org_id?: string };
  if (!client || !user || !meta.org_id || (meta.role !== "admin" && meta.role !== "staff")) return { ok: false, message: "Not saved: only admin and staff can change the FAS profile." };
  const counties = await client.from("geo_county").select("fips").eq("state", "UT");
  if (counties.error) return { ok: false, message: "Not saved: the county list did not load. Try again." };
  const parsed = parseProfileForm(form, (counties.data ?? []).map((c) => c.fips as string));
  if (!parsed.ok) return parsed;
  const service = createServiceClient();
  if (!service) { console.error("[org-profile] save failed", { code: "no-service-role" }); return { ok: false, message: "Not saved. Try again." }; }
  const { error } = await service.rpc("org_settings_save", { actor: user.id, patch: parsed.patch });
  if (error) { console.error("[org-profile] save failed", { code: error.code }); return { ok: false, message: "Not saved. Try again." }; }
  revalidatePath("/staff/grants/profile");
  return { ok: true, message: SAVED };
}
