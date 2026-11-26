CREATE TABLE "transaction_import_reconciliations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"transaction_id" uuid NOT NULL,
	"source_fingerprint" varchar(64) NOT NULL,
	"external_id" varchar(255),
	"settled_by_import" boolean DEFAULT false NOT NULL,
	"settled_amount" numeric(12, 2),
	"settled_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transaction_import_reconciliations_settlement_check" CHECK (("transaction_import_reconciliations"."settled_by_import" AND "transaction_import_reconciliations"."settled_amount" IS NOT NULL AND "transaction_import_reconciliations"."settled_date" IS NOT NULL)
        OR (NOT "transaction_import_reconciliations"."settled_by_import" AND "transaction_import_reconciliations"."settled_amount" IS NULL AND "transaction_import_reconciliations"."settled_date" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "transaction_import_reconciliations" ADD CONSTRAINT "transaction_import_reconciliations_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_import_reconciliations" ADD CONSTRAINT "transaction_import_reconciliations_transaction_user_fk" FOREIGN KEY ("transaction_id","user_id") REFERENCES "public"."transactions"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "transaction_import_reconciliations_user_transaction_unique" ON "transaction_import_reconciliations" USING btree ("user_id","transaction_id");--> statement-breakpoint
CREATE UNIQUE INDEX "transaction_import_reconciliations_user_source_external_unique" ON "transaction_import_reconciliations" USING btree ("user_id","source_fingerprint","external_id") WHERE "transaction_import_reconciliations"."external_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "transaction_import_reconciliations_user_batch_idx" ON "transaction_import_reconciliations" USING btree ("user_id","batch_id");--> statement-breakpoint
CREATE INDEX "transaction_import_reconciliations_transaction_id_idx" ON "transaction_import_reconciliations" USING btree ("transaction_id");