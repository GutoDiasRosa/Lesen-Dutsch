CREATE TYPE "public"."level" AS ENUM('A1', 'A2', 'B1', 'B2', 'C1');--> statement-breakpoint
CREATE TYPE "public"."vocab_status" AS ENUM('learning', 'known');--> statement-breakpoint
CREATE TABLE "dictation_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"text_id" uuid NOT NULL,
	"round_id" uuid NOT NULL,
	"sentence_index" smallint NOT NULL,
	"answer" text DEFAULT '' NOT NULL,
	"accuracy" smallint NOT NULL,
	"revealed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dictation_accuracy_check" CHECK ("dictation_attempts"."accuracy" BETWEEN 0 AND 100)
);
--> statement-breakpoint
CREATE TABLE "questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"text_id" uuid NOT NULL,
	"question" text NOT NULL,
	"question_pt" text DEFAULT '' NOT NULL,
	"options" jsonb NOT NULL,
	"answer" smallint NOT NULL,
	"explain_de" text DEFAULT '' NOT NULL,
	"explain_pt" text DEFAULT '' NOT NULL,
	"picked" smallint,
	"answered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "questions_answer_check" CHECK ("questions"."answer" >= 0),
	CONSTRAINT "questions_picked_check" CHECK ("questions"."picked" IS NULL OR "questions"."picked" >= 0)
);
--> statement-breakpoint
CREATE TABLE "texts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"level" "level" NOT NULL,
	"topic" text,
	"title" text NOT NULL,
	"title_pt" text DEFAULT '' NOT NULL,
	"sentences" jsonb NOT NULL,
	"is_sample" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vocabulary" (
	"user_id" uuid NOT NULL,
	"lemma_key" text NOT NULL,
	"lemma" text NOT NULL,
	"gloss" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"status" "vocab_status" NOT NULL,
	"context_de" text,
	"context_pt" text,
	"context_word" text,
	"step" smallint,
	"due_on" date,
	"reps" integer DEFAULT 0 NOT NULL,
	"lapses" integer DEFAULT 0 NOT NULL,
	"marked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vocabulary_user_id_lemma_key_pk" PRIMARY KEY("user_id","lemma_key"),
	CONSTRAINT "vocabulary_lemma_key_lower" CHECK ("vocabulary"."lemma_key" = lower("vocabulary"."lemma_key"))
);
--> statement-breakpoint
ALTER TABLE "dictation_attempts" ADD CONSTRAINT "dictation_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dictation_attempts" ADD CONSTRAINT "dictation_attempts_text_id_texts_id_fk" FOREIGN KEY ("text_id") REFERENCES "public"."texts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_text_id_texts_id_fk" FOREIGN KEY ("text_id") REFERENCES "public"."texts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "texts" ADD CONSTRAINT "texts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vocabulary" ADD CONSTRAINT "vocabulary_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dictation_round_sentence_uq" ON "dictation_attempts" USING btree ("round_id","sentence_index");--> statement-breakpoint
CREATE INDEX "dictation_user_text_idx" ON "dictation_attempts" USING btree ("user_id","text_id");--> statement-breakpoint
CREATE INDEX "questions_text_idx" ON "questions" USING btree ("text_id","created_at");--> statement-breakpoint
CREATE INDEX "questions_user_created_idx" ON "questions" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "texts_user_created_idx" ON "texts" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "texts_one_sample_per_user" ON "texts" USING btree ("user_id") WHERE "texts"."is_sample";--> statement-breakpoint
CREATE INDEX "vocabulary_user_status_due_idx" ON "vocabulary" USING btree ("user_id","status","due_on");