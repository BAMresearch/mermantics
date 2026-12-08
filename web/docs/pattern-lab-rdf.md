# Pattern Design Lab: example RDF

The lab's Examples tab generates a separate RDF graph for each example dataset.
Inspect the read-only Turtle preview and use **Download Turtle** to export that
dataset as a `.ttl` file. The preview updates when declarations, references,
display names or dataset content change. It is not stored in the Mermaid
document, autosave or undo history. The saved source remains version 1
`%% mermantics-examples` metadata. Other sections preserve this metadata and do
not show RDF previews.

## Explicit content and annotations

Each graph includes valid shared declarations and only its own dataset content:

| Explicit entry | Generated triples |
| --- | --- |
| Class declaration | Class IRI `rdf:type owl:Class` |
| Object property declaration | Property IRI `rdf:type owl:ObjectProperty` |
| Datatype property declaration | Property IRI `rdf:type owl:DatatypeProperty` |
| Individual | Individual IRI `rdf:type owl:NamedIndividual`, plus `rdf:type` for each explicitly selected class |
| Object assertion | Subject IRI, property IRI, object individual IRI |
| Literal assertion | Subject IRI, property IRI, literal with the property's declared XSD datatype |

Current display names also supply `rdfs:label` annotations: the box name for a
class, resolved arrow text for a property, and individual name for an individual.
Empty or whitespace-only names give no label. Labels are annotations for people,
not formal meaning. Renaming changes the label, never the IRI. The `label` field
in property metadata still identifies a particular parallel arrow; it is not a
second editable copy of the RDF label.

These OWL types are declarations only. Generation adds no domain, range,
subclass, inferred membership or other axioms. There is no reasoning. Queries
do not see subclass membership, even if a diagram arrow visually expresses it.
Shapes, names and labels never supply formal meaning.

## Explicit IRI local names

Class declarations, property declarations and individuals each accept an
optional string `iri` field: the local name appended to that kind's namespace.
If absent, the class uses its box ID, or the property/individual uses its ID.
Old version 1 lines without `iri` continue to load and save unchanged.

When declaring a class or property or adding an individual, the panel initializes
`iri` from the current display name using `makeId` rules: normalize accents,
join alphanumeric words with initial capitals, ensure a Mermaid-safe start and
avoid reserved IDs. A numeric suffix avoids already-used local names of the same
kind. For example, a box created with ID `Concept` and renamed `Person` before
being declared gets `{ "box": "Concept", "iri": "Person" }` and IRI `:Person`.

Each entry shows its full IRI and an editable local-name field. After creation,
this stored field is independent of the display name. RDF generation uses only
the stored local name (or legacy ID fallback), never the current label. Local
name edits are saved in the Mermaid metadata and participate in undo/redo and
recovery. Editing displays a reminder: **queries that use the old IRI no longer
match**. References between entries still use their stable IDs.

Local names must be nonempty and unique among classes, among properties, and
among individuals within each dataset. Explicit names are checked against
legacy ID fallbacks too. All entries sharing a duplicate name are diagnosed and
omitted, rather than choosing a winner. Empty/duplicate strings remain saved and
recoverable so they can be repaired; a non-string `iri` is a schema error and is
rejected by strict recovery. Edited names may contain punctuation and Unicode;
they are percent-encoded, not silently rewritten with `makeId`.

The panel and Turtle show these prefixes, alongside `rdf:`, `owl:`, `rdfs:` and
`xsd:` for declaration, annotation and datatype vocabulary:

```turtle
@prefix : <https://example.invalid/mermantics/>.
@prefix p: <https://example.invalid/mermantics/property/>.
@prefix i: <https://example.invalid/mermantics/individual/>.
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#>.
```

Each local name is encoded separately as a UTF-8 percent-encoded path segment.
ASCII letters, digits, `_` and `-` remain unchanged; all other characters are
encoded with uppercase hexadecimal escapes. For example, `a/b %é` becomes
`a%2Fb%20%25%C3%A9`. Encoding performs no normalization or case folding. Invalid
Unicode is diagnosed. Separate paths keep classes, properties and individuals
distinct even when their local names are identical. The generated-IRI list shows
the exact mapping.

Individual IRIs exclude dataset IDs. An individual with local name `Alice` in
dataset A and one with local name `Alice` in dataset B both use `i:Alice`.
Generate and query datasets independently so the same query can address Alice
in either dataset. Combining their downloaded RDF would merge statements about
that IRI. The namespace identifies data and is never fetched. There is no
configurable namespace or `owl:Ontology` header in this phase.

Example content:

```turtle
:Person a owl:Class; rdfs:label "Person".
p:Age a owl:DatatypeProperty; rdfs:label "age".
i:Alice a owl:NamedIndividual, :Person; rdfs:label "Alice";
    p:Age "007"^^xsd:integer.
```

Literals keep their exact lexical text, including leading zeroes, explicit signs
and boolean `0`/`1`. Supported declared types remain `xsd:string`, `xsd:integer`,
`xsd:decimal` and `xsd:boolean`. Turtle escaping or numeric shorthand may change
the spelling on disk, but parsing preserves the literal's value and datatype.

## Omissions

**Omitted from RDF** lists invalid entries: missing references, ambiguous property
bindings, invalid local names/literals, property/object kind mismatches and
datatype placeholders also declared as classes. An individual with any invalid
class is omitted entirely; assertions referencing omitted individuals or
properties are omitted too. Valid independent entries remain. Original metadata
is never repaired or deleted by generation. Malformed Unicode display labels
are omitted with an annotation diagnostic, while valid declarations remain.

Undeclared boxes and relation arrows produce no triples and are listed separately.
Arrows use human-readable descriptions: `source name → target name: arrow text`,
not internal arrow IDs. Subclass arrows have a separate list headed **Subclass
arrows: not part of the RDF in this phase**. No `rdfs:subClassOf` is emitted.
A datatype property's target box can be an intentional visual value placeholder;
it need not be a declared class. Property endpoints are not domain/range constraints.

This phase adds no SPARQL engine or executable competency questions.
