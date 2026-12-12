-- CreateEnum
CREATE TYPE "data_source" AS ENUM ('kworb', 'chartex', 'tiktok', 'simulated');

-- CreateEnum
CREATE TYPE "platform" AS ENUM ('tiktok', 'instagram');

-- CreateEnum
CREATE TYPE "target_metric" AS ENUM ('influencers_joined', 'campaign_views', 'sound_creates', 'extra_streams');

-- CreateEnum
CREATE TYPE "invite_status" AS ENUM ('invited', 'joined');

-- CreateEnum
CREATE TYPE "link_method" AS ENUM ('hashtag', 'manual');

-- CreateEnum
CREATE TYPE "timing_result" AS ENUM ('followed', 'came_first', 'no_change');

-- CreateEnum
CREATE TYPE "verdict_kind" AS ENUM ('intermediate', 'final');

-- CreateEnum
CREATE TYPE "situation" AS ENUM ('boost', 'stop_change', 'scale', 'cut');

-- CreateEnum
CREATE TYPE "chat_role" AS ENUM ('user', 'assistant');

-- CreateTable
CREATE TABLE "label_user" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "label_name" TEXT NOT NULL,

    CONSTRAINT "label_user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "song" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "artist" TEXT NOT NULL,
    "spotify_id" TEXT,
    "chartex_sound_id" TEXT,

    CONSTRAINT "song_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign" (
    "id" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "song_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "hashtag" TEXT NOT NULL,
    "start" DATE NOT NULL,
    "duration_days" INTEGER NOT NULL,
    "is_seeded" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "campaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_target" (
    "id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "metric" "target_metric" NOT NULL,
    "goal" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "campaign_target_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "influencer" (
    "id" TEXT NOT NULL,
    "tiktok_open_id" TEXT,
    "email" TEXT NOT NULL,
    "display_name" TEXT,

    CONSTRAINT "influencer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_influencer" (
    "campaign_id" TEXT NOT NULL,
    "influencer_id" TEXT NOT NULL,
    "status" "invite_status" NOT NULL DEFAULT 'invited',
    "invite_token" TEXT NOT NULL,
    "invited_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "joined_at" TIMESTAMP(3),

    CONSTRAINT "campaign_influencer_pkey" PRIMARY KEY ("campaign_id","influencer_id")
);

-- CreateTable
CREATE TABLE "video" (
    "id" TEXT NOT NULL,
    "tiktok_video_id" TEXT NOT NULL,
    "influencer_id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "posted_at" TIMESTAMP(3) NOT NULL,
    "share_url" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "linked_by" "link_method" NOT NULL,
    "source" "data_source" NOT NULL,

    CONSTRAINT "video_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "video_snapshot" (
    "id" TEXT NOT NULL,
    "video_id" TEXT NOT NULL,
    "captured_at" TIMESTAMP(3) NOT NULL,
    "views" INTEGER NOT NULL,
    "likes" INTEGER NOT NULL,
    "comments" INTEGER NOT NULL,
    "shares" INTEGER NOT NULL,
    "source" "data_source" NOT NULL,

    CONSTRAINT "video_snapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "anomaly" (
    "id" TEXT NOT NULL,
    "video_id" TEXT NOT NULL,
    "wave_id" TEXT,
    "detected_at" TIMESTAMP(3) NOT NULL,
    "times_above_normal" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "anomaly_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wave" (
    "id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "size" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "wave_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "timing_check" (
    "id" TEXT NOT NULL,
    "wave_id" TEXT NOT NULL,
    "result" "timing_result" NOT NULL,

    CONSTRAINT "timing_check_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_stream" (
    "song_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "streams" INTEGER NOT NULL,
    "rank" INTEGER,
    "source" "data_source" NOT NULL,

    CONSTRAINT "daily_stream_pkey" PRIMARY KEY ("song_id","date")
);

-- CreateTable
CREATE TABLE "daily_sound_usage" (
    "song_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "platform" "platform" NOT NULL,
    "creates" INTEGER NOT NULL,
    "views" INTEGER,
    "source" "data_source" NOT NULL,

    CONSTRAINT "daily_sound_usage_pkey" PRIMARY KEY ("song_id","date","platform")
);

-- CreateTable
CREATE TABLE "control_song" (
    "campaign_id" TEXT NOT NULL,
    "song_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "is_weak" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "control_song_pkey" PRIMARY KEY ("campaign_id","song_id")
);

-- CreateTable
CREATE TABLE "lift_estimate" (
    "id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "extra_streams_per_day" DOUBLE PRECISION NOT NULL,
    "low" DOUBLE PRECISION NOT NULL,
    "high" DOUBLE PRECISION NOT NULL,
    "method" TEXT NOT NULL,
    "computed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lift_estimate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verdict" (
    "id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "lift_estimate_id" TEXT NOT NULL,
    "kind" "verdict_kind" NOT NULL,
    "situation" "situation" NOT NULL,
    "social_size" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "computed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verdict_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_thread" (
    "id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_thread_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_message" (
    "id" TEXT NOT NULL,
    "thread_id" TEXT NOT NULL,
    "role" "chat_role" NOT NULL,
    "content" TEXT NOT NULL,
    "quoted_verdict_box" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_message_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "label_user_email_key" ON "label_user"("email");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_hashtag_key" ON "campaign"("hashtag");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_target_campaign_id_metric_key" ON "campaign_target"("campaign_id", "metric");

-- CreateIndex
CREATE UNIQUE INDEX "influencer_tiktok_open_id_key" ON "influencer"("tiktok_open_id");

-- CreateIndex
CREATE UNIQUE INDEX "influencer_email_key" ON "influencer"("email");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_influencer_invite_token_key" ON "campaign_influencer"("invite_token");

-- CreateIndex
CREATE UNIQUE INDEX "video_tiktok_video_id_key" ON "video"("tiktok_video_id");

-- CreateIndex
CREATE INDEX "video_snapshot_video_id_captured_at_idx" ON "video_snapshot"("video_id", "captured_at");

-- CreateIndex
CREATE UNIQUE INDEX "timing_check_wave_id_key" ON "timing_check"("wave_id");

-- AddForeignKey
ALTER TABLE "campaign" ADD CONSTRAINT "campaign_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "label_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign" ADD CONSTRAINT "campaign_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "song"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_target" ADD CONSTRAINT "campaign_target_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_influencer" ADD CONSTRAINT "campaign_influencer_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_influencer" ADD CONSTRAINT "campaign_influencer_influencer_id_fkey" FOREIGN KEY ("influencer_id") REFERENCES "influencer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "video" ADD CONSTRAINT "video_influencer_id_fkey" FOREIGN KEY ("influencer_id") REFERENCES "influencer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "video" ADD CONSTRAINT "video_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "video_snapshot" ADD CONSTRAINT "video_snapshot_video_id_fkey" FOREIGN KEY ("video_id") REFERENCES "video"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "anomaly" ADD CONSTRAINT "anomaly_video_id_fkey" FOREIGN KEY ("video_id") REFERENCES "video"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "anomaly" ADD CONSTRAINT "anomaly_wave_id_fkey" FOREIGN KEY ("wave_id") REFERENCES "wave"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wave" ADD CONSTRAINT "wave_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timing_check" ADD CONSTRAINT "timing_check_wave_id_fkey" FOREIGN KEY ("wave_id") REFERENCES "wave"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_stream" ADD CONSTRAINT "daily_stream_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "song"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_sound_usage" ADD CONSTRAINT "daily_sound_usage_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "song"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "control_song" ADD CONSTRAINT "control_song_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "control_song" ADD CONSTRAINT "control_song_song_id_fkey" FOREIGN KEY ("song_id") REFERENCES "song"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lift_estimate" ADD CONSTRAINT "lift_estimate_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verdict" ADD CONSTRAINT "verdict_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verdict" ADD CONSTRAINT "verdict_lift_estimate_id_fkey" FOREIGN KEY ("lift_estimate_id") REFERENCES "lift_estimate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_thread" ADD CONSTRAINT "chat_thread_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_message" ADD CONSTRAINT "chat_message_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "chat_thread"("id") ON DELETE CASCADE ON UPDATE CASCADE;
