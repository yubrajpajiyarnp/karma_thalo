CREATE TABLE "doc_revision" (
	"id" text PRIMARY KEY NOT NULL,
	"doc_id" text NOT NULL,
	"version" integer NOT NULL,
	"title" text NOT NULL,
	"content" jsonb NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "whiteboard_link" (
	"board_id" text NOT NULL,
	"element_id" text NOT NULL,
	"task_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whiteboard_link_board_id_element_id_pk" PRIMARY KEY("board_id","element_id")
);
--> statement-breakpoint
ALTER TABLE "doc_revision" ADD CONSTRAINT "doc_revision_doc_id_doc_id_fk" FOREIGN KEY ("doc_id") REFERENCES "public"."doc"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doc_revision" ADD CONSTRAINT "doc_revision_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whiteboard_link" ADD CONSTRAINT "whiteboard_link_board_id_whiteboard_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."whiteboard"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whiteboard_link" ADD CONSTRAINT "whiteboard_link_task_id_task_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."task"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "doc_revision_doc" ON "doc_revision" USING btree ("doc_id","created_at");