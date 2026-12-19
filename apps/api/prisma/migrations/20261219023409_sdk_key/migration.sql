/*
  Warnings:

  - A unique constraint covering the columns `[sdkKey]` on the table `Environment` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "Environment" ADD COLUMN     "sdkKey" TEXT NOT NULL DEFAULT 'ffp_sdk_' || replace(gen_random_uuid()::text, '-', '');

-- CreateIndex
CREATE UNIQUE INDEX "Environment_sdkKey_key" ON "Environment"("sdkKey");
