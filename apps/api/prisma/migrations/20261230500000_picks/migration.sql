-- CreateTable
CREATE TABLE "Wish" (
    "userId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "filters" JSONB NOT NULL,
    "missed" TEXT[],
    "byAi" BOOLEAN NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Wish_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "Wish" ADD CONSTRAINT "Wish_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

