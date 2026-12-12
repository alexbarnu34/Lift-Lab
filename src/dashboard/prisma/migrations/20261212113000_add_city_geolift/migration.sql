-- CreateTable
CREATE TABLE "city_daily_metric" (
    "campaign_id" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "tiktok_views_share" DOUBLE PRECISION NOT NULL,
    "tiktok_views" INTEGER NOT NULL,
    "spotify_streams" INTEGER NOT NULL,
    "counterfactual_streams" DOUBLE PRECISION NOT NULL,
    "predicted_extra_streams" DOUBLE PRECISION NOT NULL,
    "is_anomaly" BOOLEAN NOT NULL DEFAULT false,
    "source" "data_source" NOT NULL,

    CONSTRAINT "city_daily_metric_pkey" PRIMARY KEY ("campaign_id","city","date")
);

-- CreateTable
CREATE TABLE "city_lift_estimate" (
    "id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "tiktok_views_share" DOUBLE PRECISION NOT NULL,
    "total_tiktok_views" INTEGER NOT NULL,
    "extra_streams_per_day" DOUBLE PRECISION NOT NULL,
    "low" DOUBLE PRECISION NOT NULL,
    "high" DOUBLE PRECISION NOT NULL,
    "lift_percent" DOUBLE PRECISION NOT NULL,
    "is_converting" BOOLEAN NOT NULL,
    "anomaly_days" INTEGER NOT NULL DEFAULT 0,
    "method" TEXT NOT NULL,
    "source" "data_source" NOT NULL,
    "computed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "city_lift_estimate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "city_daily_metric_campaign_id_date_idx" ON "city_daily_metric"("campaign_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "city_lift_estimate_campaign_id_city_key" ON "city_lift_estimate"("campaign_id", "city");

-- AddForeignKey
ALTER TABLE "city_daily_metric" ADD CONSTRAINT "city_daily_metric_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "city_lift_estimate" ADD CONSTRAINT "city_lift_estimate_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
