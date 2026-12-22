-- Installment purchases created as already paid also saved the payment date on the pending
-- installments, which blocked their edition. Undoing a settlement clears the date, so a pending
-- installment never has one.
UPDATE "transactions"
SET "settled_date" = NULL
WHERE "condition" = 'installment'
  AND "is_settled" = false
  AND "settled_date" IS NOT NULL;
