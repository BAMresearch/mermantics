# Pattern Design Lab: example RDF

The lab's Examples tab generates a separate RDF graph for each example dataset.
Inspect the read-only Turtle preview, and use **Download Turtle** to export that
dataset as a `.ttl` file. The preview is read-only and updates when declarations,
references or dataset content change. It is not stored in the Mermaid document,
autosave or undo history. The saved source remains version 1
`%% mermantics-examples` metadata. Other sections preserve this metadata and do
not show RDF previews.

## Explicit content only

Each graph includes valid shared declarations and only its own dataset content:

| Explicit entry | Generated triples |
| --- | --- |
| Class declaration | Class IRI `rdf:type owl:Class` |
| Object property declaration | Property IRI `rdf:type owl:ObjectProperty` |
| Datatype property declaration | Property IRI `rdf:type owl:DatatypeProperty` |
| Individual | Individual IRI `rdf:type owl:NamedIndividual`, plus `rdf:type` for each explicitly selected class |
| Object assertion | Subject IRI, property IRI, object individual IRI |
| Literal assertion | Subject IRI, property IRI, literal with the property's declared XSD datatype |

These OWL types are declarations only. Generation adds no domain, range,
subclass, labels, inferred membership or other axioms. There is no reasoning.
In particular, queries do not see subclass membership, even if a diagram arrow
visually expresses it. Shapes, names and labels never supply formal meaning.
The label used to disambiguate parallel property arrows only identifies the
explicitly chosen arrow; it does not become an RDF term or label.

## Stable IRIs

The panel and Turtle show these three prefixes, alongside `rdf:`, `owl:` and
`xsd:` for declaration and datatype vocabulary:

```turtle
@prefix : <https://example.invalid/mermantics/>.
@prefix p: <https://example.invalid/mermantics/property/>.
@prefix i: <https://example.invalid/mermantics/individual/>.
```

- Classes use box IDs: box `Person` becomes `:Person`.
- Properties use property declaration IDs: property `Age` becomes `p:Age`.
- Individuals use individual IDs: individual `Alice` becomes `i:Alice`.

Each ID is encoded separately as a UTF-8 percent-encoded path segment. ASCII
letters, digits, `_` and `-` remain unchanged; all other characters are encoded
with uppercase hexadecimal escapes. For example, `a/b %é` becomes
`a%2Fb%20%25%C3%A9`. No Unicode normalization or case folding occurs. Invalid
Unicode IDs are diagnosed and omitted. Separate paths keep classes, properties
and individuals distinct even when their IDs are identical. Display renames do
not change IRIs. The generated-IRI list shows the exact mapping.

Individual IRIs intentionally exclude dataset IDs. Alice in dataset A and Alice
in dataset B both use `i:Alice`. Generate and query datasets independently so the
same query can address Alice in either dataset. Combining their downloaded RDF
would merge statements about that IRI. The `example.invalid` namespace is an
identifier, not a source to fetch; generation makes no network requests.

Example content:

```turtle
:Person a owl:Class.
p:Age a owl:DatatypeProperty.
i:Alice a owl:NamedIndividual, :Person;
    p:Age "007"^^xsd:integer.
```

Literals keep their exact lexical text, including leading zeroes, explicit signs
and boolean `0`/`1`. Supported declared types remain `xsd:string`, `xsd:integer`,
`xsd:decimal` and `xsd:boolean`. Turtle escaping may change how text is displayed
on disk, but parsing it preserves the literal's value and datatype.

## Omissions

The preview lists invalid entries under **Omitted from RDF**. Missing references,
ambiguous property bindings, invalid literal values, property/object kind
mismatches and datatype placeholders also declared as classes cause the affected
entry to be omitted. An individual with any invalid class is omitted entirely;
assertions referencing an omitted individual or property are omitted too. Valid
independent entries remain in the graph. Original metadata is never repaired or
deleted by generation.

Undeclared boxes and arrows produce no triples and are listed separately under
**Undeclared diagram elements**. A datatype property's target box can be an
intentional visual value placeholder; it need not be a declared class. Property
endpoints are not interpreted as domain or range constraints.

This phase adds no SPARQL engine or executable competency questions.
