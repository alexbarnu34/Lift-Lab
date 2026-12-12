-- CreateTable
CREATE TABLE "video_city_daily_view" (
    "video_id" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "views" INTEGER NOT NULL,
    "source" "data_source" NOT NULL,

    CONSTRAINT "video_city_daily_view_pkey" PRIMARY KEY ("video_id","city","date")
);

-- CreateTable
CREATE TABLE "influencer_lift_share" (
    "id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "influencer_id" TEXT NOT NULL,
    "lift_share" DOUBLE PRECISION NOT NULL,
    "low" DOUBLE PRECISION NOT NULL,
    "high" DOUBLE PRECISION NOT NULL,
    "converting_views_share" DOUBLE PRECISION NOT NULL,
    "total_views" INTEGER NOT NULL,
    "method" TEXT NOT NULL,
    "source" "data_source" NOT NULL,
    "computed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "influencer_lift_share_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "influencer_lift_share_campaign_id_influencer_id_key" ON "influencer_lift_share"("campaign_id", "influencer_id");

-- AddForeignKey
ALTER TABLE "video_city_daily_view" ADD CONSTRAINT "video_city_daily_view_video_id_fkey" FOREIGN KEY ("video_id") REFERENCES "video"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "influencer_lift_share" ADD CONSTRAINT "influencer_lift_share_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "influencer_lift_share" ADD CONSTRAINT "influencer_lift_share_influencer_id_fkey" FOREIGN KEY ("influencer_id") REFERENCES "influencer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

