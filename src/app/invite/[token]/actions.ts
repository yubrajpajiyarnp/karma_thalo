"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { auth } from "@/server/auth";
import { acceptInvite, findOpenInvite } from "@/server/invites";

const Input = z.object({
  token: z.string().min(16),
  name: z.string().trim().min(2).max(80),
  password: z.string().min(10).max(128),
});

export async function acceptInviteAction(form: FormData) {
  const parsed = Input.safeParse(Object.fromEntries(form));
  const token = String(form.get("token") ?? "");
  if (!parsed.success)
    redirect(`/invite/${encodeURIComponent(token)}?error=${encodeURIComponent("Check your name and a 10+ character password.")}`);

  const inv = await findOpenInvite(parsed.data.token);
  if (!inv) redirect(`/invite/${encodeURIComponent(token)}`);

  let userId: string;
  try {
    // Creates the account and signs in (nextCookies plugin sets the session cookie).
    const res = await auth.api.signUpEmail({
      body: { email: inv.email, name: parsed.data.name, password: parsed.data.password },
      headers: await headers(),
    });
    userId = res.user.id;
  } catch (e) {
    // Say what actually went wrong: this used to report "account exists" for every failure,
    // including a refused origin on phones, so a working invite link looked broken.
    const err = e as { body?: { code?: string; message?: string }; message?: string };
    const code = err.body?.code ?? "";
    console.error("[invite] sign-up failed:", code || err.message);
    const msg =
      code === "USER_ALREADY_EXISTS" || code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"
        ? "An account with this email already exists. Sign in first, then open the invite again."
        : code === "PASSWORD_TOO_SHORT" || code === "PASSWORD_TOO_LONG"
          ? "Choose a password of 10 to 128 characters."
          : `We couldn't create your account (${err.body?.message ?? err.message ?? "unknown error"}). Try again, or ask your admin for a new link.`;
    redirect(`/invite/${encodeURIComponent(token)}?error=${encodeURIComponent(msg)}`);
  }
  await acceptInvite(inv, userId);
  redirect("/onboarding");
}
