import unittest
from membership.gid_lookup import GidLookup, LookupError, public_profile


def profile(**kwargs):
    p = dict(uid="rsynthetic123", displayName="Test", level=40, availableName=True, id="private", mid="private", lastLogined=1)
    p.update(kwargs)
    return {"result": {"friendProfile": p}}


class Tests(unittest.TestCase):
    def setUp(self):
        self.now = 0
        self.calls = []
        self.payload = profile()
        def fetch(gid):
            self.calls.append(gid)
            return self.payload
        self.s = GidLookup(fetch, clock=lambda: self.now)

    def test_invalid(self):
        for q in ("", "1234567", "123456789", "zzzzzzzz", "abcd 123", None):
            with self.assertRaises(LookupError) as e:
                self.s.lookup(q)
            self.assertEqual(e.exception.status, 422)
        self.assertEqual(self.calls, [])

    def test_cache_and_privacy(self):
        expected = {"uid": "rsynthetic123", "name": "Test", "level": 40}
        self.assertEqual(self.s.lookup("ABCD1234"), expected)
        self.assertEqual(self.s.lookup("abcd1234"), expected)
        self.assertEqual(self.calls, ["abcd1234"])
        self.now = 61
        self.s.lookup("abcd1234")
        self.assertEqual(len(self.calls), 2)

    def test_negative_cache(self):
        self.payload = {"result": {"friendProfile": None}}
        self.assertIsNone(self.s.lookup("1234abcd"))
        self.now = 14
        self.assertIsNone(self.s.lookup("1234abcd"))
        self.assertEqual(len(self.calls), 1)
        self.now = 16
        self.s.lookup("1234abcd")
        self.assertEqual(len(self.calls), 2)

    def test_private(self):
        self.assertIsNone(public_profile(profile(availableName=False)))
        self.assertIsNone(public_profile(profile(use=False)))

    def test_malformed(self):
        for data in ({}, {"result": {}}, profile(uid="GG_test"), profile(availableName=None), {"errorCode": 99, "result": {"friendProfile": None}}):
            with self.assertRaises(LookupError) as e:
                public_profile(data)
            self.assertEqual(e.exception.status, 502)

    def test_uid_link_and_no_record(self):
        data = self.s.search("1234abcd", lambda: {"players": {"rsynthetic123": {"name": "Old", "tier": "MASTER"}}})
        self.assertEqual(data["searchMode"], "gid")
        self.assertTrue(data["items"][0]["hasPvpRecord"])
        self.assertEqual(data["items"][0]["name"], "Test")
        data = self.s.search("1234abcd", lambda: {"players": {}})
        self.assertFalse(data["items"][0]["hasPvpRecord"])
        self.assertEqual(data["items"][0]["level"], 40)

    def test_rate_limit(self):
        for i in range(30):
            self.s.lookup(f"{i:08x}")
        self.s.lookup("00000000")
        with self.assertRaises(LookupError) as e:
            self.s.lookup("00000030")
        self.assertEqual(e.exception.status, 429)
        self.assertEqual(len(self.calls), 30)
        self.now = 61
        self.s.lookup("00000030")
        self.assertEqual(len(self.calls), 31)

    def test_transport_error_not_cached(self):
        def timeout(gid):
            raise TimeoutError()
        s = GidLookup(timeout)
        with self.assertRaises(LookupError) as e:
            s.lookup("1234abcd")
        self.assertEqual(e.exception.status, 504)
        self.assertEqual(len(s.cache), 0)

    def test_index_unavailable(self):
        with self.assertRaises(LookupError) as e:
            self.s.search("1234abcd", lambda: {})
        self.assertEqual(e.exception.status, 503)


if __name__ == "__main__":
    unittest.main()
