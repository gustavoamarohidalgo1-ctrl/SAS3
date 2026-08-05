import { useMemo, useState } from "react";
import { Save } from "lucide-react";
import { scopedStorageKey, usePersistenceScope } from "../../../shared/hooks/PersistenceScopeContext";

const canonical = ["ruc", "factura", "monto", "emision", "vencimiento"] as const;
type Field = typeof canonical[number];
type Mapping = Record<Field, string>;

export function ImportMappingPanel({ content, onChange }: {
  content: string;
  onChange: (content: string) => void;
}) {
  const storageKey = scopedStorageKey(
    "cobraclaro:import-mappings",
    usePersistenceScope(),
  );
  const headers = useMemo(() => content.split(/\r?\n/u)[0]?.split(",")
    .map((value) => value.trim()) ?? [], [content]);
  const [mapping, setMapping] = useState<Mapping>(() => Object.fromEntries(
    canonical.map((field) => [field, field]),
  ) as Mapping);
  const [profiles, setProfiles] = useState<Array<{ name: string; mapping: Mapping }>>(() => {
    try { return JSON.parse(window.localStorage?.getItem(storageKey) ?? "[]"); }
    catch { return []; }
  });
  const [name, setName] = useState("");
  if (!headers.length) return null;
  const apply = () => {
    const lines = content.split(/\r?\n/u);
    lines[0] = headers.map((header) =>
      canonical.find((field) => mapping[field] === header) ?? header).join(",");
    onChange(lines.join("\n"));
  };
  const save = () => {
    const next = [...profiles, { name: name.trim(), mapping }];
    setProfiles(next);
    try { window.localStorage?.setItem(storageKey, JSON.stringify(next)); }
    catch { /* El mapeo local es opcional. */ }
    setName("");
  };
  return <details className="import-mapping-panel">
    <summary>Mapear columnas y reutilizar configuración</summary><div>
      {profiles.length > 0 && <label>Configuración guardada<select defaultValue=""
        onChange={(event) => {
          const profile = profiles[Number(event.target.value)];
          if (profile) setMapping(profile.mapping);
        }}><option value="">Seleccionar…</option>{profiles.map((profile, index) =>
          <option key={`${profile.name}:${index}`} value={index}>{profile.name}</option>)}</select></label>}
      <div className="mapping-grid">{canonical.map((field) => <label key={field}>
        {field}<select value={mapping[field]} onChange={(event) => setMapping({
          ...mapping, [field]: event.target.value,
        })}>{headers.map((header) => <option key={header}>{header}</option>)}</select></label>)}</div>
      <button type="button" className="secondary-button" onClick={apply}>Aplicar mapeo</button>
      <label>Guardar para el próximo archivo<input value={name}
        onChange={(event) => setName(event.target.value)} placeholder="Ej. ERP Norte" /></label>
      <button type="button" disabled={!name.trim()} onClick={save}><Save size={14} /> Guardar</button>
    </div>
  </details>;
}
