CREATE TABLE "debt_agreement_installments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"debt_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"due_date" date NOT NULL,
	CONSTRAINT "debt_agreement_installments_number_check" CHECK ("debt_agreement_installments"."number" BETWEEN 0 AND 120),
	CONSTRAINT "debt_agreement_installments_amount_positive_check" CHECK ("debt_agreement_installments"."amount" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "debt_agreements_debt_user_unique" ON "debt_agreements" USING btree ("debt_id","user_id");--> statement-breakpoint
ALTER TABLE "debt_agreement_installments" ADD CONSTRAINT "debt_agreement_installments_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debt_agreement_installments" ADD CONSTRAINT "debt_agreement_installments_agreement_user_fk" FOREIGN KEY ("debt_id","user_id") REFERENCES "public"."debt_agreements"("debt_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "debt_agreement_installments_debt_number_unique" ON "debt_agreement_installments" USING btree ("debt_id","number");--> statement-breakpoint
CREATE INDEX "debt_agreement_installments_user_due_date_idx" ON "debt_agreement_installments" USING btree ("user_id","due_date");--> statement-breakpoint
INSERT INTO "debt_agreement_installments" ("user_id", "debt_id", "number", "amount", "due_date")
SELECT
	da."user_id",
	da."debt_id",
	n."number",
	(
		(
			(round(da."total_amount" * 100)::bigint / da."installment_count")
			+ CASE
				WHEN n."number" <= (round(da."total_amount" * 100)::bigint % da."installment_count")
				THEN 1
				ELSE 0
			END
		)::numeric / 100
	)::numeric(12, 2) AS "amount",
	(da."first_due_date" + make_interval(months => n."number" - 1))::date AS "due_date"
FROM "debt_agreements" da
CROSS JOIN LATERAL generate_series(1, da."installment_count") AS n("number")
ON CONFLICT ("debt_id", "number") DO NOTHING;
