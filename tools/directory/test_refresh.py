"""Exercise the refresh's decisions without the network."""

import unittest

from refresh import LISTED, compare_governments, compare_zips, newest_release, totals


def unit(code, name, kind="city", active=1):
    """A row in prepare.py's order."""
    return [code, name, kind, "41", "EXAMPLE", "001", None, None, None, active, None, None]


class NewestRelease(unittest.TestCase):
    def test_takes_the_newest_year_there_is(self):
        asked = []

        def get(url):
            asked.append(url)
            return b"zip" if "2027" in url else None

        self.assertEqual(newest_release(2026, 2028, get), (2027, b"zip"))
        self.assertEqual(len(asked), 2)

    def test_reads_the_same_year_again(self):
        self.assertEqual(newest_release(2026, 2026, lambda _: b"zip"), (2026, b"zip"))

    def test_fails_when_the_address_changed(self):
        with self.assertRaisesRegex(ValueError, "no longer"):
            newest_release(2026, 2027, lambda _: None)


class Report(unittest.TestCase):
    old = {"year": 2026, "rows": [unit("100000", "OLD NAME"), unit("100001", "GONE")]}
    new = {"year": 2027, "rows": [unit("100000", "NEW `NAME`"), unit("100002", "ADDED", active=0)]}

    def test_names_what_changed(self):
        report = "\n".join(compare_governments(self.old, self.new, ["100000", "100001"]))
        self.assertIn("2026 to 2027", report)
        self.assertIn("missing from the new listing: 1**\n\n- `GONE` (100001)", report)
        self.assertIn("**New: 1**\n\n- `ADDED` (100002)", report)
        self.assertIn("- `OLD NAME` (100000) is now `NEW NAME` (100000)", report)

    def test_keeps_long_lists_short(self):
        rows = [unit(str(200000 + n), "ADDED") for n in range(LISTED + 3)]
        report = compare_governments(self.old, {"year": 2027, "rows": self.old["rows"] + rows}, [])
        self.assertEqual(report[-1], "- and 3 more")

    def test_counts_zips_and_totals(self):
        old = {"rows": [["97035", "41005", 1.0]]}
        new = {"rows": [["97035", "41005", 0.9], ["97035", "41051", 0.1]]}
        self.assertIn("1 ZIP codes", compare_zips(old, new)[-1])
        self.assertEqual(totals(self.new, new), {
            "governments": {"total": 2, "active": 1}, "zips": {"zips": 1}})


if __name__ == "__main__":
    unittest.main()
