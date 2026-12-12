-- CreateEnum
CREATE TYPE "TargetMetric" AS ENUM ('influencers_joined', 'campaign_views', 'sound_creates', 'extra_streams');

-- CreateEnum
CREATE TYPE "InviteStatus" AS ENUM ('invited', 'joined');

-- CreateEnum
CREATE TYPE "LinkedBy" AS ENUM ('hashtag', 'manual');

-- CreateEnum
CREATE TYPE "Platform" AS ENUM ('tiktok', 'instagram');

-- CreateEnum
CREATE TYPE "TimingResult" AS ENUM ('followed', 'came_first', 'no_change');

-- CreateEnum
CREATE TYPE "VerdictKind" AS ENUM ('intermediate', 'final');

-- CreateEnum
CREATE TYPE "Situation" AS ENUM ('boost', 'stop_change', 'scale', 'cut');

-- CreateEnum
CREATE TYPE "ChatRole" AS ENUM ('user', 'assistant');

-- CreateEnum
CREATE TYPE "VerdictBox" AS ENUM ('social_size', 'conversion', 'recommendation');

-- CreateTable
CREATE TABLE "label_users" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "label_name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "label_users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "songs" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "title" TEXT NOT NULL,
    "artist" TEXT NOT NULL,
    "spotify_id" TEXT,
    "chartex_sound_id" TEXT,

    CONSTRAINT "songs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaigns" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "owner_id" TEXT NOT NULL,
    "song_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "hashtag" TEXT NOT NULL,
    "start" DATE NOT NULL,
    "duration_days" INTEGER NOT NULL,
    "is_seeded" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_targets" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "campaign_id" TEXT NOT NULL,
    "metric" "TargetMetric" NOT NULL,
    "goal" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "campaign_targets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "influencers" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "email" TEXT NOT NULL,
    "tiktok_open_id" TEXT,
    "display_name" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "influencers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_influencers" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "campaign_id" TEXT NOT NULL,
    "influencer_id" TEXT NOT NULL,
    "status" "InviteStatus" NOT NULL DEFAULT 'invited',
    "invite_token" TEXT NOT NULL DEFAULT replace(gen_random_uuid()::text, '-', ''),
    "invited_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "joined_at" TIMESTAMP(3),

    CONSTRAINT "campaign_influencers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "videos" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "tiktok_video_id" TEXT NOT NULL,
    "influencer_id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "posted_at" TIMESTAMP(3) NOT NULL,
    "share_url" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "linked_by" "LinkedBy" NOT NULL DEFAULT 'hashtag',
    "source" TEXT NOT NULL,

    CONSTRAINT "videos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "video_snapshots" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "video_id" TEXT NOT NULL,
    "captured_at" TIMESTAMP(3) NOT NULL,
    "views" INTEGER NOT NULL,
    "likes" INTEGER NOT NULL,
    "comments" INTEGER NOT NULL,
    "shares" INTEGER NOT NULL,
    "source" TEXT NOT NULL,

    CONSTRAINT "video_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "anomalies" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "video_id" TEXT NOT NULL,
    "wave_id" TEXT,
    "detected_at" TIMESTAMP(3) NOT NULL,
    "times_above_normal" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "anomalies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "waves" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "campaign_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "size" INTEGER NOT NULL,

    CONSTRAINT "waves_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "timing_checks" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "wave_id" TEXT NOT NULL,
    "result" "TimingResult" NOT NULL,

    CONSTRAINT "timing_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_streams" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "song_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "streams" INTEGER NOT NULL,
    "rank" INTEGER,
    "source" TEXT NOT NULL,

    CONSTRAINT "daily_streams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_sound_usage" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "song_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "platform" "Platform" NOT NULL,
    "creates" INTEGER NOT NULL,
    "views" INTEGER,
    "source" TEXT NOT NULL,

    CONSTRAINT "daily_sound_usage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "control_songs" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "campaign_id" TEXT NOT NULL,
    "song_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "is_weak" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "control_songs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lift_estimates" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "campaign_id" TEXT NOT NULL,
    "extra_streams_per_day" DOUBLE PRECISION NOT NULL,
    "low" DOUBLE PRECISION NOT NULL,
    "high" DOUBLE PRECISION NOT NULL,
    "method" TEXT NOT NULL,
    "computed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lift_estimates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verdicts" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "campaign_id" TEXT NOT NULL,
    "lift_estimate_id" TEXT NOT NULL,
    "kind" "VerdictKind" NOT NULL,
    "situation" "Situation" NOT NULL,
    "reason" TEXT NOT NULL,
    "computed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verdicts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_threads" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "campaign_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_threads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_messages" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "thread_id" TEXT NOT NULL,
    "role" "ChatRole" NOT NULL,
    "content" TEXT NOT NULL,
    "quoted_verdict_box" "VerdictBox",
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "label_users_email_key" ON "label_users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "songs_spotify_id_key" ON "songs"("spotify_id");

