CREATE TABLE "creator_balances" (
	"creator" text PRIMARY KEY NOT NULL,
	"accrued" bigint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "creator_payouts" (
	"id" text PRIMARY KEY NOT NULL,
	"network" text NOT NULL,
	"creator" text NOT NULL,
	"mint" text NOT NULL,
	"amount" bigint NOT NULL,
	"amount_usd" double precision,
	"signature" text NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "job_state" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "creator_payouts_creator_idx" ON "creator_payouts" USING btree ("creator");--> statement-breakpoint
CREATE INDEX "creator_payouts_mint_idx" ON "creator_payouts" USING btree ("mint");