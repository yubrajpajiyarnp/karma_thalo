import { redirect } from "next/navigation";
import { getOpenIncidents } from "@/modules/incidents/server/queries";
import { requirePagePermission } from "@/server/session";

export default async function ChatIndex() {
  const me = await requirePagePermission("chat:use");
  const open = await getOpenIncidents(me);
  redirect(open.length ? "/chat/incident-room" : "/chat/general");
}
