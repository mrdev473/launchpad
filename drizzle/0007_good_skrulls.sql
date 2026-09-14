ALTER TABLE "tokens" ADD COLUMN "chain" text DEFAULT 'solana' NOT NULL;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "chain_id" integer;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "create_tx_hash" text;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "created_block" bigint;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "position_token_id" text;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "lock_contract" text;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "locked_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "liquidity_usd" double precision;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "pair_address" text;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "lp_fee" integer;--> statement-breakpoint
CREATE INDEX "tokens_chain_created_idx" ON "tokens" USING btree ("chain","created_at");