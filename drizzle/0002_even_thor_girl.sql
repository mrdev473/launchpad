CREATE TABLE "launches" (
	"id" text PRIMARY KEY NOT NULL,
	"network" text NOT NULL,
	"creator" text NOT NULL,
	"name" text NOT NULL,
	"symbol" text NOT NULL,
	"uri" text NOT NULL,
	"image" text NOT NULL,
	"description" text,
	"website" text,
	"twitter" text,
	"telegram" text,
	"first_buy_lamports" bigint NOT NULL,
	"cost_lamports" bigint NOT NULL,
	"status" text DEFAULT 'awaiting_payment' NOT NULL,
	"payment_sig" text,
	"mint" text,
	"pool_id" text,
	"create_sig" text,
	"transfer_sig" text,
	"refund_sig" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "launches_payment_sig_unique" UNIQUE("payment_sig")
);
--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "onchain_creator" text;--> statement-breakpoint
CREATE INDEX "launches_creator_idx" ON "launches" USING btree ("creator");--> statement-breakpoint
CREATE INDEX "launches_status_idx" ON "launches" USING btree ("status");