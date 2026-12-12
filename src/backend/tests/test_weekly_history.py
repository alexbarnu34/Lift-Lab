from datetime import date

from lift_lab.jobs.fetch_weekly_history import parse_weekly_history

CELL = '<span class="p">{rank}</span><span class="b"> (</span><span class="s">{streams}</span><span class="b">)</span>'
PAGE = (
    "<table><tr><th>Date</th><th>RO</th><th>JP</th><th>DE</th></tr>"
    "<tr><td>Total</td><td>8,486,259</td><td>1</td><td>2</td></tr>"
    f"<tr><td>2026/11/26</td><td>{CELL.format(rank=12, streams='143,313')}</td>"
    f"<td>{CELL.format(rank=3, streams='9,999')}</td><td>--</td></tr>"
    "</table><table><tr><th>Date</th><th>RO</th></tr></table>"  # the second table is the daily one
)


def test_reads_the_weekly_table_for_lift_lab_markets_only():
    rows = parse_weekly_history("sp_x", PAGE)
    assert [(r.country_code, r.week, r.rank, r.streams) for r in rows] == [("RO", date(2026, 11, 26), 12, 143_313)]


def test_a_page_without_a_separate_weekly_table_gives_nothing():
    assert parse_weekly_history("sp_x", PAGE.split("</table>")[0] + "</table>") == []
