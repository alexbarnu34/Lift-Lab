-- DropTable (replace prototype city tables with multi-country song history, song keywords, and country ML estimates)
DROP TABLE IF EXISTS "city_daily_metric";
DROP TABLE IF EXISTS "city_lift_estimate";

-- CreateTable
CREATE TABLE "song_country_daily" (
    "song_id" TEXT NOT NULL,
    "country_code" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "spotify_streams" INTEGER,
    "spotify_rank" INTEGER,
    "youtube_views" INTEGER,
    "youtube_rank" INTEGER,
    "source" "data_source" NOT NULL,

    CONSTRAINT "song_country_daily_pkey" PRIMARY KEY ("song_id","country_code","date")
);

-- CreateTable
CREATE TABLE "song_keyword" (
    "id" TEXT NOT NULL,
    "song_id" TEXT NOT NULL,
    "country_code" TEXT NOT NULL,
    "keyword" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "source" "data_source" NOT NULL,

    CONSTRAINT "song_keyword_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "country_lift_estimate" (
    "id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "country_code" TEXT NOT NULL,
    "tiktok_views_share" DOUBLE PRECISION NOT NULL,
    "total_tiktok_views" INTEGER NOT NULL,
    "total_keyword_searches" INTEGER NOT NULL,
    "top_keywords" TEXT NOT NULL,
    "spotify_extra_per_day" DOUBLE PRECISION NOT NULL,
    "youtube_extra_per_day" DOUBLE PRECISION NOT NULL,
    "extra_streams_per_day" DOUBLE PRECISION NOT NULL,
    "low" DOUBLE PRECISION NOT NULL,
    "high" DOUBLE PRECISION NOT NULL,
    "lift_percent" DOUBLE PRECISION NOT NULL,
    "is_converting" BOOLEAN NOT NULL,
    "anomaly_days" INTEGER NOT NULL DEFAULT 0,
    "method" TEXT NOT NULL,
    "source" "data_source" NOT NULL,
    "computed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "country_lift_estimate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "song_country_daily_country_code_date_idx" ON "song_country_daily"("country_code", "date");

-- CreateIndex
CREATE INDEX "song_keyword_song_id_idx" ON "song_keyword"("song_id");

-- CreateIndex
CREATE UNIQUE INDEX "song_keyword_song_id_country_code_keyword_key" ON "song_keyword"("song_id", "country_code", "keyword");

-- CreateIndex
CREATE UNIQUE INDEX "country_lift_estimate_campaign_id_country_code_key" ON "country_lift_estimate"("campaign_id", "country_code");

-- AddForeignKey
ALTER TABLE "song_country_daily" ADD CONSTRAINT "song_country_daily_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "song"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "song_keyword" ADD CONSTRAINT "song_keyword_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "song"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "country_lift_estimate" ADD CONSTRAINT "country_lift_estimate_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

