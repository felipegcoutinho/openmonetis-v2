CREATE TYPE "public"."debt_entry_kind" AS ENUM('balanceUpdate', 'payment', 'agreement');--> statement-breakpoint
ALTER TYPE "public"."transaction_origin" ADD VALUE 'debtPayment';--> statement-breakpoint
ALTER TYPE "public"."transaction_origin" ADD VALUE 'recordedDebtPayment';--> statement-breakpoint
CREATE TABLE "debt_agreements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"debt_id" uuid NOT NULL,
	"total_amount" numeric(12, 2) NOT NULL,
	"installment_count" integer NOT NULL,
	"first_due_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "debt_agreements_total_positive_check" CHECK ("debt_agreements"."total_amount" > 0),
	CONSTRAINT "debt_agreements_installment_count_check" CHECK ("debt_agreements"."installment_count" BETWEEN 1 AND 120)
);
--> statement-breakpoint
CREATE TABLE "debt_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"debt_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"kind" "debt_entry_kind" NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"entry_date" date NOT NULL,
	"installment_number" integer,
	"transaction_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "debt_entries_amount_nonzero_check" CHECK ("debt_entries"."amount" <> 0),
	CONSTRAINT "debt_entries_payment_check" CHECK (("debt_entries"."kind" = 'payment' AND "debt_entries"."amount" < 0 AND "debt_entries"."transaction_id" IS NOT NULL) OR ("debt_entries"."kind" <> 'payment' AND "debt_entries"."transaction_id" IS NULL AND "debt_entries"."installment_number" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "debts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"original_amount" numeric(12, 2) NOT NULL,
	"original_due_date" date NOT NULL,
	"recorded_as_expense" boolean NOT NULL,
	"payment_category_id" uuid,
	"note" varchar(240),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "debts_name_not_blank_check" CHECK (btrim("debts"."name") <> ''),
	CONSTRAINT "debts_original_amount_positive_check" CHECK ("debts"."original_amount" > 0),
	CONSTRAINT "debts_note_not_blank_check" CHECK ("debts"."note" IS NULL OR btrim("debts"."note") <> '')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "debts_id_user_id_unique" ON "debts" USING btree ("id","user_id");--> statement-breakpoint
ALTER TABLE "debt_agreements" ADD CONSTRAINT "debt_agreements_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debt_agreements" ADD CONSTRAINT "debt_agreements_debt_user_fk" FOREIGN KEY ("debt_id","user_id") REFERENCES "public"."debts"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debt_entries" ADD CONSTRAINT "debt_entries_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debt_entries" ADD CONSTRAINT "debt_entries_debt_user_fk" FOREIGN KEY ("debt_id","user_id") REFERENCES "public"."debts"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debt_entries" ADD CONSTRAINT "debt_entries_transaction_user_fk" FOREIGN KEY ("transaction_id","user_id") REFERENCES "public"."transactions"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debts" ADD CONSTRAINT "debts_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debts" ADD CONSTRAINT "debts_payment_category_id_categories_id_fk" FOREIGN KEY ("payment_category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "debt_agreements_debt_unique" ON "debt_agreements" USING btree ("debt_id");--> statement-breakpoint
CREATE UNIQUE INDEX "debt_entries_debt_position_unique" ON "debt_entries" USING btree ("debt_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "debt_entries_debt_installment_unique" ON "debt_entries" USING btree ("debt_id","installment_number") WHERE "debt_entries"."installment_number" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "debt_entries_transaction_unique" ON "debt_entries" USING btree ("transaction_id") WHERE "debt_entries"."transaction_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "debts_user_id_idx" ON "debts" USING btree ("user_id");
