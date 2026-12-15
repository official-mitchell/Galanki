"""Offline baseline for Galanki's Markdown capture and synthesis evaluation.

Run from the repository root with python3 tests/synthesis_capture.py.
Pass --require-regressions to fail when the current output misses a required case.
The ignored fixture directory also holds the corpus-specific rubric and output.
"""

import argparse
import hashlib
import json
import re
from collections import Counter
from itertools import groupby
from pathlib import Path


FIXTURES = Path(__file__).resolve().parent / "fixtures" / "local"
TURN = re.compile(r"## (Prompt|Response):\s*")
HEADING = re.compile(r" {0,3}(#{1,6})[ \t]+(.+?)\s*")
TIMESTAMP = re.compile(r"\d{1,2}/\d{1,2}/\d{4}, \d{1,2}:\d{2}:\d{2} [AP]M(?: · .*)?")
FENCE = re.compile(r" {0,3}(`{3,}|~{3,})(.*)")
RULE = re.compile(r" {0,3}(?:-{3,}|\*{3,}|_{3,})\s*")
PROVENANCE = re.compile(r"\s+[💡🔬🛠️📖]+$")
DEFINITION = re.compile(r"^\*\*(?P<term>[^*\n]+)\*\*\s+\\?\([a-z]+\.\)", re.I)
QUALIFICATION = re.compile(
    r"\b(?:conditional (?:on|upon)|depends? on|only (?:if|when)|intensified when|"
    r"can counteract|does not imply)\b",
    re.I,
)
APPLICATION = re.compile(r"\bapply\s+\*\*([^*\n]+)\*\*", re.I)
TEST_HEADING = re.compile(r"\b(?:test|check)\s*[.?!]?$", re.I)
SCENARIO = re.compile(r"^(?:Imagine|Consider|Suppose)\b", re.I)
CONSEQUENCE = re.compile(r"^(?:If|Unless)\b", re.I)
EDITS = (
    ("replace", re.compile(
        r"\b(?P<term>[\w-]+) (?:was|must(?:'ve| have) been) a miss?pelling\.\s+"
        r"(?P<target>[\w-]+) is the only (?:definition|term|form) that remains\b", re.I,
    )),
    ("merge", re.compile(
        r'(?:^|(?<=\.)\s+)["“](?P<term>[^"”]+)["”] should (?:simply )?be part of (?P<target>[^.!?]+)', re.I,
    )),
    ("merge", re.compile(
        r"^We(?:'ll| will) consolidate to (?P<target>.+?) so remove (?P<term>[^.!?]+)", re.I,
    )),
    ("retire", re.compile(r"^Remove (?P<term>[^;.!?]+)", re.I)),
    ("amend", re.compile(r"^(?:Correction for|Revise) (?P<term>[^:]+):", re.I)),
)


def capture(lines):
    """Index blocks and take the first response block in each section."""
    blocks, leads, headings = [], [], []
    role, turn, start, fence = "unknown", 0, None, None
    first = True

    def finish(end):
        nonlocal start, first
        if start is None:
            return
        block = {
            "start": start,
            "end": end,
            "role": role,
            "turn": turn,
            "section": [title for _, title in headings],
            "text": "\n".join(lines[start - 1:end]),
        }
        blocks.append(block)
        if first and role == "assistant":
            leads.append(len(blocks) - 1)
        first = False
        start = None

    for number, line in enumerate(lines, 1):
        marker = FENCE.fullmatch(line)
        if fence:
            if marker and marker[1].startswith(fence) and not marker[2].strip():
                fence = None
            continue
        if marker:
            if start is None:
                start = number
            fence = marker[1]
            continue
        if match := TURN.fullmatch(line):
            finish(number - 1)
            role = {"Prompt": "user", "Response": "assistant"}[match[1]]
            turn += 1
            headings.clear()
            first = True
        elif match := HEADING.fullmatch(line):
            finish(number - 1)
            level = len(match[1])
            while headings and headings[-1][0] >= level:
                headings.pop()
            headings.append((level, match[2]))
            first = True
        elif not line.strip() or TIMESTAMP.fullmatch(line) or RULE.fullmatch(line):
            finish(number - 1)
        elif start is None:
            start = number
    finish(len(lines))
    return blocks, leads


def term_key(value):
    return PROVENANCE.sub("", value).strip(' *_"“”`').casefold()


def definition_qualifications(blocks, current):
    """Link a definition to an immediately following caveat in its own section."""
    qualifications = {}
    for index in sorted(current):
        definition = blocks[index]
        if not DEFINITION.match(definition["text"]) or index + 1 == len(blocks):
            continue
        following = blocks[index + 1]
        if (following["role"] == "assistant" and following["turn"] == definition["turn"]
                and following["section"] == definition["section"]
                and not FENCE.match(following["text"])
                and QUALIFICATION.search(following["text"])):
            qualifications[index] = index + 1
    return qualifications


