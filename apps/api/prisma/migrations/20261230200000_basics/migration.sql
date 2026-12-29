-- CreateEnum
CREATE TYPE "PropertyKind" AS ENUM ('PG', 'HOSTEL', 'BHK1', 'BHK2', 'BHK3', 'HOUSE');

-- CreateEnum
CREATE TYPE "Furnishing" AS ENUM ('FULL', 'SEMI', 'NONE');

-- CreateEnum
CREATE TYPE "ReportKind" AS ENUM ('HOME', 'REVIEW');

-- AlterTable
ALTER TABLE "Property" ADD COLUMN     "furnishing" "Furnishing",
ADD COLUMN     "kind" "PropertyKind" NOT NULL DEFAULT 'PG',
ADD COLUMN     "nearby" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "Review" ADD COLUMN     "deposit" INTEGER,
ADD COLUMN     "facilities" INTEGER,
ADD COLUMN     "location" INTEGER,
ADD COLUMN     "maintenance" INTEGER;

-- CreateTable
CREATE TABLE "Opening" (
    "id" TEXT NOT NULL,
    "roomTypeId" TEXT NOT NULL,
    "freeOn" DATE NOT NULL,
    "moveInId" TEXT,

    CONSTRAINT "Opening_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Report" (
    "id" TEXT NOT NULL,
    "kind" "ReportKind" NOT NULL,
    "targetId" TEXT NOT NULL,
    "byId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "Report_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Opening_moveInId_key" ON "Opening"("moveInId");

-- CreateIndex
CREATE INDEX "Opening_roomTypeId_freeOn_idx" ON "Opening"("roomTypeId", "freeOn");

-- CreateIndex
CREATE INDEX "Report_closedAt_createdAt_idx" ON "Report"("closedAt", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Report_kind_targetId_byId_key" ON "Report"("kind", "targetId", "byId");

-- AddForeignKey
ALTER TABLE "Opening" ADD CONSTRAINT "Opening_roomTypeId_fkey" FOREIGN KEY ("roomTypeId") REFERENCES "RoomType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Opening" ADD CONSTRAINT "Opening_moveInId_fkey" FOREIGN KEY ("moveInId") REFERENCES "MoveIn"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_byId_fkey" FOREIGN KEY ("byId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

