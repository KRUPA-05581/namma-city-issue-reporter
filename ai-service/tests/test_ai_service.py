import unittest
from app.classifiers import CivicAiEngine, check_text_spam, cosine_similarity


class TestAiService(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = CivicAiEngine()

    def test_english_pothole_hint(self) -> None:
        result = self.engine.analyze("Deep pothole near metro", "Road crater causing bike skids", None)
        self.assertEqual(result["suggested_category_id"], 1)
        self.assertFalse(result["is_likely_spam"])
        self.assertIsNone(result["confidence"])  # Honest: no fake ML confidence in fallback mode

    def test_kannada_garbage_hint(self) -> None:
        result = self.engine.analyze("ಕಸದ ರಾಶಿ", "ಮೆಟ್ರೋ ಹತ್ತಿರ ಕಸ ಮತ್ತು ತ್ಯಾಜ್ಯ ಸಂಗ್ರಹವಾಗಿದೆ", None)
        self.assertEqual(result["suggested_category_id"], 2)
        self.assertFalse(result["is_likely_spam"])

    def test_kanglish_water_leak_hint(self) -> None:
        result = self.engine.analyze("Neeru leak on main road", "Heavy water leak near charandi", None)
        self.assertEqual(result["suggested_category_id"], 3)
        self.assertFalse(result["is_likely_spam"])

    def test_spam_detection_does_not_penalize_kannada(self) -> None:
        is_spam, _ = check_text_spam("ನೀರು ಇಲ್ಲ", "ನಮ್ಮ ಬೀದಿಯಲ್ಲಿ ನಾಲ್ಕು ದಿನಗಳಿಂದ ಕುಡಿಯುವ ನೀರು ಇಲ್ಲ")
        self.assertFalse(is_spam)

    def test_spam_detection_catches_short_or_repeated(self) -> None:
        self.assertTrue(check_text_spam("hi", "ok")[0])
        self.assertTrue(check_text_spam("aaaaaaaaaa", "test spam message")[0])

    def test_cosine_similarity(self) -> None:
        self.assertAlmostEqual(cosine_similarity([1.0, 0.0], [1.0, 0.0]), 1.0, places=4)
        self.assertAlmostEqual(cosine_similarity([1.0, 0.0], [0.0, 1.0]), 0.0, places=4)


if __name__ == "__main__":
    unittest.main()
