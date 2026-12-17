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

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification },
  }),
  emailAndPassword: { enabled: true, minPasswordLength: 10 },
  socialProviders: google,
  rateLimit: { enabled: true, window: 60, max: 30 },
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
