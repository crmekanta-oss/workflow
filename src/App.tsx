import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { AppShell } from "@/components/AppShell";


import Auth from "@/pages/Auth";
import Dashboard from "@/pages/Dashboard";
import Orders from "@/pages/Orders";
import Production from "@/pages/Production";
import QC from "@/pages/QC";
import Finishing from "@/pages/Finishing";
import Shipping from "@/pages/Shipping";
import FulfilledOrders from "@/pages/FulfilledOrders";
import Scan from "@/pages/Scan";
import NotFound from "@/pages/NotFound";
import ReadyStock from "@/pages/ReadyStock";
import ReadyStockUnitDetail from "@/pages/ReadyStockUnitDetail";
import Reports from "@/pages/Reports";
import SlaBreach from "@/pages/SlaBreach";
import Settings from "@/pages/settings/Settings";
import Vendors from "@/pages/settings/Vendors";
import Styles from "@/pages/settings/Styles";
import Workers from "@/pages/settings/Workers";
import Partners from "@/pages/settings/Partners";
import System from "@/pages/settings/System";
import Carriers from "@/pages/settings/Carriers";
import SubCategories from "@/pages/settings/SubCategories";
import Team from "@/pages/settings/Team";
import ProductMappings from "@/pages/settings/ProductMappings";
import FixUnmappedOrders from "@/pages/settings/FixUnmappedOrders";
import ExecutionReview from "@/pages/ExecutionReview";
import Migrate from "@/pages/Migrate";
import SetPassword from "@/pages/SetPassword";

const queryClient = new QueryClient();

const Shell = ({ children }: { children: React.ReactNode }) => (
  <ProtectedRoute>
    <AppShell>{children}</AppShell>
  </ProtectedRoute>
);

const AdminShell = ({ children }: { children: React.ReactNode }) => (
  <ProtectedRoute requireRole="admin">
    <AppShell>{children}</AppShell>
  </ProtectedRoute>
);

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/auth" element={<Auth />} />
            <Route path="/set-password" element={<ProtectedRoute><SetPassword /></ProtectedRoute>} />
            <Route path="/scan/:orderNo" element={<Scan />} />
            <Route path="/" element={<Shell><Dashboard /></Shell>} />
            <Route path="/orders" element={<Shell><Orders /></Shell>} />
            <Route path="/execution-review" element={<AdminShell><ExecutionReview /></AdminShell>} />
            <Route path="/production" element={<Shell><Production /></Shell>} />
            <Route
              path="/qc"
              element={<Shell><QC /></Shell>}
            />
            <Route
              path="/finishing"
              element={<Shell><Finishing /></Shell>}
            />
            <Route
              path="/shipping"
              element={<Shell><Shipping /></Shell>}
            />
            <Route path="/ready-stock" element={<Shell><ReadyStock /></Shell>} />
            <Route path="/ready-stock/unit/:code" element={<Shell><ReadyStockUnitDetail /></Shell>} />
            <Route path="/fulfilled-orders" element={<Shell><FulfilledOrders /></Shell>} />
            <Route path="/reports" element={<AdminShell><Reports /></AdminShell>} />
            <Route path="/sla-breach" element={<AdminShell><SlaBreach /></AdminShell>} />
            <Route path="/settings" element={<AdminShell><Settings /></AdminShell>} />
            <Route path="/settings/vendors" element={<AdminShell><Vendors /></AdminShell>} />
            <Route path="/settings/styles" element={<AdminShell><Styles /></AdminShell>} />
            <Route path="/settings/workers" element={<AdminShell><Workers /></AdminShell>} />
            <Route path="/settings/partners" element={<AdminShell><Partners /></AdminShell>} />
            <Route path="/settings/system" element={<AdminShell><System /></AdminShell>} />
            <Route path="/settings/carriers" element={<AdminShell><Carriers /></AdminShell>} />
            <Route path="/settings/sub-categories" element={<AdminShell><SubCategories /></AdminShell>} />
            <Route path="/settings/team" element={<Shell><Team /></Shell>} />
            <Route path="/settings/product-mappings" element={<AdminShell><ProductMappings /></AdminShell>} />
            <Route path="/settings/fix-unmapped" element={<AdminShell><FixUnmappedOrders /></AdminShell>} />
            <Route path="/migrate" element={<AdminShell><Migrate /></AdminShell>} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
          {/* Crafted by Jai Ganesh */}
      <div style={{position:'fixed',bottom:'8px',right:'12px',fontSize:'11px',color:'#9ca3af',background:'transparent',zIndex:9999,pointerEvents:'none',userSelect:'none',fontFamily:'system-ui,sans-serif',fontWeight:500}}>
        Crafted by Jai Ganesh
      </div>
  </QueryClientProvider>
);

export default App;
