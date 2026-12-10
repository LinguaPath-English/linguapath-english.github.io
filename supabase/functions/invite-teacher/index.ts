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

  const enable = () => caller.rpc("admin_enable_teacher", { teacher_email: email });
  const existing = await enable();
  if (existing.error) return reply(400, { message: existing.error.message });
  if (existing.data) return reply(200, { message: "Teacher access enabled for the existing account." });

  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!serviceKey) return reply(503, { message: "Teacher invitations are unavailable." });
  const service = createClient(url, serviceKey);
  const invitation = await service.auth.admin.inviteUserByEmail(email, { redirectTo: site + "/teacher-setup.html" });
  if (invitation.error) return reply(502, { message: "Invitation could not be sent. Check the address or try again." });
  const granted = await enable();
  if (granted.error || !granted.data) {
    return reply(502, { message: "Invitation sent. Save the same email again to finish granting teacher access." });
  }
  return reply(200, { message: "Invitation sent and teacher access enabled." });
});