def concept_key(term):
    return term_key(term).removeprefix("principle of ")


def test_passages(section):
    """Select the scenario, its question, and the immediate failure condition."""
    start = next((i for i, (_, block) in enumerate(section) if SCENARIO.match(block["text"])), None)
    if start is None:
        return []
    for end in range(start + 1, len(section)):
        if section[end][1]["text"].rstrip("* \t").endswith("?"):
            end += 1
            if end < len(section) and CONSEQUENCE.match(section[end][1]["text"]):
                end += 1
            return [index for index, _ in section[start:end]]
    return []


def definition_tests(blocks, current, state):
    """Link named applications and diagnostic tests under the same parent heading."""
    definitions = {}
    for index in sorted(current):
        if match := DEFINITION.match(blocks[index]["text"]):
            term = match["term"]
            revised_turn = state.get(term_key(term), (None, 0))[1]
            definitions[concept_key(term)] = (index, revised_turn)

    applications = {}
    tests = []
    for (role, turn, headings), section in groupby(
        enumerate(blocks),
        key=lambda item: (item[1]["role"], item[1]["turn"], tuple(item[1]["section"])),
    ):
        if role != "assistant" or len(headings) < 2:
            continue
        section = list(section)
        sibling_applications = applications.setdefault((turn, headings[:-1]), {})
        if len(sibling_applications) == 1 and TEST_HEADING.search(headings[-1]):
            concept, application = next(iter(sibling_applications.items()))
            if linked := definitions.get(concept):
                definition, revised_turn = linked
                if turn > revised_turn and (passages := test_passages(section)):
                    tests.append({"definition": definition, "application": application, "passages": passages})

        for index, block in section:
            if FENCE.match(block["text"]):
                continue
            for match in APPLICATION.finditer(block["text"]):
                sibling_applications[concept_key(match[1])] = index
    return tests


def apply_corrections(blocks, leads):
    """Resolve explicit, in-document editorial changes to known headings."""
    lead_terms = {
        index: term_key(blocks[index]["section"][-1])
        for index in leads if blocks[index]["section"]
    }
    first_seen = {}
    for index, term in lead_terms.items():
        first_seen.setdefault(term, index)

    state, edits = {}, []
    for index, block in enumerate(blocks):
        if block["role"] != "user":
            continue
        fence = None
        for offset, line in enumerate(block["text"].split("\n")):
            if fence:
                marker = FENCE.fullmatch(line)
                if marker and marker[1].startswith(fence) and not marker[2].strip():
                    fence = None
                continue
            if marker := FENCE.fullmatch(line):
                fence = marker[1]
                continue
            statement = re.sub(r"^\s*(?:[•*-]\s+)?", "", line)
            matches = [(match, action) for action, pattern in EDITS for match in pattern.finditer(statement)]
            for match, action in sorted(matches, key=lambda edit: edit[0].start()):
                term = term_key(match["term"])
                target = term_key(match.groupdict().get("target", ""))
                if first_seen.get(term, index) >= index:
                    continue
                if target and (term == target or target not in first_seen):
                    continue
                edit = {
                    "action": action, "term": term, "target": target or None,
                    "passage": index, "line": block["start"] + offset, "turn": block["turn"],
                }
                edits.append(edit)
                if action == "amend":
                    state[term] = ("updated", block["turn"])
                else:
                    state[term] = ("retired", block["turn"])
                    if target:
                        state[target] = ("updated", block["turn"])

    current = set(leads) - {index for index, term in lead_terms.items() if term in state}
    revised_sections = {}
    for index, term in lead_terms.items():
        block = blocks[index]
        if state.get(term) == ("updated", block["turn"] - 1):
            revised_sections[(block["turn"], tuple(block["section"]))] = term
    for index, block in enumerate(blocks):
        section = (block["turn"], tuple(block["section"]))
        if block["role"] == "assistant" and section in revised_sections:
            current.add(index)
    qualifications = definition_qualifications(blocks, current)
    tests = definition_tests(blocks, current, state)
    current.update(qualifications.values())
    for test in tests:
        current.add(test["application"])
        current.update(test["passages"])
    return {
        "current": sorted(current),
        "correction_evidence": sorted({edit["passage"] for edit in edits}),
        "qualifications": qualifications,
        "tests": tests,
        "edits": edits,
    }


