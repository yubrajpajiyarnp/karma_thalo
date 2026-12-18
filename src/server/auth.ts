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
    enabled: true,
    window: 60,
    max: 30,
    // Production keeps Better Auth's strict default for sign-in (3 per 10 s). Locally the e2e suite signs in
    // as several people back to back, so development allows a little more.
    customRules: process.env.NODE_ENV === "production" ? {} : { "/sign-in/email": { window: 60, max: 200 } },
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
