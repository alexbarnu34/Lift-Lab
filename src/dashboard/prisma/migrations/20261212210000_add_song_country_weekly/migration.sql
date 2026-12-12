-- CreateTable
CREATE TABLE "song_country_weekly" (
    "song_id" TEXT NOT NULL,
    "country_code" TEXT NOT NULL,
    "week_date" DATE NOT NULL,
    "spotify_streams" INTEGER,
    "spotify_rank" INTEGER,
    "source" "data_source" NOT NULL,

    CONSTRAINT "song_country_weekly_pkey" PRIMARY KEY ("song_id","country_code","week_date")
);

-- CreateIndex
CREATE INDEX "song_country_weekly_country_code_week_date_idx" ON "song_country_weekly"("country_code", "week_date");

-- AddForeignKey
ALTER TABLE "song_country_weekly" ADD CONSTRAINT "song_country_weekly_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "song"("id") ON DELETE CASCADE ON UPDATE CASCADE;

