-- CreateEnum
CREATE TYPE "EventKind" AS ENUM ('MEETUP', 'PARTY', 'SPORT', 'STUDY', 'TRIP');

-- AlterEnum
ALTER TYPE "ReportKind" ADD VALUE 'EVENT';

-- CreateTable
CREATE TABLE "HubProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "on" BOOLEAN NOT NULL DEFAULT true,
    "agreedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "person" "Person" NOT NULL,
    "sameOnly" BOOLEAN NOT NULL,
    "city" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "areaAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workArea" TEXT,
    "company" TEXT,
    "college" TEXT,
    "homeState" TEXT,

    CONSTRAINT "HubProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HubLink" (
    "key" TEXT NOT NULL,
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "status" "MatchStatus" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HubLink_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "HubEvent" (
    "id" TEXT NOT NULL,
    "hostId" TEXT NOT NULL,
    "kind" "EventKind" NOT NULL,
    "title" TEXT NOT NULL,
    "about" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "place" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "spots" INTEGER NOT NULL,
    "sameOnly" BOOLEAN NOT NULL,
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HubEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HubGuest" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "MatchStatus" NOT NULL DEFAULT 'ASKED',

    CONSTRAINT "HubGuest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HubProfile_userId_key" ON "HubProfile"("userId");

-- CreateIndex
CREATE INDEX "HubProfile_on_city_idx" ON "HubProfile"("on", "city");

-- CreateIndex
CREATE INDEX "HubLink_fromId_idx" ON "HubLink"("fromId");

-- CreateIndex
CREATE INDEX "HubLink_toId_idx" ON "HubLink"("toId");

-- CreateIndex
CREATE INDEX "HubEvent_city_startsAt_idx" ON "HubEvent"("city", "startsAt");

-- CreateIndex
CREATE INDEX "HubEvent_hostId_idx" ON "HubEvent"("hostId");

-- CreateIndex
CREATE INDEX "HubGuest_userId_idx" ON "HubGuest"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "HubGuest_eventId_userId_key" ON "HubGuest"("eventId", "userId");

-- AddForeignKey
ALTER TABLE "HubProfile" ADD CONSTRAINT "HubProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubEvent" ADD CONSTRAINT "HubEvent_hostId_fkey" FOREIGN KEY ("hostId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubGuest" ADD CONSTRAINT "HubGuest_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "HubEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubGuest" ADD CONSTRAINT "HubGuest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

