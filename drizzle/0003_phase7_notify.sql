ALTER TABLE "notification_preference" ADD COLUMN "last_digest_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "automation" ADD COLUMN "last_run_at" timestamp with time zone;