"""A regional phrase can bound a search. It cannot locate or credit a ship."""

import unittest

import area


class Broad(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.labels = area.vocabulary()

    def read(self, words):
        return area.cue(words, self.labels)

    def test_opening_and_context(self):
        for s, label in [
            (
                "The cargo ship foundered in the North Sea. She was en route to France.",
                "North Sea",
            ),
            (
                "The schooner ran aground at Example Beach, County Wexford, Ireland.",
                "County Wexford",
            ),
            ("The trawler ran aground on the north coast of England.", "England"),
            (
                'The tanker sank in the <a href="./Red_Sea">Red Sea</a> off Example Island.<sup>12</sup>',
                "Red Sea",
            ),
            ("The liner went ashore at Example Island, Newfoundland.", "Newfoundland"),
        ]:
            self.assertEqual(self.read(s)[-1], label)

    def test_not_an_event_water(self):
        for words in [
            "The second vessel was from France.",
            "The steamer’s cargo was lost in Ireland.",
            "A photograph of a ship wrecked in the North Sea.",
            "The ship was at sea bound for Spain.",
            "The schooner was lost at sea while travelling to Wales.",
            "The ship was wrecked at an unknown place in Newfoundland.",
            "The ship was wrecked on a voyage to France.",
            "The ship ran aground on her way to France.",
            "The ship was stranded in the Black Sea or the Baltic Sea.",
            "The ship left Canada and capsized en route to Ireland.",
            "The ship ran aground off France and sank in Ireland.",
            "The ship ran aground off France, reportedly.",
            "The ship was stranded on a reef. The crew reached Scotland.",
            "The ship sank off the coast of France? It may have been Spain.",
            "The ship sank at a port, Germany, after grounding in Denmark.",
            "The launch went aground near the pier. She later sank near the coast of France.",
            "The schooner sank after a collision with a tug in Canada.",
            "The ship sank in the shadow of the ship, Spain.",
            "The ship sank in August off Norway.",
            "The ship struck a ship from Portugal.",
            "The vessel was sunk in the Pacific Ocean, according to reports.",
            "The ferry ran aground near the port of rescue, Greece.",
            "The ship sank in the Great Lakes, possibly the last month.",
            "The ship ran aground in Scotland, France.",
            "The ship was abandoned near France.",
            "The wreck was found near Japan.",
            "The ship sank in Baltic waters. A nearby coastguard launched from Germany.",
            "The ship sank in the Irish Sea at 1°.",
            "The ship ran aground off Marker, Georgia.",
            "The ship was driven ashore at Example Dock, Victoria.",
            "The vessel capsized near the rescue vessel, France.",
            "The steamer was last seen in the Pacific.",
            "The ship did not sink in Scotland.",
            "The ferry ran aground at Portsville. A second typhoon was reported off Japan.",
            "Her remains were sold in France.",
        ]:
            self.assertIsNone(self.read(words), words)


if __name__ == "__main__":
    unittest.main()
