// Runs once when the Next.js server starts. Checks the mail login so a wrong App Password or a
// blocked port shows up in the server log at boot, not when the first invite silently fails.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { verifyMailOnStart } = await import("./server/mailer");
  void verifyMailOnStart();
}
