import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins/magic-link";
import { db, schema } from "./db";
import { sendEmail } from "./email";

const google =
  process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    ? { google: { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET } }
    : undefined;

export const googleEnabled = Boolean(google);

/**
 * Origins allowed to sign in: the address the site was opened on, whatever it is. Better Auth
 * only trusts BETTER_AUTH_URL by default, so the same correct email and password were refused
 * ("Invalid origin") from a phone that opened the site by the computer's network address, from
 * www vs. no-www, or from a second domain. Trusting the request's own host still blocks other
 * websites from posting sign-ins (their Origin never matches our Host): that's the CSRF check.
 * TRUSTED_ORIGINS (comma separated) adds more, e.g. a separate front-end domain.
 */
export function sameSiteOrigins(request?: Request) {
  const extra = (process.env.TRUSTED_ORIGINS ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  if (!request) return extra;
  const hosts = [request.headers.get("host"), request.headers.get("x-forwarded-host")?.split(",")[0]?.trim()].filter((h): h is string => !!h);
  // Behind cPanel / a proxy, Node may see http while the browser used https: allow both.
  return [...extra, ...hosts.flatMap((h) => [`https://${h}`, `http://${h}`])];
}

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification },
  }),
  // The session is checked from a signed cookie for up to a minute instead of a database read on
  // every request. A signed-out or revoked session can live on for at most that minute; access
  // itself (active membership, role) is still read from the database on every request.
  session: { cookieCache: { enabled: true, maxAge: 60 } },
  trustedOrigins: sameSiteOrigins,
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      if (process.env.NODE_ENV !== "production") console.info(`[auth] password reset link: ${url}`);
      await sendEmail({
        to: user.email,
        subject: "Reset your कर्म थलो password",
        text: `Hi ${user.name.split(" ")[0]},\n\nSomeone (hopefully you) asked to reset your कर्म थलो password. Choose a new one here:\n${url}\n\nThe link works for one hour. If you didn't ask for this, ignore this email: your password stays the same.`,
      });
    },
  },
  socialProviders: google,
  rateLimit: {
    // AUTH_RATE_LIMIT=off is for the e2e tests in CI only: they sign in dozens of times from one address
    // against a production build.
    enabled: process.env.AUTH_RATE_LIMIT !== "off",
    window: 60,
    max: 30,
    // Production keeps Better Auth's strict default for sign-in (3 per 10 s per visitor). Locally the e2e
    // suite signs in as several people back to back, so development allows a little more.
    customRules: process.env.NODE_ENV === "production" ? {} : { "/sign-in/email": { window: 60, max: 200 } },
  },
  advanced: {
    // Limits are per visitor, so the visitor's address must be found. Behind Cloudflare and LiteSpeed,
    // x-forwarded-for holds two addresses, which Better Auth won't guess between; it then put every
    // visitor in ONE shared bucket, and three sign-ins in 10 s locked the whole studio out.
    // Cloudflare's cf-connecting-ip (and nginx's x-real-ip) hold just the visitor.
    ipAddress: { ipAddressHeaders: ["cf-connecting-ip", "x-real-ip", "x-forwarded-for"] },
  },
  plugins: [
    magicLink({
      // Only people who already have an account or a valid invite may sign in this way.
      disableSignUp: true,
      sendMagicLink: async ({ email, url }) => {
        if (process.env.NODE_ENV !== "production") console.info(`[auth] magic link: ${url}`);
        await sendEmail({
          to: email,
          subject: "Your कर्म थलो sign-in link",
          text: `Sign in to कर्म थलो: ${url}\n\nThis link expires in 5 minutes.`,
        });
      },
    }),
    nextCookies(), // must be last
  ],
});
