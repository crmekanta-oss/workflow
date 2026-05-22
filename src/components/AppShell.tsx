import { ReactNode, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Package,
  Factory,
  ClipboardCheck,
  Boxes,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  X,
  Lock,
  Scissors,
  Truck,
  PackageCheck,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { ROLE_LABELS, ROLE_NAV_ACCESS } from "@/lib/roles";
import { Button } from "@/components/ui/button";
import { NotificationBell } from "@/components/NotificationBell";
import { cn } from "@/lib/utils";
import { effectiveScreens, routeToScreen, type ScreenKey } from "@/lib/screens";

interface NavItem {
  key: string;
  label: string;
  to: string;
  icon: typeof LayoutDashboard;
  available: boolean;
}

const NAV: NavItem[] = [
  { key: "dashboard", label: "Dashboard", to: "/", icon: LayoutDashboard, available: false },
  { key: "orders", label: "Orders", to: "/orders", icon: Package, available: true },
  { key: "execution_review", label: "Execution Review", to: "/execution-review", icon: ShieldCheck, available: true },
  { key: "production", label: "Production Board", to: "/production", icon: Factory, available: true },
  { key: "qc", label: "QC", to: "/qc", icon: ClipboardCheck, available: true },
  { key: "finishing", label: "Finishing & Packing", to: "/finishing", icon: Scissors, available: true },
  { key: "shipping", label: "Ready to Ship", to: "/shipping", icon: Truck, available: true },
  { key: "fulfilled_orders", label: "Fulfilled Orders", to: "/fulfilled-orders", icon: PackageCheck, available: true },
  { key: "ready_stock", label: "Ready Stock", to: "/ready-stock", icon: Boxes, available: true },
  { key: "reports", label: "Reports", to: "/reports", icon: BarChart3, available: true },
  { key: "settings", label: "Settings", to: "/settings", icon: Settings, available: true },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { workerName, user, roles, profile, isSuperAdmin, signOut } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const primaryRole = roles[0];
  const allowedKeys = primaryRole ? ROLE_NAV_ACCESS[primaryRole] : [];
  const allowedScreens: ScreenKey[] = isSuperAdmin
    ? (Object.keys({
        dashboard: 1, orders: 1, execution: 1, qc: 1, ready_stock: 1,
        fulfilled_orders: 1, reports: 1, settings: 1, team_management: 1,
      }) as ScreenKey[])
    : effectiveScreens(profile?.screen_permissions, roles);

  const items = NAV.filter((n) => {
    const screen = routeToScreen(n.to);
    if (!screen) return true;
    return isSuperAdmin || allowedScreens.includes(screen);
  });

  async function handleLogout() {
    await signOut();
    navigate("/auth", { replace: true });
  }

  
  return (
    <div className="min-h-screen flex flex-col bg-background">
      {/* Top bar */}
      <header className="sticky top-0 z-40 h-14 border-b bg-card flex items-center px-3 md:px-4 gap-3">
        <button
          className="md:hidden tap-target -ml-2 inline-flex items-center justify-center"
          onClick={() => setMobileOpen((v) => !v)}
          aria-label="Toggle menu"
        >
          {mobileOpen ? <X /> : <Menu />}
        </button>
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-md bg-primary text-primary-foreground inline-flex items-center justify-center font-bold">
            W
          </div>
          <span className="font-semibold text-primary hidden sm:inline">Workchart</span>
        </div>
        <div className="flex-1" />
        <NotificationBell />
        <div className="hidden sm:flex flex-col items-end leading-tight">
          <span className="text-sm font-medium">{workerName ?? user?.email}</span>
          {primaryRole && (
            <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
              {ROLE_LABELS[primaryRole]}
            </span>
          )}
        </div>
        <Button variant="ghost" size="icon" onClick={handleLogout} aria-label="Sign out">
          <LogOut className="h-5 w-5" />
        </Button>
      </header>

      <div className="flex-1 flex">
        {/* Sidebar — desktop */}
        <aside className="hidden md:flex w-60 flex-col bg-sidebar text-sidebar-foreground border-r border-sidebar-border">
          <nav className="flex-1 p-3 space-y-1">
            {items.map((item) => (
              <SidebarLink key={item.key} item={item} />
            ))}
            <div className="text-center text-xs text-muted-foreground/60 select-none pointer-events-none pb-2">Crafted by Jai Ganesh</div>  
                  </nav></aside>

        {/* Sidebar — mobile drawer */}
        {mobileOpen && (
          <div
            className="md:hidden fixed inset-0 z-30 bg-foreground/40"
            onClick={() => setMobileOpen(false)}
          >
            <aside
              className="absolute top-14 left-0 bottom-0 w-64 bg-sidebar text-sidebar-foreground p-3 space-y-1 overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {items.map((item) => (
                <div key={item.key} onClick={() => setMobileOpen(false)}>
                  <SidebarLink item={item} />
                </div>
              ))}
            </aside>
          </div>
        )}

        {/* Main */}
        <main className="flex-1 min-w-0 pb-16 md:pb-0">{children}</main>
      </div>

      {/* Bottom tab bar — mobile */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-card border-t flex items-stretch justify-around">
        {items.slice(0, 5).map((item) => (
          <NavLink
            key={item.key}
            to={item.to}
            end={item.to === "/"}
            className={({ isActive }) =>
              cn(
                "flex-1 tap-target flex flex-col items-center justify-center gap-0.5 text-[10px] py-2",
                isActive ? "text-primary" : "text-muted-foreground"
              )
            }
          >
            <item.icon className="h-5 w-5" />
            <span className="truncate max-w-[64px]">{item.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

function SidebarLink({ item }: { item: NavItem }) {
  const locked = !item.available;
  return (
    <NavLink
      to={item.to}
      end={item.to === "/"}
      className={({ isActive }) =>
        cn(
          "flex items-center gap-3 px-3 py-2.5 rounded-md text-sm transition-colors",
          isActive
            ? "bg-sidebar-accent text-sidebar-accent-foreground"
            : "hover:bg-sidebar-accent/60",
          locked && "opacity-60"
        )
      }
    >
      <item.icon className="h-4 w-4 shrink-0" />
      <span className="flex-1 truncate">{item.label}</span>
      {locked && <Lock className="h-3 w-3" />}
    </NavLink>
  );
}
