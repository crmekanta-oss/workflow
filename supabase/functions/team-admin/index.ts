// Team admin: super-admin-only operations on team members.
// Actions: list, create, update, reset_password, deactivate, activate, delete
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SUPER_ADMIN_EMAIL = "its.jai078@gmail.com";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

  const userClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) return json({ error: "Unauthorized" }, 401);

  const callerId = userData.user.id;
  const callerEmail = userData.user.email?.toLowerCase();

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Verify super admin: either email match OR super_admin role
  const { data: roleRows } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", callerId);
  const isSuperAdmin =
    callerEmail === SUPER_ADMIN_EMAIL ||
    (roleRows ?? []).some((r: { role: string }) => r.role === "super_admin");
  if (!isSuperAdmin) return json({ error: "Forbidden: super admin only" }, 403);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  const action = String(body?.action ?? "");

  try {
    switch (action) {
      case "list": {
        const { data: profiles, error: pErr } = await admin
          .from("profiles")
          .select("id,email,full_name,first_login,is_active,last_login_at,screen_permissions,created_at")
          .order("created_at", { ascending: false });
        if (pErr) throw pErr;
        const ids = (profiles ?? []).map((p: any) => p.id);
        const { data: roles } = ids.length
          ? await admin.from("user_roles").select("user_id,role").in("user_id", ids)
          : { data: [] as { user_id: string; role: string }[] };
        const rolesByUser = new Map<string, string[]>();
        (roles ?? []).forEach((r: any) => {
          const arr = rolesByUser.get(r.user_id) ?? [];
          arr.push(r.role);
          rolesByUser.set(r.user_id, arr);
        });
        const members = (profiles ?? []).map((p: any) => ({
          ...p,
          roles: rolesByUser.get(p.id) ?? [],
          is_super_admin:
            (rolesByUser.get(p.id) ?? []).includes("super_admin") ||
            p.email?.toLowerCase() === SUPER_ADMIN_EMAIL,
        }));
        return json({ members });
      }

      case "create": {
        const { email, full_name, password, role, screen_permissions } = body;
        if (!email || !full_name || !password || !role)
          return json({ error: "email, full_name, password, role required" }, 400);
        if (String(password).length < 8)
          return json({ error: "Password must be at least 8 characters" }, 400);
        if (role === "super_admin")
          return json({ error: "Cannot assign super_admin role" }, 400);

        const { data: created, error: cErr } = await admin.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name },
        });
        if (cErr || !created.user) return json({ error: cErr?.message ?? "Create failed" }, 400);
        const newUserId = created.user.id;

        await admin
          .from("profiles")
          .upsert(
            {
              id: newUserId,
              email,
              full_name,
              first_login: true,
              is_active: true,
              screen_permissions: screen_permissions ?? [],
              created_by: callerId,
            },
            { onConflict: "id" }
          );

        await admin.from("user_roles").insert({ user_id: newUserId, role });

        return json({ ok: true, user_id: newUserId });
      }

      case "update": {
        const { user_id, full_name, role, screen_permissions } = body;
        if (!user_id) return json({ error: "user_id required" }, 400);

        // Block edits to super admin
        const { data: target } = await admin
          .from("profiles")
          .select("email")
          .eq("id", user_id)
          .maybeSingle();
        if (target?.email?.toLowerCase() === SUPER_ADMIN_EMAIL)
          return json({ error: "Cannot modify super admin" }, 400);

        const patch: Record<string, unknown> = {};
        if (full_name !== undefined) patch.full_name = full_name;
        if (screen_permissions !== undefined) patch.screen_permissions = screen_permissions;
        if (Object.keys(patch).length) {
          const { error: upErr } = await admin.from("profiles").update(patch).eq("id", user_id);
          if (upErr) throw upErr;
        }

        if (role) {
          if (role === "super_admin")
            return json({ error: "Cannot assign super_admin role" }, 400);
          await admin.from("user_roles").delete().eq("user_id", user_id);
          await admin.from("user_roles").insert({ user_id, role });
        }

        return json({ ok: true });
      }

      case "reset_password": {
        const { user_id, new_password } = body;
        if (!user_id || !new_password) return json({ error: "user_id, new_password required" }, 400);
        if (String(new_password).length < 8)
          return json({ error: "Password must be at least 8 characters" }, 400);

        const { data: target } = await admin
          .from("profiles")
          .select("email")
          .eq("id", user_id)
          .maybeSingle();
        if (target?.email?.toLowerCase() === SUPER_ADMIN_EMAIL)
          return json({ error: "Use account recovery to reset super admin password" }, 400);

        const { error: pwErr } = await admin.auth.admin.updateUserById(user_id, {
          password: new_password,
        });
        if (pwErr) throw pwErr;
        await admin.from("profiles").update({ first_login: true }).eq("id", user_id);
        return json({ ok: true });
      }

      case "deactivate":
      case "activate": {
        const { user_id } = body;
        if (!user_id) return json({ error: "user_id required" }, 400);
        const { data: target } = await admin
          .from("profiles")
          .select("email")
          .eq("id", user_id)
          .maybeSingle();
        if (target?.email?.toLowerCase() === SUPER_ADMIN_EMAIL)
          return json({ error: "Cannot deactivate super admin" }, 400);

        const ban = action === "deactivate" ? "876000h" : "none";
        const { error: bErr } = await admin.auth.admin.updateUserById(user_id, {
          ban_duration: ban,
        });
        if (bErr) throw bErr;
        await admin
          .from("profiles")
          .update({ is_active: action === "activate" })
          .eq("id", user_id);
        return json({ ok: true });
      }

      case "delete": {
        const { user_id } = body;
        if (!user_id) return json({ error: "user_id required" }, 400);
        const { data: target } = await admin
          .from("profiles")
          .select("email")
          .eq("id", user_id)
          .maybeSingle();
        if (target?.email?.toLowerCase() === SUPER_ADMIN_EMAIL)
          return json({ error: "Cannot delete super admin" }, 400);

        await admin.from("user_roles").delete().eq("user_id", user_id);
        await admin.from("profiles").delete().eq("id", user_id);
        const { error: dErr } = await admin.auth.admin.deleteUser(user_id);
        if (dErr) throw dErr;
        return json({ ok: true });
      }

      default:
        return json({ error: `Unknown action: ${action}` }, 400);
    }
  } catch (e: any) {
    console.error("team-admin error", e);
    return json({ error: e?.message ?? "Internal error" }, 500);
  }
});
