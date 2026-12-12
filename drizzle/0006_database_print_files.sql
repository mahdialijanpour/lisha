CREATE TABLE "print_assets" (
	"id" text PRIMARY KEY NOT NULL,
	"owner" text NOT NULL,
	"record" jsonb NOT NULL,
	"original" "bytea" NOT NULL,
	"preview" "bytea" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "print_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"owner" text NOT NULL,
	"receipt" jsonb NOT NULL
);
--> statement-breakpoint
CREATE INDEX "print_assets_owner" ON "print_assets" USING btree ("owner");--> statement-breakpoint
CREATE INDEX "print_requests_owner" ON "print_requests" USING btree ("owner");