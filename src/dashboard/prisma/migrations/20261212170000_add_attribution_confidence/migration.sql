-- AlterTable
ALTER TABLE "lift_estimate" ADD COLUMN     "positive_share" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "influencer_lift_share" ADD COLUMN     "city_lift_explained" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0;

