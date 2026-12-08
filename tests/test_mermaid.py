"""Parser tests. No Java or network needed."""

import json
from pathlib import Path

import pytest

from mermantics import mermaid

FIXTURES = Path(__file__).parent / "fixtures"


def parse(text):
    return mermaid.parse(text)


def test_frontmatter_header_comments_and_styles_are_skipped():
    d = parse(
        "---\nconfig:\n  flowchart:\n    nodeSpacing: 50\n---\n"
        "flowchart TB\n%% a comment\nA[\"x\"]\nclassDef base fill:#fff\nstyle A fill:#000\n"
        "linkStyle 0 stroke:#f00\nclick A callback\nsubgraph S\nend\ndirection LR\n"
    )
    assert list(d.nodes) == ["A"]
    assert d.findings == []


@pytest.mark.parametrize("line,label", [
    ('A["quoted <b>label</b>"]', "quoted <b>label</b>"),
    ("A[plain label]", "plain label"),
    ('A("round")', "round"),
    ('A{"rhombus"}', "rhombus"),
    ('A[["subroutine"]]', "subroutine"),
    ('A(["stadium"])', "stadium"),
    ('A(("circle"))', "circle"),
    ('A{{"hexagon"}}', "hexagon"),
    ('A[("database")]', "database"),
    ('A>"flag"]', "flag"),
    ('A["with ] bracket inside"]', "with ] bracket inside"),
])
def test_node_shapes(line, label):
    d = parse(f"flowchart TB\n{line}\n")
    assert d.nodes["A"].label == label
    assert d.findings == []


def test_node_style_class_inline_and_class_statement():
    d = parse('flowchart TB\nA["a"]:::local\nB["b"]\nC["c"]\nclass B,C vocab\n')
    assert d.nodes["A"].css == {"local"}
    assert d.nodes["B"].css == {"vocab"}
    assert d.nodes["C"].css == {"vocab"}


@pytest.mark.parametrize("line,kind,label", [
    ("A --> B", "inherit", ""),
    ("A ---> B", "inherit", ""),
    ("A -->|has part BFO_0000051| B", "relation", "has part BFO_0000051"),
    ('A -- "has part<br>BFO_0000051" --> B', "relation", "has part<br>BFO_0000051"),
    ("A -- has part --> B", "relation", "has part"),
    ("A -.-> B", "relation", ""),
    ('A -. "has part<br>BFO_0000051" .-> B', "relation", "has part<br>BFO_0000051"),
    ("A -. has part .-> B", "relation", "has part"),
    ("A -.->|has part| B", "relation", "has part"),
    ("A ==> B", "relation", ""),
    ('A == "x" ==> B', "relation", "x"),
    ("A:::cls --> B", "inherit", ""),
])
def test_arrows(line, kind, label):
    d = parse(f'flowchart TB\nA["a"]\nB["b"]\n{line}\n')
    assert len(d.edges) == 1
    e = d.edges[0]
    assert (e.src, e.dst, e.kind, e.label) == ("A", "B", kind, label)
    assert d.findings == []


def test_undirected_arrow_is_reported():
    d = parse('flowchart TB\nA["a"]\nB["b"]\nA --- B\n')
    assert d.edges == []
    assert any("without a direction" in f.message for f in d.findings)


def test_unknown_line_is_reported_with_line_number():
    d = parse('flowchart TB\nA["a"]\nthis is not mermaid ???\n')
    assert len(d.findings) == 1
    assert d.findings[0].where == "line 3"


def test_node_only_in_arrow_is_created_and_reported():
    d = parse('flowchart TB\nA["a"]\nA --> B\n')
    assert "B" in d.nodes and not d.nodes["B"].defined
    assert any("only appears in an arrow" in f.message for f in d.findings)


def test_duplicate_node_is_reported():
    d = parse('flowchart TB\nA["a"]\nA["b"]\n')
    assert d.nodes["A"].label == "b"
    assert any("defined twice" in f.message for f in d.findings)


