import type { ReactNode } from "react";
import { Sidebar } from "@/components/Sidebar";

// TODO(Job1): redirect to /login when there is no session.
export default function CampaignsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="shell">
      <Sidebar />
      <main>{children}</main>
    </div>
  );
}
