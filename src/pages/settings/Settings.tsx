import { Link } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ComingSoon";
import { Building2, Shirt, UserCog, Handshake, SlidersHorizontal, Truck, Layers, ShieldCheck, Link2, Wrench } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

const SECTIONS = [
  { to: "/settings/vendors", title: "Vendors", desc: "Sales channels & SLAs", icon: Building2 },
  { to: "/settings/styles", title: "Styles", desc: "Catalog, BOM, QC checklist, measurements", icon: Shirt },
  { to: "/settings/sub-categories", title: "Sub-Categories", desc: "Variant templates with QC checklist & tailor price", icon: Layers },
  { to: "/settings/product-mappings", title: "Product Name Mappings", desc: "Raw vendor product names → internal styles", icon: Link2 },
  { to: "/settings/fix-unmapped", title: "Fix Unmapped Orders", desc: "Assign styles to orders missing a match", icon: Wrench },
  { to: "/settings/workers", title: "Workers", desc: "Staff & login accounts", icon: UserCog },
  { to: "/settings/partners", title: "Outsource & Partners", desc: "Vendors & buy-sell", icon: Handshake },
  { to: "/settings/carriers", title: "Shipping Carriers", desc: "Carriers, default POD, tracking URLs", icon: Truck },
  { to: "/settings/system", title: "System Settings", desc: "SLA thresholds, defaults", icon: SlidersHorizontal },
];

export default function Settings() {
  const { isSuperAdmin } = useAuth();
  const sections = isSuperAdmin
    ? [
        ...SECTIONS,
        { to: "/settings/team", title: "Team Management", desc: "Add team members, set roles & screen access", icon: ShieldCheck },
      ]
    : SECTIONS;

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto">
      <PageHeader title="Settings & Master Data" description="Admin-only configuration" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {sections.map((s) => (
          <Link key={s.to} to={s.to}>
            <Card className="p-5 hover:shadow-[var(--shadow-elevated)] transition-shadow h-full">
              <div className="w-10 h-10 rounded-md bg-primary/10 text-primary flex items-center justify-center mb-3">
                <s.icon className="h-5 w-5" />
              </div>
              <h3 className="font-semibold">{s.title}</h3>
              <p className="text-sm text-muted-foreground mt-0.5">{s.desc}</p>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