def test_example_diagram_parses_cleanly():
    d = parse((FIXTURES / "simulation-data-model.mmd").read_text())
    assert len(d.nodes) == 25
    assert len(d.edges) == 37
    assert sum(e.kind == "inherit" for e in d.edges) == 22
    assert d.findings == []
    assert d.nodes["CalcType"].css == {"vocab"}
    assert d.nodes["Note"].css == {"note"}


def test_style_class_on_arrow_ends():
    d = parse('flowchart TB\nA["a"]\nB["b"]\nA:::local --> B:::vocab\n')
    assert d.nodes["A"].css == {"local"} and d.nodes["B"].css == {"vocab"}
    assert d.edges[0].kind == "inherit"


# Hand-written expectations shared with the TypeScript suite; not parser output.

STATEMENTS = json.loads((FIXTURES / "mermaid-statements.json").read_text())


@pytest.mark.parametrize("line", STATEMENTS["unsupported"])
def test_unsupported_compound_statements(line):
    d = parse(f'flowchart TB\nKeep["keep"]\n{line}\nAfter["after"]\n')
    assert list(d.nodes) == ["Keep", "After"]
    assert all(not n.css for n in d.nodes.values())
    assert d.edges == []
    assert [(f.level, f.check, f.message, f.where, f.details) for f in d.findings] == [
        ("warning", "parse", STATEMENTS["message"], "line 3", line)
    ]


@pytest.mark.parametrize("case", STATEMENTS["nodes"])
def test_statement_node_compatibility(case):
    d = parse(case["line"])
    node_id = case.get("id", "A")
    assert list(d.nodes) == [node_id]
    assert d.nodes[node_id].label == case["label"]
    assert d.nodes[node_id].css == set(case["css"])
    assert d.edges == []
    assert d.findings == []


@pytest.mark.parametrize("case", STATEMENTS["edges"])
def test_statement_edge_compatibility(case):
    d = parse('A["a"]\nB["b"]\n' + case["line"])
    assert [(e.src, e.dst, e.kind, e.label) for e in d.edges] == [
        ("A", "B", "relation", case["label"])
    ]
    assert d.findings == []


@pytest.mark.parametrize("line", STATEMENTS["chains"])
def test_mixed_chains_with_declared_nodes(line):
    d = parse('flowchart TB\nA["a"]\nB["b"]\nC["c"]\nD["d"]\n' + line)
    assert [(n.id, n.label) for n in d.nodes.values()] == [("A", "a"), ("B", "b"), ("C", "c"), ("D", "d")]
    assert all(not n.css for n in d.nodes.values())
    assert d.edges == []
    assert [(f.level, f.check, f.message, f.where, f.details) for f in d.findings] == [
        ("warning", "parse", STATEMENTS["message"], "line 6", line)
    ]


@pytest.mark.parametrize("case", STATEMENTS["endpoints"])
def test_edge_endpoint_and_label_boundaries(case):
    src, dst = case["src"], case["dst"]
    d = parse(f'{src}["source"]\n{dst}["target"]\n' + case["line"])
    assert list(d.nodes) == [src, dst]
    assert [(e.src, e.dst, e.kind, e.label) for e in d.edges] == [(src, dst, case["kind"], case["label"])]
    assert d.edges[0].line == 3
    assert d.nodes[src].css == set(case["srcCss"])
    assert d.nodes[dst].css == set(case["dstCss"])
    assert d.findings == []


def test_examples_metadata_does_not_change_python_parsing():
    text = 'flowchart TB\nPerson["Person"]\nAgeValue["Age"]\nPerson -. "age" .-> AgeValue\n'
    data = {"version": 1, "classes": [{"box": "Person"}], "properties": [
        {"id": "Age", "source": "Person", "target": "AgeValue", "kind": "datatype", "valueType": "xsd:integer"}
    ], "datasets": []}
    original = parse(text)
    with_examples = parse(text + "%% mermantics-examples " + json.dumps(data) + "\n")
    assert with_examples.nodes == original.nodes
    assert with_examples.edges == original.edges
    assert with_examples.findings == original.findings
    assert "AgeValue" in with_examples.nodes
