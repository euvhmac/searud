CREATE TABLE "campaign_invite_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"code" text NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campaign_invite_links_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "campaign_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"invited_by_user_id" uuid NOT NULL,
	"email" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"responded_at" timestamp with time zone,
	CONSTRAINT "campaign_invites_email_lowercase" CHECK ("campaign_invites"."email" = lower("campaign_invites"."email")),
	CONSTRAINT "campaign_invites_status_valid" CHECK ("campaign_invites"."status" in ('pending', 'accepted', 'declined', 'revoked'))
);
--> statement-breakpoint
CREATE TABLE "campaign_members" (
	"campaign_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone,
	CONSTRAINT "campaign_members_campaign_id_user_id_pk" PRIMARY KEY("campaign_id","user_id"),
	CONSTRAINT "campaign_members_role_valid" CHECK ("campaign_members"."role" in ('gm', 'player')),
	CONSTRAINT "campaign_members_status_valid" CHECK ("campaign_members"."status" in ('active', 'left'))
);
--> statement-breakpoint
CREATE TABLE "campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"ruleset" text NOT NULL,
	"ruleset_settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"ruleset_locked" boolean DEFAULT false NOT NULL,
	"gm_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campaigns_name_length" CHECK (char_length("campaigns"."name") between 2 and 80),
	CONSTRAINT "campaigns_ruleset_valid" CHECK ("campaigns"."ruleset" in ('sotdl', 'free'))
);
--> statement-breakpoint
CREATE TABLE "game_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'prepared' NOT NULL,
	"scheduled_for" timestamp with time zone,
	"entry_opened_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "game_sessions_campaign_number_unique" UNIQUE("campaign_id","number"),
	CONSTRAINT "game_sessions_number_positive" CHECK ("game_sessions"."number" >= 1),
	CONSTRAINT "game_sessions_status_valid" CHECK ("game_sessions"."status" in ('prepared', 'live', 'paused', 'completed'))
);
--> statement-breakpoint
CREATE TABLE "user_preferences" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"master_volume" integer DEFAULT 80 NOT NULL,
	"sfx_volume" integer DEFAULT 80 NOT NULL,
	"music_volume" integer DEFAULT 60 NOT NULL,
	"muted" boolean DEFAULT false NOT NULL,
	"graphics_quality" text DEFAULT 'high' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_preferences_master_volume_range" CHECK ("user_preferences"."master_volume" between 0 and 100),
	CONSTRAINT "user_preferences_sfx_volume_range" CHECK ("user_preferences"."sfx_volume" between 0 and 100),
	CONSTRAINT "user_preferences_music_volume_range" CHECK ("user_preferences"."music_volume" between 0 and 100),
	CONSTRAINT "user_preferences_graphics_quality_valid" CHECK ("user_preferences"."graphics_quality" in ('low', 'medium', 'high'))
);
--> statement-breakpoint
ALTER TABLE "campaign_invite_links" ADD CONSTRAINT "campaign_invite_links_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_invite_links" ADD CONSTRAINT "campaign_invite_links_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_invites" ADD CONSTRAINT "campaign_invites_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_invites" ADD CONSTRAINT "campaign_invites_invited_by_user_id_users_id_fk" FOREIGN KEY ("invited_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_members" ADD CONSTRAINT "campaign_members_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_members" ADD CONSTRAINT "campaign_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_gm_user_id_users_id_fk" FOREIGN KEY ("gm_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_sessions" ADD CONSTRAINT "game_sessions_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "campaign_invite_links_campaign_revoked_idx" ON "campaign_invite_links" USING btree ("campaign_id","revoked_at");--> statement-breakpoint
CREATE UNIQUE INDEX "campaign_invite_links_one_active_idx" ON "campaign_invite_links" USING btree ("campaign_id") WHERE "campaign_invite_links"."revoked_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "campaign_invites_pending_unique" ON "campaign_invites" USING btree ("campaign_id","email") WHERE "campaign_invites"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "campaign_invites_email_status_idx" ON "campaign_invites" USING btree ("email","status");--> statement-breakpoint
CREATE INDEX "campaign_members_user_status_idx" ON "campaign_members" USING btree ("user_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "game_sessions_one_prepared_idx" ON "game_sessions" USING btree ("campaign_id") WHERE "game_sessions"."status" = 'prepared';