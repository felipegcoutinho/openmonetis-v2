CREATE TYPE "public"."budget_bucket" AS ENUM('needs', 'wants', 'savings');--> statement-breakpoint
CREATE TABLE "budget_rule_settings" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"needs_percentage" integer DEFAULT 50 NOT NULL,
	"wants_percentage" integer DEFAULT 30 NOT NULL,
	"savings_percentage" integer DEFAULT 20 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "budget_rule_settings_needs_range_check" CHECK ("budget_rule_settings"."needs_percentage" BETWEEN 0 AND 100),
	CONSTRAINT "budget_rule_settings_wants_range_check" CHECK ("budget_rule_settings"."wants_percentage" BETWEEN 0 AND 100),
	CONSTRAINT "budget_rule_settings_savings_range_check" CHECK ("budget_rule_settings"."savings_percentage" BETWEEN 0 AND 100),
	CONSTRAINT "budget_rule_settings_sum_check" CHECK ("budget_rule_settings"."needs_percentage" + "budget_rule_settings"."wants_percentage" + "budget_rule_settings"."savings_percentage" = 100)
);
--> statement-breakpoint
ALTER TABLE "recurring_transaction_rules" ADD COLUMN "budget_bucket" "budget_bucket";--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "budget_bucket" "budget_bucket";--> statement-breakpoint
ALTER TABLE "budget_rule_settings" ADD CONSTRAINT "budget_rule_settings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;