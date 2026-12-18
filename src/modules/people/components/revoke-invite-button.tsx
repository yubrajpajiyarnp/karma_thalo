"use client";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { revokeInvite } from "../server/actions";

export function RevokeInviteButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(async () => void (await revokeInvite(id)))}>
      Revoke
    </Button>
  );
}
