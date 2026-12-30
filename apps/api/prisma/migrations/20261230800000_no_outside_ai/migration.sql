-- Searches are only ever read by our own code now, so there is nothing to tell apart.
ALTER TABLE "Wish" DROP COLUMN "byAi";
