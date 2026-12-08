import { useEffect, useMemo, useState } from "react";
import type { Arrow, Box } from "./model.js";
import type { Dataset, Examples } from "./examples.js";
import { datasetRdf, datasetTurtle, type DatasetRdf } from "./examplesRdf.js";

export function RdfPreview({ data, dataset, boxes, arrows }: {
  data: Examples; dataset: Dataset; boxes: Box[]; arrows: Arrow[];
}) {
  const rdf = useMemo(() => datasetRdf(data, dataset, boxes, arrows), [data, dataset, boxes, arrows]);
  const [preview, setPreview] = useState<{ rdf: DatasetRdf; text?: string; error?: string }>();
  useEffect(() => {
    let current = true;
    void datasetTurtle(rdf.quads).then(text => {
      if (current) setPreview({ rdf, text });
    }, error => {
      if (current) setPreview({ rdf, error: String(error) });
    });
    return () => { current = false; };
  }, [rdf]);
  const ready = preview?.rdf === rdf ? preview : undefined;
  return <section aria-label={`RDF for ${dataset.name || dataset.id}`}>
    <h4>Turtle preview</h4>
    <p>Declarations and explicit dataset content only. No inference: queries do not see subclass membership.
      Each dataset is separate; the same individual local name has the same IRI in every dataset.</p>
    <details><summary>Generated IRIs</summary><ul>
      {rdf.iris.map(v => <li key={`${v.kind}:${v.id}`}>{v.kind} {v.id}: <code>{v.iri}</code></li>)}
    </ul></details>
    {rdf.omitted.length > 0 && <div role="status"><h5>Omitted from RDF</h5><ul>
      {rdf.omitted.map((d, index) => <li key={index}>{d.location}: {d.message}</li>)}
    </ul></div>}
    {rdf.undeclared.length > 0 && <details><summary>Undeclared diagram elements (no triples)</summary><ul>
      {rdf.undeclared.map((d, index) => <li key={index}>{d.location}: {d.message}</li>)}
    </ul></details>}
    {rdf.subclasses.length > 0 && <details><summary>Subclass arrows: not part of the RDF in this phase</summary><ul>
      {rdf.subclasses.map((description, index) => <li key={index}>{description}</li>)}
    </ul></details>}
    {ready?.error ? <p role="alert">Could not generate Turtle: {ready.error}</p> : ready?.text !== undefined ? <>
      <pre aria-label={`Turtle for ${dataset.id}`}>{ready.text}</pre>
      <a download={`mermantics-${dataset.id.replace(/[^a-zA-Z0-9_-]/g, "_")}.ttl`}
        href={`data:text/turtle;charset=utf-8,${encodeURIComponent(ready.text)}`}>Download Turtle for {dataset.name || dataset.id}</a>
    </> : <p>Generating Turtle…</p>}
  </section>;
}
