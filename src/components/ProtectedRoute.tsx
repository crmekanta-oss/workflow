import { ReactNode, useEffect, useRef } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { AppRole } from "@/lib/roles";
import { effectiveScreens, routeToScreen } from "@/lib/screens";

export function ProtectedRoute({
  children,
  requireRole,
}: {
  children: ReactNode;
  requireRole?: AppRole;
}) {
  const { session, loading, roles, profile, isSuperAdmin } = useAuth();
  const location = useLocation();
  const deniedShown = useRef<string | null>(null);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (!session) return <Navigate to="/auth" replace />;

  // Force password change on first login (super admin exempt)
  if (
    profile?.first_login &&
    !isSuperAdmin &&
    location.pathname !== "/set-password"
  ) {
    return <Navigate to="/set-password" replace />;
  }

  // Role-gated routes
  if (requireRole && !isSuperAdmin && !roles.includes(requireRole)) {
    return <Navigate to="/" replace />;
  }

  // Screen-permission gate (skip super admin and the set-password route)
  if (!isSuperAdmin && location.pathname !== "/set-password") {
    const screen = routeToScreen(location.pathname);
    if (screen) {
      const allowed = effectiveScreens(profile?.screen_permissions, roles);
      if (!allowed.includes(screen)) {
        if (deniedShown.current !== location.pathname) {
          deniedShown.current = location.pathname;
          // defer toast to next tick so it shows after navigation
          setTimeout(() => toast.error("Access denied"), 0);
        }
        if (location.pathname !== "/") return <Navigate to="/" replace />;
      }
    }
  }

  return <>{children}</>;
}
