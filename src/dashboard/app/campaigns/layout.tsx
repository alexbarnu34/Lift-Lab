import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { Sidebar } from "@/components/Sidebar";
import { getSessionUser } from "@/lib/auth";

export default async function CampaignsLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return (
    <div className="app">
      <Sidebar user={user} />
      <main className="main" id="top">{children}</main>
    </div>
  );
}
