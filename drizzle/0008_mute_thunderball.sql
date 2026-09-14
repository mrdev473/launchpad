ALTER TABLE "launches" ADD COLUMN "quote_mint" text;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "quote_decimals" integer;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "quote_symbol" text;