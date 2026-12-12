-- Historical YouTube snapshots have no reliable window. Do not silently relabel them.
ALTER TABLE "campaign" ADD COLUMN "analysis_key" TEXT;
ALTER TABLE "lift_estimate" ADD COLUMN "observed_extra_total" DOUBLE PRECISION;
ALTER TABLE "song_country_daily" ADD COLUMN "youtube_window_days" INTEGER;
ALTER TABLE "song_keyword" ALTER COLUMN "source" TYPE TEXT USING "source"::text;
ALTER TABLE "country_lift_estimate"
  ALTER COLUMN "tiktok_views_share" DROP NOT NULL,
  ALTER COLUMN "total_tiktok_views" DROP NOT NULL,
  ALTER COLUMN "total_keyword_searches" DROP NOT NULL,
  ALTER COLUMN "youtube_extra_per_day" DROP NOT NULL;

CREATE TABLE "simulated_country_day" (
  "campaign_id" TEXT NOT NULL REFERENCES "campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "country" TEXT NOT NULL, "country_code" TEXT NOT NULL, "date" DATE NOT NULL,
  "views" INTEGER NOT NULL, "share" DOUBLE PRECISION NOT NULL, "streams" INTEGER NOT NULL,
  "baseline" DOUBLE PRECISION NOT NULL, "extra" DOUBLE PRECISION NOT NULL, "anomaly" BOOLEAN NOT NULL,
  PRIMARY KEY ("campaign_id", "country_code", "date")
);
