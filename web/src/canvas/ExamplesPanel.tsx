import { RdfPreview } from "./RdfPreview.js";
import { entityIri, type EntityKind, RDF_PREFIXES } from "./examplesRdf.js";
import { useState, type FormEvent } from "react";
import { makeId, type Arrow, type Box } from "./model.js";
import { binding, localName, examplesDiagnostics, readExamples, resolveProperty, VALUE_TYPES, writeExamples,
  type Assertion, type Dataset, type Examples, type Property, type ValueType } from "./examples.js";

type Choice = { id: string; name: string };
function Pick({ label, value, choices, onChange, name, required = false }: {
  label: string; value?: string; choices: Choice[]; onChange?: (v: string) => void; name?: string; required?: boolean;
}) {
  return <label>{label}<select aria-label={label} name={name} value={value} defaultValue={value === undefined ? "" : undefined}
    required={required} onChange={onChange ? e => onChange(e.target.value) : undefined}>
    <option value="" disabled>Choose…</option>
    {value && !choices.some(c => c.id === value) && <option value={value}>Missing: {value}</option>}
    {choices.map(c => <option key={c.id} value={c.id}>{c.name || c.id}</option>)}
  </select></label>;
}
const form = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return new FormData(e.currentTarget); };
const text = (f: FormData, key: string) => String(f.get(key) ?? "");
const nextId = (name: string, values: { id: string }[]) => makeId(name, new Set(values.map(v => v.id)));

function IriField({ kind, entry, label, onChange }: {
  kind: EntityKind; entry: { iri?: string; id?: string; box?: string }; label: string; onChange: (iri: string) => void;
}) {
  const [edited, setEdited] = useState(false);
  const name = localName(entry);
  let full = "Invalid local name";
  try { if (name.trim()) full = entityIri(kind, name); } catch { /* diagnostic shown by validation */ }
  return <div><label>IRI local name<input aria-label={label} value={name} onChange={e => {
    setEdited(true); onChange(e.target.value);
  }} /></label><code>{full}</code>
    {edited && <p role="status">Queries that use the old IRI no longer match.</p>}
  </div>;
}
const newIri = (name: string, peers: { iri?: string; id?: string; box?: string }[]) => makeId(name, new Set(peers.map(localName)));

