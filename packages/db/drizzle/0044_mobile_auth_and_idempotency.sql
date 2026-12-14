CREATE TABLE "idempotency_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"scope" varchar(120) NOT NULL,
	"key" varchar(128) NOT NULL,
	"request_hash" varchar(64) NOT NULL,
	"status_code" integer NOT NULL,
	"response_body" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "idempotency_keys_key_not_blank_check" CHECK (btrim("idempotency_keys"."key") <> ''),
	CONSTRAINT "idempotency_keys_expiration_check" CHECK ("idempotency_keys"."expires_at" > "idempotency_keys"."created_at")
);
--> statement-breakpoint
CREATE TABLE "mobile_pairing_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"device_name" varchar(80) NOT NULL,
	"code_digest" varchar(64) NOT NULL,
	"session_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mobile_pairing_codes_device_name_not_blank_check" CHECK (btrim("mobile_pairing_codes"."device_name") <> ''),
	CONSTRAINT "mobile_pairing_codes_expiration_check" CHECK ("mobile_pairing_codes"."expires_at" > "mobile_pairing_codes"."created_at")
);
--> statement-breakpoint
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mobile_pairing_codes" ADD CONSTRAINT "mobile_pairing_codes_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mobile_pairing_codes" ADD CONSTRAINT "mobile_pairing_codes_session_id_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."session"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "idempotency_keys_user_scope_key_unique" ON "idempotency_keys" USING btree ("user_id","scope","key");--> statement-breakpoint
CREATE INDEX "idempotency_keys_expires_at_idx" ON "idempotency_keys" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "mobile_pairing_codes_code_digest_unique" ON "mobile_pairing_codes" USING btree ("code_digest");--> statement-breakpoint
CREATE INDEX "mobile_pairing_codes_user_id_created_at_idx" ON "mobile_pairing_codes" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "mobile_pairing_codes_session_id_idx" ON "mobile_pairing_codes" USING btree ("session_id");