-- CreateIndex
CREATE INDEX "songs_title_idx" ON "songs"("title");

-- CreateIndex
CREATE INDEX "songs_artist_idx" ON "songs"("artist");

-- CreateIndex
CREATE UNIQUE INDEX "campaigns_hashtag_key" ON "campaigns"("hashtag");

-- CreateIndex
CREATE INDEX "campaigns_owner_id_idx" ON "campaigns"("owner_id");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_targets_campaign_id_metric_key" ON "campaign_targets"("campaign_id", "metric");

-- CreateIndex
CREATE UNIQUE INDEX "influencers_email_key" ON "influencers"("email");

-- CreateIndex
CREATE UNIQUE INDEX "influencers_tiktok_open_id_key" ON "influencers"("tiktok_open_id");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_influencers_invite_token_key" ON "campaign_influencers"("invite_token");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_influencers_campaign_id_influencer_id_key" ON "campaign_influencers"("campaign_id", "influencer_id");

-- CreateIndex
CREATE UNIQUE INDEX "videos_tiktok_video_id_key" ON "videos"("tiktok_video_id");

-- CreateIndex
CREATE INDEX "videos_campaign_id_idx" ON "videos"("campaign_id");

-- CreateIndex
CREATE INDEX "videos_influencer_id_idx" ON "videos"("influencer_id");

-- CreateIndex
CREATE UNIQUE INDEX "video_snapshots_video_id_captured_at_source_key" ON "video_snapshots"("video_id", "captured_at", "source");

-- CreateIndex
CREATE INDEX "anomalies_video_id_idx" ON "anomalies"("video_id");

-- CreateIndex
CREATE INDEX "anomalies_wave_id_idx" ON "anomalies"("wave_id");

-- CreateIndex
CREATE INDEX "waves_campaign_id_idx" ON "waves"("campaign_id");

-- CreateIndex
CREATE UNIQUE INDEX "timing_checks_wave_id_key" ON "timing_checks"("wave_id");

-- CreateIndex
CREATE UNIQUE INDEX "daily_streams_song_id_date_source_key" ON "daily_streams"("song_id", "date", "source");

-- CreateIndex
CREATE UNIQUE INDEX "daily_sound_usage_song_id_date_platform_source_key" ON "daily_sound_usage"("song_id", "date", "platform", "source");

-- CreateIndex
CREATE UNIQUE INDEX "control_songs_campaign_id_song_id_key" ON "control_songs"("campaign_id", "song_id");

-- CreateIndex
CREATE INDEX "lift_estimates_campaign_id_idx" ON "lift_estimates"("campaign_id");

-- CreateIndex
CREATE INDEX "verdicts_campaign_id_kind_computed_at_idx" ON "verdicts"("campaign_id", "kind", "computed_at");

-- CreateIndex
CREATE INDEX "chat_threads_campaign_id_idx" ON "chat_threads"("campaign_id");

-- CreateIndex
CREATE INDEX "chat_messages_thread_id_idx" ON "chat_messages"("thread_id");

-- AddForeignKey
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "label_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_targets" ADD CONSTRAINT "campaign_targets_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_influencers" ADD CONSTRAINT "campaign_influencers_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_influencers" ADD CONSTRAINT "campaign_influencers_influencer_id_fkey" FOREIGN KEY ("influencer_id") REFERENCES "influencers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "videos" ADD CONSTRAINT "videos_influencer_id_fkey" FOREIGN KEY ("influencer_id") REFERENCES "influencers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "videos" ADD CONSTRAINT "videos_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "video_snapshots" ADD CONSTRAINT "video_snapshots_video_id_fkey" FOREIGN KEY ("video_id") REFERENCES "videos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "anomalies" ADD CONSTRAINT "anomalies_video_id_fkey" FOREIGN KEY ("video_id") REFERENCES "videos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "anomalies" ADD CONSTRAINT "anomalies_wave_id_fkey" FOREIGN KEY ("wave_id") REFERENCES "waves"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waves" ADD CONSTRAINT "waves_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timing_checks" ADD CONSTRAINT "timing_checks_wave_id_fkey" FOREIGN KEY ("wave_id") REFERENCES "waves"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_streams" ADD CONSTRAINT "daily_streams_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_sound_usage" ADD CONSTRAINT "daily_sound_usage_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "control_songs" ADD CONSTRAINT "control_songs_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "control_songs" ADD CONSTRAINT "control_songs_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lift_estimates" ADD CONSTRAINT "lift_estimates_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verdicts" ADD CONSTRAINT "verdicts_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verdicts" ADD CONSTRAINT "verdicts_lift_estimate_id_fkey" FOREIGN KEY ("lift_estimate_id") REFERENCES "lift_estimates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_threads" ADD CONSTRAINT "chat_threads_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "chat_threads"("id") ON DELETE CASCADE ON UPDATE CASCADE;
