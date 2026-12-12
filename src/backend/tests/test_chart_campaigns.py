from datetime import datetime, time, timedelta

from lift_lab.jobs.seed_chart_campaigns import SPECS, plan_posts

HIGH_REACH = 100_000


def test_chart_campaigns_cover_both_sides_of_the_high_reach_line():
    reach = {spec.key: sum(p.views for p in plan_posts(spec)) >= HIGH_REACH for spec in SPECS}
    assert reach == {"jador_tpa": True, "aerozen_sexyz": False, "irina_rimes_snu": True, "alina_eremia_genul": False}


def test_simulated_posts_stay_inside_the_campaign_and_are_labelled():
    for spec in SPECS:
        posts = plan_posts(spec)
        assert posts, spec.key
        campaign_end = datetime.combine(spec.end, time())
        for post in posts:
            assert post.tiktok_video_id.startswith("simulated_")
            assert datetime.combine(spec.start, time()) <= post.posted_at < campaign_end
            assert all(s.source == "simulated" and s.captured_at < campaign_end for s in post.snapshots)
            assert [s.views for s in post.snapshots] == sorted(s.views for s in post.snapshots)  # lifetime totals


def test_chart_campaigns_are_deterministic_and_fit_the_chart_history():
    assert [p.views for p in plan_posts(SPECS[0])] == [p.views for p in plan_posts(SPECS[0])]
    last_chart_day = datetime(2026, 12, 10).date()
    for spec in SPECS:
        assert spec.end - timedelta(days=1) <= last_chart_day  # the measurement needs the campaign's last day charted
        assert len({s.hashtag for s in SPECS}) == len(SPECS)


def test_country_views_add_up_to_each_post_and_sound_creates_peak_on_posting_days():
    from lift_lab.jobs.seed_chart_campaigns import plan_sound_usage

    for spec in SPECS:
        for post in plan_posts(spec):
            split = sum(r.views for r in post.country_views)
            assert abs(split - post.views) <= len(post.country_views)  # only rounding per country-day
            assert {r.source for r in post.country_views} == {"simulated"}
        tiktok = {r.day: r.creates for r in plan_sound_usage(spec) if r.platform == "tiktok"}
        assert tiktok[spec.start] > tiktok[spec.start - timedelta(days=7)]
