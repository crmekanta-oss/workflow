import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { AppRole } from "@/lib/roles";

const SUPER_ADMIN_EMAIL = "its.jai078@gmail.com";

export interface ProfileRow {
  id: string;
  email: string | null;
  full_name: string | null;
  first_login: boolean;
  is_active: boolean;
  last_login_at: string | null;
  screen_permissions: string[];
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  roles: AppRole[];
  workerName: string | null;
  profile: ProfileRow | null;
  loading: boolean;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  isAdmin: boolean;
  isSuperAdmin: boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [workerName, setWorkerName] = useState<string | null>(null);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event, sess) => {
      setSession(sess);
      setUser(sess?.user ?? null);
      if (sess?.user) {
        setTimeout(() => loadProfile(sess.user.id), 0);
        if (event === "SIGNED_IN") {
          // fire-and-forget last_login update
          setTimeout(() => {
            supabase
              .from("profiles")
              .update({ last_login_at: new Date().toISOString() })
              .eq("id", sess.user.id)
              .then(() => {});
          }, 0);
        }
      } else {
        setProfileLoading(false);
        setRoles([]);
        setWorkerName(null);
        setProfile(null);
      }
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        loadProfile(session.user.id).finally(() => setLoading(false));
      } else {
        setLoading(false);
      }
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  // Live-refresh this user's profile + roles when super admin edits them
  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase
      .channel(`profile-self-${user.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles", filter: `id=eq.${user.id}` },
        () => loadProfile(user.id)
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "user_roles", filter: `user_id=eq.${user.id}` },
        () => loadProfile(user.id)
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id]);

  async function loadProfile(userId: string) {
    setProfileLoading(true);
    const [rolesRes, workerRes, profileRes] = await Promise.all([
      supabase.from("user_roles").select("role").eq("user_id", userId),
      supabase.from("workers").select("name").eq("user_id", userId).maybeSingle(),
      supabase
        .from("profiles")
        .select("id,email,full_name,first_login,is_active,last_login_at,screen_permissions")
        .eq("id", userId)
        .maybeSingle(),
    ]);
    setRoles((rolesRes.data ?? []).map((r) => r.role as AppRole));
    setWorkerName(workerRes.data?.name ?? null);
    const p = profileRes.data as any;
    setProfile(
      p
        ? {
            id: p.id,
            email: p.email,
            full_name: p.full_name,
            first_login: !!p.first_login,
            is_active: p.is_active !== false,
            last_login_at: p.last_login_at,
            screen_permissions: Array.isArray(p.screen_permissions) ? p.screen_permissions : [],
          }
        : null
    );
    setProfileLoading(false);
  }

  async function refreshProfile() {
    if (user?.id) await loadProfile(user.id);
  }

  async function signOut() {
    await supabase.auth.signOut();
  }

  const isSuperAdmin =
    roles.includes("super_admin" as AppRole) ||
    user?.email?.toLowerCase() === SUPER_ADMIN_EMAIL;

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        roles,
        workerName,
        profile,
        loading: loading || profileLoading,
        signOut,
        refreshProfile,
        isAdmin: roles.includes("admin") || isSuperAdmin,
        isSuperAdmin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
