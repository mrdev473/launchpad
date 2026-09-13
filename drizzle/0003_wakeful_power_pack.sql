CREATE TABLE "fee_claims" (
	"id" text PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"network" text NOT NULL,
	"wallet" text NOT NULL,
	"quote_mint" text NOT NULL,
	"amount" bigint NOT NULL,
	"amount_usd" double precision,
	"signature" text NOT NULL,
	"claimed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fee_claims_signature_unique" UNIQUE("signature")
);
--> statement-breakpoint
CREATE TABLE "job_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"job" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"ok" boolean,
	"error" text,
	"stats" text
);
--> statement-breakpoint
CREATE TABLE "treasury_transfers" (
	"id" text PRIMARY KEY NOT NULL,
	"network" text NOT NULL,
	"from_wallet" text NOT NULL,
	"to_wallet" text NOT NULL,
	"mint" text NOT NULL,
	"amount" bigint NOT NULL,
	"amount_usd" double precision,
	"signature" text NOT NULL,
	"purpose" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "treasury_transfers_signature_unique" UNIQUE("signature")
);
--> statement-breakpoint
CREATE INDEX "fee_claims_claimed_at_idx" ON "fee_claims" USING btree ("claimed_at");--> statement-breakpoint
CREATE INDEX "fee_claims_source_idx" ON "fee_claims" USING btree ("source");--> statement-breakpoint
CREATE INDEX "job_runs_job_started_idx" ON "job_runs" USING btree ("job","started_at");--> statement-breakpoint
CREATE INDEX "treasury_transfers_created_at_idx" ON "treasury_transfers" USING btree ("created_at");