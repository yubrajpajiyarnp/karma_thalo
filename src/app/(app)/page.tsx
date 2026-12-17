import type { Metadata } from "next";
import { Dashboard } from "@/modules/dashboard/components/dashboard";
import { getDashboard } from "@/modules/dashboard/server/queries";
import { getCurrentMember } from "@/server/session";

export const metadata: Metadata = { title: "Home" };

export default async function HomePage() {
  const me = await getCurrentMember();
  const now = new Date();
  const data = await getDashboard(me, now);
  return <Dashboard data={data} firstName={me.name.split(" ")[0]!} now={now} />;
}
