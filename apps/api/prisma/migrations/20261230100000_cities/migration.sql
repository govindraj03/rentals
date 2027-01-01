-- Every PG listed so far is in Bengaluru. New drafts start blank and the owner chooses.
ALTER TABLE "Property" ADD COLUMN "city" TEXT NOT NULL DEFAULT 'Bengaluru';
ALTER TABLE "Property" ALTER COLUMN "city" SET DEFAULT '';
CREATE INDEX "Property_status_city_locality_idx" ON "Property"("status", "city", "locality");
DROP INDEX "Property_status_locality_idx";