export function ExamplesPanel({ line, boxes, arrows, onChange }: {
  line?: string; boxes: Box[]; arrows: Arrow[]; onChange: (line: string | undefined) => void;
}) {
  const { data, error } = readExamples(line);
  const [editError, setEditError] = useState("");
  function change(next: Examples) {
    try {
      const saved = writeExamples(next);
      setEditError("");
      onChange(next.classes.length || next.properties.length || next.datasets.length ? saved : undefined);
    }
    catch { setEditError("This declaration duplicates an existing declaration. Choose a different box or relation."); }
  }
  const boxChoices = boxes.map(b => ({ id: b.id, name: b.data.name || b.id }));
  const boxName = (id: string) => boxChoices.find(b => b.id === id)?.name ?? `Missing: ${id}`;
  const relations = arrows.filter(a => a.data?.kind === "relation");
  const arrowChoices = relations.map(a => ({ id: a.id, name: `${boxName(a.source)} → ${boxName(a.target)}: ${a.data?.words || "(unlabelled)"}` }));
  const classChoices = data.classes.map(c => ({ id: c.box, name: boxName(c.box) }));
  const propertyChoices = data.properties.map(p => ({ id: p.id, name: `${p.id}: ${boxName(p.source)} → ${boxName(p.target)}` }));
  const updateProperty = (id: string, next: Property) => change({ ...data, properties: data.properties.map(p => p.id === id ? next : p) });
  const updateDataset = (next: Dataset) => change({ ...data, datasets: data.datasets.map(d => d.id === next.id ? next : d) });
  if (error) return <section className="examples-panel">
    <p role="alert">{error} The original line is preserved until you remove it.</p>
    <pre>{line}</pre>
    <a download="mermantics-examples.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(line!)}`}>Download original line</a>
    <button type="button" onClick={() => onChange(undefined)}>Remove malformed line</button>
  </section>;
  const diagnostics = examplesDiagnostics(data, boxes, arrows);
  return <section className="examples-panel">
    <p>Boxes and relations start as not formalized. Declare their meaning here. Individuals belong only to example datasets.</p>
    {editError && <p role="alert">{editError}</p>}
    {diagnostics.length > 0 && <div role="status"><h3>Reference and value problems</h3><ul>
      {diagnostics.map((d, i) => <li key={i}>{d.location}: {d.message}</li>)}
    </ul><p>Use the fields below to repair references, or remove the affected entry.</p></div>}
    <h3>Class declarations</h3>
    {data.classes.map(c => <div key={c.box} className="example-entry">
      <Pick label={`Class ${c.box}`} value={c.box} choices={boxChoices} onChange={box => change({ ...data, classes: data.classes.map(v => v === c ? { ...c, box } : v) })} />
      <IriField kind="class" entry={c} label={`IRI local name for class ${c.box}`} onChange={iri => change({ ...data, classes: data.classes.map(v => v === c ? { ...c, iri } : v) })} />
      <button type="button" onClick={() => change({ ...data, classes: data.classes.filter(v => v !== c) })}>Remove class {boxName(c.box)}</button>
    </div>)}
    <form onSubmit={e => { const f = form(e); change({ ...data, classes: [...data.classes, { box: text(f, "box"), iri: newIri(boxes.find(b => b.id === text(f, "box"))?.data.name || "", data.classes) }] }); }}>
      <Pick label="Box to declare as class" name="box" required choices={boxChoices.filter(b => !data.classes.some(c => c.box === b.id))} />
      <button>Declare class</button>
    </form>
    <h3>Property declarations</h3>
    {data.properties.map(p => {
      const resolved = resolveProperty(p, boxes, arrows);
      return <fieldset key={p.id}><legend>{p.id}</legend>
        <IriField kind="property" entry={p} label={`IRI local name for property ${p.id}`} onChange={iri => updateProperty(p.id, { ...p, iri })} />
        <p>{boxName(p.source)} → {boxName(p.target)}{p.label !== undefined ? ` (${p.label})` : ""}</p>
        <Pick label={`Relation for ${p.id}`} value={resolved.arrow?.id ?? ""} choices={arrowChoices} onChange={id => {
          const a = relations.find(a => a.id === id)!;
          const { label: _label, ...rest } = p;
          updateProperty(p.id, { ...rest, ...binding(a, arrows) });
        }} />
        <label>Property kind<select aria-label={`Kind of ${p.id}`} value={p.kind} onChange={e => {
          const { id, source, target, label, iri } = p;
          const base = { id, source, target, ...(iri === undefined ? {} : { iri }), ...(label === undefined ? {} : { label }) };
          updateProperty(id, e.target.value === "object" ? { ...base, kind: "object" } : { ...base, kind: "datatype", valueType: "xsd:string" });
        }}><option value="object">Object property</option><option value="datatype">Datatype property</option></select></label>
        {p.kind === "datatype" && <label>Value type<select aria-label={`Value type of ${p.id}`} value={p.valueType}
          onChange={e => updateProperty(p.id, { ...p, valueType: e.target.value as ValueType })}>
          {VALUE_TYPES.map(t => <option key={t}>{t}</option>)}
        </select><span>The target box is a visual value placeholder.</span></label>}
        <button type="button" onClick={() => change({ ...data, properties: data.properties.filter(v => v.id !== p.id) })}>Remove property {p.id}</button>
      </fieldset>;
    })}
    <form onSubmit={e => {
      const f = form(e); const a = relations.find(a => a.id === text(f, "arrow")); if (!a) return;
      const base = { id: nextId(a.data?.words || "Property", data.properties), iri: newIri(a.data?.words || "", data.properties), ...binding(a, arrows) };
      const p: Property = text(f, "kind") === "object" ? { ...base, kind: "object" } : { ...base, kind: "datatype", valueType: text(f, "valueType") as ValueType };
      change({ ...data, properties: [...data.properties, p] });
    }}>
      <Pick label="Relation to declare" name="arrow" required choices={arrowChoices} />
      <Pick label="New property kind" name="kind" required choices={[{ id: "object", name: "Object property" }, { id: "datatype", name: "Datatype property" }]} />
      <label>Datatype value type<select name="valueType">{VALUE_TYPES.map(t => <option key={t}>{t}</option>)}</select></label>
      <button>Declare property</button>
    </form>
    <h3>Example datasets</h3>
    <p>IRIs use explicit local names, falling back to IDs for older entries. Local names are percent-encoded. Display renames never change them. Labels are annotations for people, not formal meaning.</p>
    <dl>{(["", "p", "i"] as const).map(prefix => <div key={prefix}>
      <dt><code>{prefix}:</code> ({prefix === "" ? "class local names" : prefix === "p" ? "property local names" : "individual local names"})</dt>
      <dd><code>{RDF_PREFIXES[prefix]}</code></dd>
    </div>)}</dl>
    <form onSubmit={e => { const f = form(e); const name = text(f, "name"); change({ ...data, datasets: [...data.datasets, { id: nextId(name, data.datasets), name, individuals: [], assertions: [] }] }); }}>
      <label>New dataset name<input name="name" required /></label><button>Add dataset</button>
    </form>
    {data.datasets.map(d => {
      const updateAssertion = (next: Assertion) => updateDataset({ ...d, assertions: d.assertions.map(a => a.id === next.id ? next : a) });
      return <fieldset key={d.id}><legend>{d.name || d.id}</legend>
        <label>Dataset name<input aria-label={`Name of dataset ${d.id}`} value={d.name} onChange={e => updateDataset({ ...d, name: e.target.value })} /></label>
        <button type="button" onClick={() => change({ ...data, datasets: data.datasets.filter(v => v.id !== d.id) })}>Remove dataset {d.name}</button>
        <h4>Individuals</h4>
        {d.individuals.map(i => <div key={i.id} className="example-entry">
          <IriField kind="individual" entry={i} label={`IRI local name for individual ${d.id} / ${i.id}`} onChange={iri => updateDataset({ ...d, individuals: d.individuals.map(v => v.id === i.id ? { ...v, iri } : v) })} />
          <label>Individual name<input aria-label={`Name of ${i.id}`} value={i.name} onChange={e => updateDataset({ ...d, individuals: d.individuals.map(v => v.id === i.id ? { ...v, name: e.target.value } : v) })} /></label>
          <label>Explicit classes<select multiple aria-label={`Classes of ${i.id}`} value={i.classes} onChange={e => {
            const classes = Array.from(e.target.selectedOptions, o => o.value);
            if (classes.length) updateDataset({ ...d, individuals: d.individuals.map(v => v.id === i.id ? { ...v, classes } : v) });
          }}>
            {[...classChoices, ...i.classes.filter(c => !classChoices.some(v => v.id === c)).map(c => ({ id: c, name: `Missing declaration: ${c}` }))].map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>
          <button type="button" onClick={() => updateDataset({ ...d, individuals: d.individuals.filter(v => v.id !== i.id) })}>Remove individual {i.name}</button>
        </div>)}
        <form onSubmit={e => {
          const f = form(e); const classes = f.getAll("classes").map(String); if (!classes.length) return;
          const name = text(f, "name"); updateDataset({ ...d, individuals: [...d.individuals, { id: nextId(name, d.individuals), name, classes, iri: newIri(name, d.individuals) }] });
        }}>
          <label>New individual name<input name="name" required /></label>
          <label>Choose classes<select name="classes" multiple required aria-label={`Classes for new individual in ${d.id}`} defaultValue={[]}>
            {classChoices.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label><button>Add individual</button>
        </form>
        <h4>Assertions</h4>
        {d.assertions.map(a => <fieldset key={a.id}><legend>{a.id}</legend>
          <Pick label={`Subject of ${a.id}`} value={a.subject} choices={d.individuals} onChange={subject => updateAssertion({ ...a, subject })} />
          <Pick label={`Property of ${a.id}`} value={a.property} choices={propertyChoices} onChange={property => updateAssertion({ ...a, property })} />
          <p>Object kind: {a.object.kind}</p>
          {a.object.kind === "individual" && <button type="button" onClick={() => updateAssertion({ ...a, object: { kind: "literal", value: "" } })}>Use literal for {a.id}</button>}
          <Pick label={`Individual object of ${a.id}`} value={a.object.kind === "individual" ? a.object.id : ""} choices={d.individuals}
            onChange={id => updateAssertion({ ...a, object: { kind: "individual", id } })} />
          {a.object.kind === "literal" && <label>Literal text<input aria-label={`Literal of ${a.id}`} value={a.object.value}
            onChange={e => updateAssertion({ ...a, object: { kind: "literal", value: e.target.value } })} /></label>}
          <button type="button" onClick={() => updateDataset({ ...d, assertions: d.assertions.filter(v => v.id !== a.id) })}>Remove assertion {a.id}</button>
        </fieldset>)}
        <form onSubmit={e => {
          const f = form(e); const p = data.properties.find(p => p.id === text(f, "property")); if (!p) return;
          const target = text(f, "object"); if (p.kind === "object" && !target) { setEditError("Choose an object individual."); return; }
          updateDataset({ ...d, assertions: [...d.assertions, { id: nextId("Assertion", d.assertions), subject: text(f, "subject"), property: p.id,
            object: p.kind === "object" ? { kind: "individual", id: target } : { kind: "literal", value: text(f, "value") } }] });
        }}>
          <Pick label={`New assertion subject in ${d.id}`} name="subject" required choices={d.individuals} />
          <Pick label={`New assertion property in ${d.id}`} name="property" required choices={propertyChoices} />
          <Pick label="Object individual (object property)" name="object" choices={d.individuals} />
          <label>Literal text (datatype property)<input name="value" /></label><button>Add assertion</button>
        </form>
        <RdfPreview data={data} dataset={d} boxes={boxes} arrows={arrows} />
      </fieldset>;
    })}
  </section>;
}
