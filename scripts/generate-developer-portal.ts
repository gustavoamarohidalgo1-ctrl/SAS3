import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseDocument } from "yaml";

type JsonRecord = Record<string, unknown>;

function record(value: unknown, name: string): JsonRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${name} debe ser un objeto.`);
  }
  return value as JsonRecord;
}

function text(value: unknown, name: string) {
  if (typeof value !== "string" || value.length === 0) {
    throw new TypeError(`${name} debe ser texto.`);
  }
  return value;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function parseOpenApi(path: string) {
  const document = parseDocument(readFileSync(path, "utf8"));
  if (document.errors.length > 0) {
    throw new TypeError(
      document.errors.map((error) => error.message).join("; "),
    );
  }
  return record(document.toJS(), "OpenAPI");
}

function renderPortal(api: JsonRecord) {
  const info = record(api.info, "info");
  const lifecycle = record(
    api["x-cobraclaro-lifecycle"],
    "x-cobraclaro-lifecycle",
  );
  const servers = api.servers;
  if (!Array.isArray(servers) || servers.length === 0) {
    throw new TypeError("OpenAPI debe declarar un servidor.");
  }
  const serverUrl = text(record(servers[0], "servers[0]").url, "server URL");
  const paths = record(api.paths, "paths");
  const operations = Object.entries(paths).map(([path, pathValue]) => {
    const operation = record(record(pathValue, path).get, `GET ${path}`);
    return {
      path,
      operationId: text(operation.operationId, `${path}.operationId`),
      summary: text(operation.summary, `${path}.summary`),
      scope: text(operation["x-required-scope"], `${path}.x-required-scope`),
      responses: Object.keys(record(operation.responses, `${path}.responses`)),
    };
  });
  const title = text(info.title, "info.title");
  const semanticVersion = text(info.version, "info.version");
  const revision = text(lifecycle.contractRevision, "contractRevision");
  const status = text(lifecycle.status, "status");
  const noticeDays = Number(lifecycle.minimumNoticeDays);
  if (!Number.isSafeInteger(noticeDays) || noticeDays < 365) {
    throw new TypeError("minimumNoticeDays no es válido.");
  }
  const endpointCards = operations
    .map(
      (operation) => `
        <article class="endpoint" id="${escapeHtml(operation.operationId)}">
          <div class="endpoint-heading">
            <code><span>GET</span> ${escapeHtml(operation.path)}</code>
            <span class="scope">${escapeHtml(operation.scope)}</span>
          </div>
          <h3>${escapeHtml(operation.summary)}</h3>
          <p>Respuestas documentadas: ${operation.responses
            .map(escapeHtml)
            .join(", ")}.</p>
        </article>`,
    )
    .join("");
  const navigation = operations
    .map(
      (operation) =>
        `<a href="#${escapeHtml(operation.operationId)}">${escapeHtml(
          operation.path,
        )}</a>`,
    )
    .join("");
  const escapedServer = escapeHtml(serverUrl.replace("{project}", "<project>"));

  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="referrer" content="no-referrer" />
    <meta name="robots" content="index,follow" />
    <meta http-equiv="Content-Security-Policy"
      content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'; connect-src 'none'" />
    <title>${escapeHtml(title)} · Documentación para desarrolladores</title>
    <style>
      :root { color-scheme: light; --ink:#152c2a; --muted:#60716e; --line:#dce6e3;
        --brand:#0d766e; --soft:#eef8f5; --paper:#fff; --code:#102b28; }
      * { box-sizing:border-box; } body { margin:0; color:var(--ink); background:#f6faf8;
        font:16px/1.6 ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; }
      header { padding:4rem max(1.5rem,calc((100vw - 1080px)/2)); color:white;
        background:linear-gradient(135deg,#0b514c,#0d766e); }
      header p { max-width:720px; margin:.75rem 0 0; color:#dff4ef; }
      h1 { margin:0; font-size:clamp(2rem,5vw,3.6rem); letter-spacing:-.04em; }
      h2 { margin:0 0 1rem; font-size:1.65rem; } h3 { margin:.9rem 0 .35rem; }
      .badges { display:flex; flex-wrap:wrap; gap:.55rem; margin-top:1.4rem; }
      .badge,.scope { border:1px solid rgba(255,255,255,.35); border-radius:999px;
        padding:.25rem .65rem; font-size:.82rem; font-weight:700; }
      main { width:min(1080px,calc(100% - 2rem)); margin:2rem auto 4rem;
        display:grid; grid-template-columns:230px 1fr; gap:2rem; }
      nav { position:sticky; top:1rem; align-self:start; padding:1rem; background:var(--paper);
        border:1px solid var(--line); border-radius:16px; }
      nav strong { display:block; margin-bottom:.5rem; } nav a { display:block;
        padding:.32rem 0; color:var(--brand); text-decoration:none; }
      section { margin-bottom:2.5rem; } .panel,.endpoint { padding:1.35rem;
        background:var(--paper); border:1px solid var(--line); border-radius:16px; }
      .endpoint { margin:.8rem 0; } .endpoint-heading { display:flex; align-items:center;
        justify-content:space-between; gap:1rem; }
      .endpoint code span { color:var(--brand); font-weight:800; }
      .scope { color:var(--brand); border-color:#9accc4; background:var(--soft); }
      code,pre { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; }
      pre { overflow:auto; padding:1rem; color:#e8fff9; background:var(--code);
        border-radius:12px; } .callout { border-left:4px solid var(--brand);
        background:var(--soft); } .muted { color:var(--muted); }
      a { color:var(--brand); } footer { margin-top:2rem; color:var(--muted); }
      @media (max-width:760px) { main { grid-template-columns:1fr; }
        nav { position:static; } .endpoint-heading { align-items:flex-start;
          flex-direction:column; } }
    </style>
  </head>
  <body>
    <header>
      <p>CobraClaro para integradores</p>
      <h1>${escapeHtml(title)}</h1>
      <p>Contrato de lectura multiempresa con autenticación, scopes, cuota
        atómica, sandbox sintético y cursores opacos.</p>
      <div class="badges">
        <span class="badge">v${escapeHtml(semanticVersion)}</span>
        <span class="badge">revisión ${escapeHtml(revision)}</span>
        <span class="badge">${escapeHtml(status)}</span>
        <span class="badge">${noticeDays} días de aviso</span>
      </div>
    </header>
    <main>
      <nav aria-label="Contenido">
        <strong>API v1</strong>
        <a href="#inicio">Inicio rápido</a>
        <a href="#sandbox">Sandbox</a>
        <a href="#recursos">Recursos</a>
        ${navigation}
        <a href="#errores">Errores y cuota</a>
        <a href="./openapi.json" download>Descargar OpenAPI</a>
      </nav>
      <div>
        <section id="inicio">
          <h2>Inicio rápido</h2>
          <div class="panel">
            <p><strong>Base URL</strong></p>
            <pre>${escapedServer}</pre>
            <p>Guarda la clave fuera del código fuente y envíala como Bearer.</p>
            <pre>export COBRACLARO_API_KEY="&lt;clave-entregada-una-vez&gt;"
curl --fail-with-body \\
  --header "Authorization: Bearer \${COBRACLARO_API_KEY}" \\
  "${escapedServer}/portfolio"</pre>
          </div>
        </section>
        <section id="sandbox">
          <h2>Sandbox sin datos reales</h2>
          <div class="panel callout">
            <p>Una credencial <code>sandbox</code> usa exactamente el mismo
              contrato, scopes, cuota y paginación, pero responde únicamente
              con clientes y facturas sintéticos.</p>
            <p>Comprueba <code>X-API-Environment: sandbox</code> y
              <code>data.sandbox: true</code>. Una barrera independiente en
              PostgreSQL impide que esa clave ejecute lecturas financieras.</p>
          </div>
        </section>
        <section id="recursos">
          <h2>Recursos y scopes</h2>
          ${endpointCards}
        </section>
        <section id="errores">
          <h2>Errores, cuota y evolución</h2>
          <div class="panel">
            <p><code>401</code> credencial inválida, <code>403</code> scope
              insuficiente, <code>429</code> cuota agotada. Las respuestas de
              API key incluyen <code>X-RateLimit-Limit</code>,
              <code>X-RateLimit-Remaining</code> y
              <code>X-RateLimit-Reset</code>.</p>
            <p>La versión activa publica <code>X-API-Version</code>,
              <code>X-API-Major-Version</code> y
              <code>X-API-Lifecycle</code>. Una deprecación futura tendrá al
              menos ${noticeDays} días de aviso mediante
              <code>Deprecation</code> y <code>Sunset</code>.</p>
          </div>
        </section>
        <footer>
          <p>Generado desde el contrato OpenAPI de la misma release. No pegues
            claves, JWT ni datos de clientes en solicitudes de soporte.</p>
        </footer>
      </div>
    </main>
  </body>
</html>
`;
}

