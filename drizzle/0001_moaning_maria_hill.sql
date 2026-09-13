ALTER TABLE "tokens" ADD COLUMN "provider" text;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "pool_id" text;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "quote_mint" text;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "status" text;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "created_sig" text;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "graduated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "dex_pool_id" text;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "fee_key_nft" text;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "virtual_a" text;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "virtual_b" text;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "real_a" text;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "real_b" text;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "price_quote" double precision;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "price_usd" double precision;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "market_cap_usd" double precision;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "raised_quote" double precision;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "progress_bps" integer;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "volume_24h_usd" double precision;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "trades_24h" integer;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "holders" integer;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "last_trade_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "creator_fees_claimed" text;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "flagged" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "flag_reason" text;--> statement-breakpoint
CREATE INDEX "tokens_pool_id_idx" ON "tokens" USING btree ("pool_id");--> statement-breakpoint
CREATE INDEX "tokens_market_cap_idx" ON "tokens" USING btree ("market_cap_usd");--> statement-breakpoint
CREATE INDEX "tokens_volume_24h_idx" ON "tokens" USING btree ("volume_24h_usd");