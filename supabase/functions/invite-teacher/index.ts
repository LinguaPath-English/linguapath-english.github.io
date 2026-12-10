import { createClient } from "npm:@supabase/supabase-js@2";

const site = "https://linguapath-english.github.io";
const cors = {
  "Access-Control-Allow-Origin": site,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, payload: object) => Response.json(payload, { status, headers: cors });

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  if (request.method !== "POST") return reply(405, { message: "Use POST." });
  const url = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_ANON_KEY")!;
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return reply(401, { message: "Sign in again." });

  const caller = createClient(url, key, { global: { headers: { Authorization: authorization } } });
  const { data: admin, error: authorizationError } = await caller.rpc("site_is_admin");
  if (authorizationError || !admin) return reply(403, { message: "Admin access required." });

  const body = await request.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return reply(400, { message: "Enter a valid teacher email." });
  }

  const mode = body.mode;
  if (mode !== "invite" && mode !== "resend") return reply(400, { message: "Choose an invitation action." });
  const { data: status, error: statusError } = await caller.rpc("admin_teacher_invite_status", { teacher_email: email });
  if (statusError) return reply(403, { message: "Could not check invitation status." });
  if (mode === "invite" && status) {
    return reply(409, { message: "This email already has an account. Use Grant access or Resend invitation." });
  }
  const recoverGrant = mode === "resend" && status?.invited && !status.teacher;
  if (mode === "resend" && (!status?.invited || status.confirmed || (!status.active && !recoverGrant))) {
    return reply(409, { message: "Only pending invitations for enabled teachers can be resent." });
  }

  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!serviceKey) return reply(503, { message: "Teacher invitations are unavailable." });
  const service = createClient(url, serviceKey);
  const invitation = await service.auth.admin.inviteUserByEmail(email, { redirectTo: site + "/teacher-setup.html" });
  if (invitation.error) return reply(502, { message: "Invitation could not be sent. Check the address or try again." });
  if (mode === "invite" || recoverGrant) {
    const granted = await caller.rpc("admin_enable_teacher", { teacher_email: email });
    if (granted.error || !granted.data) {
      return reply(502, { message: "Invitation sent. Use Grant access to finish enabling the existing account." });
    }
  }
  const log = await caller.rpc("admin_log_teacher_invite", { teacher_email: email, resent: mode === "resend" });
  const message = mode === "resend" ? "Invitation resent." : "Invitation sent and teacher access enabled.";
  return reply(200, { message: log.error ? message + " Activity could not be recorded." : message });
});
