CREATE TABLE "game_session_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"type" text NOT NULL,
	"actor_user_id" uuid,
	"actor_display_name" text NOT NULL,
	"command_id" uuid,
	"audience" jsonb NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "game_session_events_session_seq_unique" UNIQUE("session_id","seq"),
	CONSTRAINT "game_session_events_seq_positive" CHECK ("game_session_events"."seq" >= 1)
);
--> statement-breakpoint
CREATE TABLE "game_session_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"kind" text NOT NULL,
	"state_version" integer DEFAULT 1 NOT NULL,
	"state" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "game_session_snapshots_session_seq_unique" UNIQUE("session_id","seq"),
	CONSTRAINT "game_session_snapshots_seq_non_negative" CHECK ("game_session_snapshots"."seq" >= 0),
	CONSTRAINT "game_session_snapshots_kind_valid" CHECK ("game_session_snapshots"."kind" in ('opening', 'checkpoint', 'closing')),
	CONSTRAINT "game_session_snapshots_state_version_positive" CHECK ("game_session_snapshots"."state_version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "game_sessions" ADD COLUMN "started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "game_sessions" ADD COLUMN "paused_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "game_sessions" ADD COLUMN "completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "game_sessions" ADD COLUMN "last_seq" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "game_session_events" ADD CONSTRAINT "game_session_events_session_id_game_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."game_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_session_events" ADD CONSTRAINT "game_session_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_session_snapshots" ADD CONSTRAINT "game_session_snapshots_session_id_game_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."game_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "game_session_events_command_id_unique" ON "game_session_events" USING btree ("session_id","command_id") WHERE "game_session_events"."command_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "game_session_snapshots_one_opening_idx" ON "game_session_snapshots" USING btree ("session_id") WHERE "game_session_snapshots"."kind" = 'opening';--> statement-breakpoint
CREATE UNIQUE INDEX "game_sessions_one_open_idx" ON "game_sessions" USING btree ("campaign_id") WHERE "game_sessions"."status" in ('prepared', 'live', 'paused');--> statement-breakpoint
CREATE INDEX "game_sessions_live_idx" ON "game_sessions" USING btree ("id") WHERE "game_sessions"."status" = 'live';--> statement-breakpoint
ALTER TABLE "game_sessions" ADD CONSTRAINT "game_sessions_last_seq_non_negative" CHECK ("game_sessions"."last_seq" >= 0);