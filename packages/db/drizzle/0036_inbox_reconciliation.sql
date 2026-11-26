CREATE TYPE "public"."inbox_item_resolution" AS ENUM('created', 'reconciled');--> statement-breakpoint
ALTER TABLE "inbox_items" DROP CONSTRAINT "inbox_items_status_metadata_check";--> statement-breakpoint
ALTER TABLE "inbox_items" ADD COLUMN "resolution" "inbox_item_resolution";--> statement-breakpoint
-- Every capture processed so far came from creating a transaction, so none can be unlinked.
UPDATE "inbox_items" SET "resolution" = 'created' WHERE "status" = 'processed';--> statement-breakpoint
-- A transaction may hold one capture: later duplicates keep their processed state without the link.
UPDATE "inbox_items" SET "transaction_id" = NULL
WHERE "id" IN (
  SELECT "id" FROM (
    SELECT "id", row_number() OVER (
      PARTITION BY "user_id", "transaction_id" ORDER BY "processed_at", "created_at", "id"
    ) AS "position"
    FROM "inbox_items"
    WHERE "transaction_id" IS NOT NULL
  ) AS "linked"
  WHERE "position" > 1
);--> statement-breakpoint
CREATE UNIQUE INDEX "inbox_items_user_id_transaction_id_unique" ON "inbox_items" USING btree ("user_id","transaction_id") WHERE "inbox_items"."transaction_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_items_status_metadata_check" CHECK ((
        "inbox_items"."status" = 'pending'
        AND "inbox_items"."transaction_id" IS NULL
        AND "inbox_items"."resolution" IS NULL
        AND "inbox_items"."processed_at" IS NULL
        AND "inbox_items"."discarded_at" IS NULL
      ) OR (
        "inbox_items"."status" = 'processed'
        AND "inbox_items"."resolution" IS NOT NULL
        AND "inbox_items"."processed_at" IS NOT NULL
        AND "inbox_items"."discarded_at" IS NULL
      ) OR (
        "inbox_items"."status" = 'discarded'
        AND "inbox_items"."transaction_id" IS NULL
        AND "inbox_items"."resolution" IS NULL
        AND "inbox_items"."processed_at" IS NULL
        AND "inbox_items"."discarded_at" IS NOT NULL
      ));