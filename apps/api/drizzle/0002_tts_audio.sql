CREATE TABLE "tts_audio" (
	"key" text PRIMARY KEY NOT NULL,
	"voice" text NOT NULL,
	"text" text NOT NULL,
	"audio" "bytea" NOT NULL,
	"chars" integer NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tts_audio" ADD CONSTRAINT "tts_audio_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tts_audio_user_created_idx" ON "tts_audio" USING btree ("user_id","created_at");