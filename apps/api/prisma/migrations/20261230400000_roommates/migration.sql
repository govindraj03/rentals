-- CreateEnum
CREATE TYPE "Person" AS ENUM ('WOMAN', 'MAN', 'OTHER');

-- CreateEnum
CREATE TYPE "Hours" AS ENUM ('EARLY', 'LATE', 'MIXED');

-- CreateEnum
CREATE TYPE "MatchStatus" AS ENUM ('ASKED', 'YES', 'NO');

-- AlterEnum
ALTER TYPE "ReportKind" ADD VALUE 'PERSON';

-- CreateTable
CREATE TABLE "Roommate" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "on" BOOLEAN NOT NULL DEFAULT true,
    "agreedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "person" "Person" NOT NULL,
    "sameOnly" BOOLEAN NOT NULL,
    "city" TEXT NOT NULL,
    "areas" TEXT[],
    "budgetPaise" INTEGER NOT NULL,
    "moveBy" DATE,
    "veg" BOOLEAN NOT NULL,
    "smokes" BOOLEAN NOT NULL,
    "hours" "Hours" NOT NULL,
    "about" TEXT NOT NULL DEFAULT '',
    "company" TEXT,
    "college" TEXT,
    "hometown" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Roommate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Match" (
    "key" TEXT NOT NULL,
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "status" "MatchStatus" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Match_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "Roommate_userId_key" ON "Roommate"("userId");

-- CreateIndex
CREATE INDEX "Roommate_on_city_idx" ON "Roommate"("on", "city");

-- CreateIndex
CREATE INDEX "Match_fromId_idx" ON "Match"("fromId");

-- CreateIndex
CREATE INDEX "Match_toId_idx" ON "Match"("toId");

-- AddForeignKey
ALTER TABLE "Roommate" ADD CONSTRAINT "Roommate_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

