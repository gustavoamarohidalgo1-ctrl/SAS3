import { useState } from "react";
import {
  BadgeDollarSign,
  Building2,
  CheckCircle2,
  Landmark,
  Mail,
  MapPinned,
  MessageCircle,
  PlugZap,
  ShoppingBag,
} from "lucide-react";
import { useCobraClaroSession } from "../../application/providers/CobraClaroSlices";
import { usePersistentObject } from "../../shared/hooks/usePersistentObject";

type ConnectorId = "erp" | "bank" | "commerce" | "payments" | "email" | "whatsapp";
interface ConnectorState { enabled: boolean; environment: "sandbox" | "production"; }
interface RegionalPack { country: "PE" | "CO" | "EC" | "CL" | "MX"; }

const connectors: Array<{ id: ConnectorId; name: string; detail: string; icon: typeof PlugZap }> = [
  { id: "erp", name: "ERP y contabilidad", detail: "Sincroniza clientes, documentos y asientos", icon: Building2 },
  { id: "bank", name: "Bancos", detail: "Movimientos y conciliación de depósitos", icon: Landmark },
  { id: "commerce", name: "Comercio electrónico", detail: "Pedidos, ventas y datos del comprador", icon: ShoppingBag },
  { id: "payments", name: "Pasarela de pagos", detail: "Tarjetas, transferencias y billeteras", icon: BadgeDollarSign },
  { id: "email", name: "Correo corporativo", detail: "Recordatorios y respuestas centralizadas", icon: Mail },
  { id: "whatsapp", name: "WhatsApp Business", detail: "Plantillas aprobadas y conversaciones", icon: MessageCircle },
];

const packs = {
  PE: { name: "Perú", locale: "es-PE", currency: "PEN", timezone: "America/Lima", tax: "RUC" },
  CO: { name: "Colombia", locale: "es-CO", currency: "COP", timezone: "America/Bogota", tax: "NIT" },
  EC: { name: "Ecuador", locale: "es-EC", currency: "USD", timezone: "America/Guayaquil", tax: "RUC" },
  CL: { name: "Chile", locale: "es-CL", currency: "CLP", timezone: "America/Santiago", tax: "RUT" },
  MX: { name: "México", locale: "es-MX", currency: "MXN", timezone: "America/Mexico_City", tax: "RFC" },
} as const;

export function RegionalIntegrationCenter() {
  const { region, runtime } = useCobraClaroSession();
  const [states, setStates] = usePersistentObject<Record<ConnectorId, ConnectorState>>(
    "cobraclaro:connector-marketplace", {
      erp: { enabled: false, environment: "sandbox" }, bank: { enabled: false, environment: "sandbox" },
      commerce: { enabled: false, environment: "sandbox" }, payments: { enabled: false, environment: "sandbox" },
      email: { enabled: false, environment: "sandbox" }, whatsapp: { enabled: false, environment: "sandbox" },
    },
  );
  const [regional, setRegional] = usePersistentObject<RegionalPack>(
    "cobraclaro:regional-experience", { country: region.countryCode },
  );
  const [message, setMessage] = useState("");
  const pack = packs[regional.country];
  return <section className="advanced-suite regional-integration-center">
    <header className="suite-heading"><div><span className="eyebrow">ECOSISTEMA REGIONAL</span>
      <h2>Integraciones y experiencia por país</h2>
      <p>Prepara conectores en sandbox y previsualiza formatos antes de una habilitación autoritativa.</p></div><PlugZap /></header>
    <div className="regional-integration-layout">
      <div className="connector-marketplace">
        {connectors.map((connector) => {
          const Icon = connector.icon;
          const state = states[connector.id];
          return <article className="panel" key={connector.id}>
            <span className="connector-icon"><Icon /></span><div><strong>{connector.name}</strong>
              <small>{connector.detail}</small></div>
            <span className={`connector-status ${state.enabled ? "ready" : "pending"}`}>
              {state.enabled ? <CheckCircle2 /> : <span />}{state.enabled ? "Sandbox listo" : "Disponible"}</span>
            <button onClick={() => {
              setStates({ ...states, [connector.id]: { ...state, enabled: !state.enabled } });
              setMessage(state.enabled ? `${connector.name} quedó desconectado del sandbox.` :
                `${connector.name} preparado en sandbox; no se intercambiaron datos reales.`);
            }}>{state.enabled ? "Desconectar" : "Preparar"}</button>
          </article>;
        })}
      </div>
      <aside className="panel regional-pack-preview">
        <div className="advanced-heading"><div><span className="eyebrow">PAQUETE REGIONAL</span>
          <h3>Formatos y cumplimiento</h3></div><MapPinned /></div>
        <label>País de vista previa<select value={regional.country}
          onChange={(event) => setRegional({ country: event.target.value as RegionalPack["country"] })}>
          {(Object.keys(packs) as Array<RegionalPack["country"]>).map((country) =>
            <option value={country} key={country}>{packs[country].name}</option>)}
        </select></label>
        <dl><div><dt>Moneda</dt><dd>{pack.currency}</dd></div><div><dt>Identificación fiscal</dt><dd>{pack.tax}</dd></div>
          <div><dt>Idioma y formato</dt><dd>{pack.locale}</dd></div><div><dt>Zona horaria</dt><dd>{pack.timezone}</dd></div></dl>
        <div className="regional-money-preview"><small>EJEMPLO DE IMPORTE</small>
          <strong>{new Intl.NumberFormat(pack.locale, { style: "currency", currency: pack.currency }).format(128450.75)}</strong></div>
        <p>Región autoritativa actual: {region.dataRegion}. Cambiar esta vista no migra ni altera datos.</p>
        <button onClick={() => setMessage(runtime === "supabase"
          ? "Solicitud regional preparada para revisión administrativa."
          : "Vista regional guardada localmente para demostración.")}>Guardar preferencia</button>
      </aside>
    </div>
    {message && <p className="form-status" role="status">{message}</p>}
  </section>;
}
