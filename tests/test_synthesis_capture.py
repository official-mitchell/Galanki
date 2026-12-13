import unittest

from synthesis_capture import FIXTURES, apply_corrections, capture, current_evidence, term_key


def section_titles(blocks, indices):
    return [
        term_key(blocks[index]["section"][-1])
        for index in indices if blocks[index]["section"]
    ]


class CorrectionTests(unittest.TestCase):
    def test_narrr_corrections_change_current_entries_and_keep_provenance(self):
        fixture = next(FIXTURES.glob("*NARRR*.md"), None)
        if fixture is None:
            self.skipTest("Local NARRR fixture is unavailable")

        blocks, leads = capture(fixture.read_text(encoding="utf-8-sig").splitlines())
        resolved = apply_corrections(blocks, leads)
        current = section_titles(blocks, resolved["current"])
        previous = section_titles(blocks, leads)
        retired = {
            "narr", "third form", "complicity thermometer",
            "greatest responsibility", "hybrid tribunal", "reintegration",
        }
        self.assertLessEqual(retired, set(previous))
        self.assertTrue(retired.isdisjoint(current))
        self.assertEqual(current.count("narrr"), 2)  # Definition and its qualification block.
        for term in ("conditional reintegration", "dual-record model"):
            self.assertIn(term, current)

        edits = {item["term"]: item for item in resolved["edits"]}
        for term, action, target in (
            ("narr", "replace", "narrr"),
            ("third form", "merge", "narrr"),
            ("reintegration", "merge", "conditional reintegration"),
            ("command responsibility", "amend", None),
            ("redemption", "amend", None),
        ):
            self.assertEqual((edits[term]["action"], edits[term]["target"]), (action, target))
        for term in ("complicity thermometer", "greatest responsibility", "hybrid tribunal"):
            self.assertEqual(edits[term]["action"], "retire")
        for item in edits.values():
            evidence = blocks[item["passage"]]
            self.assertEqual(evidence["role"], "user")
            self.assertLessEqual(evidence["start"], item["line"])
            self.assertLessEqual(item["line"], evidence["end"])

        starts = {blocks[index]["start"] for index in resolved["current"]}
        self.assertLessEqual({1075, 1077, 1090, 1092, 1098, 1100, 1106, 1108}, starts)
        self.assertNotIn(129, starts)  # Earlier NARRR definition is still in the index.
        self.assertIn(129, {block["start"] for block in blocks})

    def test_only_explicit_user_edits_targeting_known_entries_take_effect(self):
        source = """## Response:
# Retired
Original entry.
# Retired Later
An unrelated entry with a similar name.
# Keep
Keep this.

Remove Keep.
## Prompt:
```markdown
Remove Keep.
```

> Remove Keep.

Remove Unknown.
Remove Retired.
## Response:
# Retired
Later assistant mentions the old entry again.
# Keep
Still current."""
        lines = source.splitlines()
        blocks, leads = capture(lines)
        resolved = apply_corrections(blocks, leads)
        self.assertEqual([edit["term"] for edit in resolved["edits"]], ["retired"])
        self.assertCountEqual(
            section_titles(blocks, resolved["current"]),
            ["retired later", "keep", "keep"],
        )
        user_evidence = [row for row in current_evidence(blocks, resolved) if row["role"] == "user"]
        self.assertEqual(
            [lines[row["start"] - 1:row["end"]] for row in user_evidence],
            [["Remove Retired."]],
        )


if __name__ == "__main__":
    unittest.main()
