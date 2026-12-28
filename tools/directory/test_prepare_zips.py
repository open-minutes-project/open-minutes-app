"""Exercise the ZIP shares without downloading Census data."""

import unittest

from prepare_zips import county_name, shares


class ZipShares(unittest.TestCase):
    def test_splits_a_zip_by_land(self):
        self.assertEqual(shares([("97035", "41005", 75), ("97035", "41051", 25)], []),
                         [["97035", "41005", 0.75], ["97035", "41051", 0.25]])

    def test_adds_up_new_york_city(self):
        self.assertEqual(
            shares([("11208", "36047", 60), ("11208", "36081", 30), ("11208", "36059", 10)], []),
            [["11208", "36059", 0.1], ["11208", "36061", 0.9]])

    def test_uses_connecticut_planning_regions(self):
        self.assertEqual(
            shares([("06076", "09013", 5)], [("06076", "09110", 90), ("06076", "09150", 10)]),
            [["06076", "09110", 0.9], ["06076", "09150", 0.1]])
        with self.assertRaises(ValueError):
            shares([("06076", "09013", 5)], [])

    def test_names(self):
        self.assertEqual(county_name("Clackamas", "County"), "Clackamas County")
        self.assertEqual(county_name("Alexandria", "city"), "City of Alexandria")
        self.assertEqual(county_name("Carson City", ""), "Carson City")


if __name__ == "__main__":
    unittest.main()