def current_evidence(blocks, resolved):
    evidence = [blocks[index] for index in resolved["current"]]
    accepted_lines = {}
    for edit in resolved["edits"]:
        accepted_lines.setdefault(edit["passage"], set()).add(edit["line"])
    for index, lines in accepted_lines.items():
        block = blocks[index]
        start = end = None
        for line in sorted(lines):
            if end is not None and line != end + 1:
                evidence.append({"role": block["role"], "start": start, "end": end})
                start = None
            if start is None:
                start = line
            end = line
        evidence.append({"role": block["role"], "start": start, "end": end})
    return evidence


def coverage(probe, passages):
    """Count a facet when all lines of one of its evidence spans survive."""
    facets = []
    for alternatives in probe["facets"]:
        matches = []
        for key, start, end, role in alternatives:
            if any(row["role"] == role and row["start"] <= start <= end <= row["end"]
                   for row in passages[key]):
                matches.append([key, start, end, role])
        facets.append(matches)
    return facets


def run(require_regressions=False):
    rubric = json.loads((FIXTURES / "capture-probes.json").read_text(encoding="utf-8"))
    passages, source_info, selections, lead_groups, corrected = {}, {}, {}, {}, {}
    for key, source in rubric["sources"].items():
        path, = sorted(FIXTURES.glob(source["pattern"]))
        raw = path.read_bytes()
        digest = hashlib.sha256(raw).hexdigest()
        if digest != source["sha256"]:
            raise ValueError(f"Source changed since the rubric was written: {path.name}")
        lines = raw.decode("utf-8-sig").splitlines()
        blocks, leads = capture(lines)
        for i, block in enumerate(blocks):
            start, end = block["start"], block["end"]
            if block["text"].split("\n") != lines[start - 1:end]:
                raise ValueError(f"Source passage mismatch in {path.name}:{start}-{end}")
            if i and blocks[i - 1]["end"] >= start:
                raise ValueError(f"Overlapping passages in {path.name}:{start}-{end}")
        for index in leads:
            normalized = " ".join(blocks[index]["text"].split()).casefold()
            lead_groups.setdefault(normalized, []).append([key, index])
        passages[key] = blocks
        selections[key] = [blocks[index] for index in leads]
        corrected[key] = apply_corrections(blocks, leads)
        source_info[key] = {
            "file": path.name,
            "sha256": digest,
            "lines": len(lines),
            "blocks_by_role": dict(Counter(block["role"] for block in blocks)),
            "lead_passages": len(leads),
        }

    revised_evidence = {key: current_evidence(passages[key], result) for key, result in corrected.items()}
    results = []
    for probe in rubric["probes"]:
        indexed = coverage(probe, passages)
        previous = coverage(probe, selections)
        surfaced = coverage(probe, revised_evidence)
        if not all(indexed):
            raise ValueError(f"Missing or misattributed evidence for {probe['name']}: {indexed}")
        status = "full" if all(surfaced) else "partial" if any(surfaced) else "missing"
        previous_status = "full" if all(previous) else "partial" if any(previous) else "missing"
        results.append({
            "name": probe["name"], "status": status, "previous_status": previous_status,
            "indexed": indexed, "surfaced": surfaced, "previously_surfaced": previous,
        })
    regressions = {}
    for case in rubric["regressions"]:
        if not all(coverage(case, passages)):
            raise ValueError(f"Missing or misattributed regression evidence for {case['name']}")
        surfaced = coverage(case, revised_evidence)
        regressions[case["name"]] = [
            label for label, matches in zip(case["facet_labels"], surfaced, strict=True) if not matches
        ]

    output = {
        "sources": source_info,
        "probe_totals": dict(Counter(result["status"] for result in results)),
        "previous_probe_totals": dict(Counter(result["previous_status"] for result in results)),
        "probes": results,
        "unmet_regression_requirements": regressions,
        "lead_groups": list(lead_groups.values()),
        "corrected": corrected,
        "passages": passages,
    }
    target = FIXTURES / "capture-baseline.json"
    target.write_text(json.dumps(output, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "sources": source_info,
        "probe_totals": output["probe_totals"],
        "previous_probe_totals": output["previous_probe_totals"],
        "indexed_facets": sum(len(result["indexed"]) for result in results),
        "surfaced_facets": sum(sum(map(bool, result["surfaced"])) for result in results),
        "previously_surfaced_facets": sum(sum(map(bool, result["previously_surfaced"])) for result in results),
        "detected_edits": {key: len(result["edits"]) for key, result in corrected.items()},
        "unmet_regression_requirements": regressions,
        "lead_occurrences": sum(map(len, lead_groups.values())),
        "distinct_leads": len(lead_groups),
    }, indent=2))
    print(f"Full output: {target}")
    return int(require_regressions and any(regressions.values()))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--require-regressions", action="store_true",
                        help="exit with status 1 if a required case is not fully surfaced")
    raise SystemExit(run(parser.parse_args().require_regressions))