export function generateDeveloperPortal(
  openApiPath: string,
  output: string,
  commandOpenApiPath?: string,
) {
  const api = parseOpenApi(openApiPath);
  mkdirSync(output, { recursive: true });
  const openApiJson = `${JSON.stringify(api, null, 2)}\n`;
  const html = renderPortal(api);
  writeFileSync(join(output, "openapi.json"), openApiJson);
  if (commandOpenApiPath) {
    const commandApi = parseOpenApi(commandOpenApiPath);
    writeFileSync(
      join(output, "command-openapi.json"),
      `${JSON.stringify(commandApi, null, 2)}\n`,
    );
  }
  writeFileSync(join(output, "index.html"), html);
  return {
    paths: Object.keys(record(api.paths, "paths")).length,
    htmlBytes: Buffer.byteLength(html),
    openApiBytes: Buffer.byteLength(openApiJson),
  };
}

const invokedPath = process.argv[1]
  ? pathToFileURL(process.argv[1]).href
  : undefined;
if (import.meta.url === invokedPath) {
  const result = generateDeveloperPortal(
    join(process.cwd(), "docs/openapi/read-api-v1.yaml"),
    join(process.cwd(), "dist/developers"),
    join(process.cwd(), "docs/openapi/command-api-v1.yaml"),
  );
  console.log(JSON.stringify({ status: "generated", ...result }));
}
