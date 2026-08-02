import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const sourceRoot = join(process.cwd(), "src");

function canonicalDatabaseSchema(): string {
  const migrationsDirectory = join(
    process.cwd(),
    "supabase",
    "migrations",
  );
  return readdirSync(migrationsDirectory)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => readFileSync(join(migrationsDirectory, name), "utf8"))
    .join("\n");
}

function filesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return filesUnder(path);
    return /\.(ts|tsx)$/.test(name) && !name.includes(".test.") ? [path] : [];
  });
}

describe("fitness functions de arquitectura", () => {
  it("mantiene dominio y casos de uso libres de UI e infraestructura", () => {
    const protectedFiles = [
      ...filesUnder(join(sourceRoot, "domain")),
      ...filesUnder(join(sourceRoot, "modules")),
    ];
    const forbidden =
      /(?:from\s+["'][^"']*(?:react|infrastructure|@supabase)|localStorage|sessionStorage)/;

    protectedFiles.forEach((file) => {
      expect(
        readFileSync(file, "utf8"),
        `${relative(sourceRoot, file)} rompe la dirección de dependencias`,
      ).not.toMatch(forbidden);
    });

    filesUnder(join(sourceRoot, "modules")).forEach((file) => {
      expect(
        readFileSync(file, "utf8"),
        `${relative(sourceRoot, file)} debe recibir reloj e identificadores`,
      ).not.toMatch(/crypto\.randomUUID|new Date\(\)/);
    });
  });

  it("asigna los modelos al dominio y la navegación a la aplicación", () => {
    const models = readFileSync(join(sourceRoot, "domain/models.ts"), "utf8");
    const view = readFileSync(join(sourceRoot, "app/view.ts"), "utf8");

    expect(existsSync(join(sourceRoot, "types.ts"))).toBe(false);
    expect(models).not.toContain("ViewName");
    expect(view).toContain("export type ViewName");
    expect(view).not.toMatch(
      /\b(?:Invoice|Payment|CreditEvaluation|RegionalSettings)\b/,
    );
  });

  it("evita llamadas directas a Supabase desde las pantallas", () => {
    filesUnder(join(sourceRoot, "features")).forEach((file) => {
      expect(
        readFileSync(file, "utf8"),
        `${relative(sourceRoot, file)} debe depender de puertos o providers`,
      ).not.toMatch(/@supabase|\.from\(["']/);
    });
  });

  it("mantiene WorkspaceApp como una raíz de composición pequeña", () => {
    const workspace = readFileSync(
      join(sourceRoot, "features/workspace/WorkspaceApp.tsx"),
      "utf8",
    );
    expect(workspace.split("\n").length).toBeLessThanOrEqual(300);
    expect(workspace).not.toMatch(
      /function (?:Dashboard|Portfolio|Clients|Messages|Settings)View/,
    );
  });

  it("carga las pantallas por capacidad y conserva un build verificable", () => {
    const workspaceViews = readFileSync(
      join(sourceRoot, "features/workspace/WorkspaceViews.tsx"),
      "utf8",
    );
    const viteConfig = readFileSync(
      join(process.cwd(), "vite.config.ts"),
      "utf8",
    );

    expect(workspaceViews.split("\n").length).toBeLessThanOrEqual(220);
    expect(workspaceViews.match(/\blazy\(async/g)).toHaveLength(14);
    expect(workspaceViews).toContain("<Suspense");
    expect(workspaceViews).toContain(
      "<CapabilityBoundary key={view} capability={view}>",
    );
    expect(workspaceViews).not.toMatch(
      /import\s+\{[^}]+View[^}]*\}\s+from\s+["']\.\.\/(?:analytics|automation|clients|dashboard|invoicing|messaging|operations|portal|reconciliation|settings|tax|vision)\//,
    );
    expect(viteConfig).toMatch(/manifest:\s*true/);
  });

  it("impide que el service worker persista API o datos autenticados", () => {
    const policy = readFileSync(
      join(process.cwd(), "public/sw-cache-policy.js"),
      "utf8",
    );
    const worker = readFileSync(join(process.cwd(), "public/sw.js"), "utf8");
    const main = readFileSync(join(sourceRoot, "main.tsx"), "utf8");

    expect(policy).toContain('if (method !== "GET") return "bypass"');
    expect(policy).toContain(
      "if (requestUrl.origin !== applicationOrigin) return \"bypass\"",
    );
    expect(policy).toContain(
      'requestUrl.pathname.startsWith("/assets/")',
    );
    expect(policy).toContain('return "bypass"');
    expect(worker).toContain(
      "key.startsWith(CACHE_PREFIX) && key !== CACHE",
    );
    expect(worker).toContain('if (strategy === "immutable")');
    expect(worker).not.toMatch(
      /event\.respondWith\(\s*fetch\(event\.request\)[\s\S]*cache\.put/u,
    );
    expect(main).toContain(
      ".register(`/sw.js?release=${encodeURIComponent(releaseId)}`, {",
    );
  });

  it("recupera chunks obsoletos una sola vez por release", () => {
    const recovery = readFileSync(
      join(sourceRoot, "app/release/installStaleReleaseRecovery.ts"),
      "utf8",
    );
    const main = readFileSync(join(sourceRoot, "main.tsx"), "utf8");

    expect(recovery).toContain('"vite:preloadError"');
    expect(recovery).toContain(
      'const marker = `${RELOAD_MARKER_PREFIX}${releaseId}`',
    );
    expect(recovery).toContain(
      'if (storage.getItem(marker) === "attempted") return',
    );
    expect(recovery).toContain("event.preventDefault()");
    expect(recovery).toContain("reload()");
    expect(main).toContain("installStaleReleaseRecovery({ releaseId })");
  });

  it("firma la procedencia del manifiesto content-addressed con OIDC", () => {
    const workflow = readFileSync(
      join(process.cwd(), ".github/workflows/architecture-gates.yml"),
      "utf8",
    );

    expect(workflow).toMatch(
      /frontend:[\s\S]*permissions:[\s\S]*id-token: write[\s\S]*attestations: write/u,
    );
    expect(
      workflow.match(
        /uses: actions\/attest@[0-9a-f]{40} # v4/g,
      ),
    ).toHaveLength(2);
    expect(workflow).toContain(
      "subject-path: dist/release-manifest.json",
    );
    expect(workflow).toContain("sbom-path: dist/cobraclaro.cdx.json");
    expect(workflow).toMatch(
      /uses: actions\/upload-artifact@[0-9a-f]{40} # v4/u,
    );
    expect(workflow).toContain("if-no-files-found: error");
    expect(workflow).toMatch(
      /if: github\.event_name == 'push' \|\| github\.event_name == 'workflow_dispatch'/u,
    );
    expect(workflow).not.toMatch(
      /(?:SIGSTORE|ATTESTATION|SIGNING)_(?:TOKEN|SECRET|KEY)/u,
    );
  });

  it("declara la autenticación propia del portal público", () => {
    const config = readFileSync(
      join(process.cwd(), "supabase/config.toml"),
      "utf8",
    );
    expect(config).toMatch(
      /\[functions\.customer-portal\]\s+verify_jwt = false/u,
    );
  });

  it("mantiene componentes y adaptadores en módulos revisables", () => {
    // Ratchet: cada presupuesto solo puede bajar (extraer responsabilidades),
    // nunca subir; se fija al tamaño actual redondeado al múltiplo de 10.
    const boundedViews = [
      ["features/operations/OperationsView.tsx", 220],
      ["features/portal/CustomerPortalView.tsx", 150],
      ["features/automation/AutomationView.tsx", 150],
      ["features/analytics/AnalyticsView.tsx", 100],
      ["features/dashboard/DashboardView.tsx", 180],
      ["features/dashboard/components/MetricCard.tsx", 60],
      ["features/dashboard/components/PortfolioChart.tsx", 150],
      ["features/dashboard/components/CollectionFocus.tsx", 140],
      ["features/dashboard/components/CreditCheck.tsx", 220],
      ["features/dashboard/components/OnboardingProgress.tsx", 60],
      ["features/workspace/components/CapabilityBoundary.tsx", 70],
      ["features/invoicing/modals/NewInvoiceModal.tsx", 190],
      ["features/invoicing/modals/PaymentModal.tsx", 140],
      ["features/invoicing/modals/PromiseModal.tsx", 120],
      ["features/invoicing/modals/ImportModal.tsx", 130],
      [
        "features/reconciliation/AuthoritativeReconciliationView.tsx",
        300,
      ],
      ["features/reconciliation/LocalReconciliationDemo.tsx", 180],
      ["features/clients/ClientsView.tsx", 250],
      ["features/settings/ApiClientPanel.tsx", 420],
      ["features/settings/ApiClientDialogs.tsx", 220],
      [
        "infrastructure/supabase/SupabaseCobraClaroGateway.ts",
        350,
      ],
      [
        "infrastructure/supabase/SupabaseReadModelMappers.ts",
        300,
      ],
      [
        "infrastructure/supabase/SupabaseApiClientGateway.ts",
        160,
      ],
      ["application/providers/SupabaseCobraClaroProvider.tsx", 330],
      [
        "application/workspace/createSupabaseWorkspaceActions.ts",
        220,
      ],
      ["application/providers/LocalCobraClaroProvider.tsx", 230],
      ["application/workspace/createLocalWorkspaceActions.ts", 230],
      ["application/workspace/localWorkspaceState.ts", 120],
      ["features/settings/PrivacyWorkQueuePanel.tsx", 400],
      ["features/workspace/components/WorkspaceShell.tsx", 350],
      ["features/commercial/CommercialView.tsx", 320],
      ["features/vision/VisionView.tsx", 320],
      [
        "infrastructure/supabase/SupabaseWorkspaceCommandGateway.ts",
        550,
      ],
      ["domain/contracts/WorkspaceGateway.ts", 680],
    ] as const;
    boundedViews.forEach(([relativePath, maxLines]) => {
      const source = readFileSync(join(sourceRoot, relativePath), "utf8");
      expect(
        source.split("\n").length,
        `${relativePath} debe extraer responsabilidades antes de crecer`,
      ).toBeLessThanOrEqual(maxLines);
    });
    expect(
      existsSync(join(sourceRoot, "features/advanced/AdvancedViews.tsx")),
      "las capacidades separadas no deben regresar a un contenedor genérico",
    ).toBe(false);
    expect(
      existsSync(join(sourceRoot, "features/invoicing/InvoiceModals.tsx")),
      "los flujos de factura, pago, promesa e importación deben seguir separados",
    ).toBe(false);
  });

  it("separa comandos Supabase del ciclo de vida React", () => {
    const provider = readFileSync(
      join(
        sourceRoot,
        "application/providers/SupabaseCobraClaroProvider.tsx",
      ),
      "utf8",
    );
    const actions = readFileSync(
      join(
        sourceRoot,
        "application/workspace/createSupabaseWorkspaceActions.ts",
      ),
      "utf8",
    );

    expect(actions).not.toMatch(/from ["']react|useState|useEffect|useMemo/);
    expect(actions).not.toMatch(/crypto\.randomUUID|new Date\(\)/);
    expect(provider).not.toMatch(
      /commandGateway\.(?:createInvoice|registerPayment|registerPromise|recordEvaluation|importInvoices)/,
    );
  });

  it("mantiene el runtime local como adaptador y no como segundo dominio", () => {
    const provider = readFileSync(
      join(sourceRoot, "application/providers/LocalCobraClaroProvider.tsx"),
      "utf8",
    );
    const actions = readFileSync(
      join(
        sourceRoot,
        "application/workspace/createLocalWorkspaceActions.ts",
      ),
      "utf8",
    );
    const state = readFileSync(
      join(sourceRoot, "application/workspace/localWorkspaceState.ts"),
      "utf8",
    );

    expect(actions).not.toMatch(/from ["']react|useState|useEffect|useMemo/);
    expect(actions).not.toMatch(/crypto\.randomUUID|new Date\(\)/);
    expect(state).not.toMatch(/from ["']react|localStorage|sessionStorage/);
    expect(provider).not.toMatch(
      /execute(?:CreateInvoice|RegisterPayment|RegisterPromise|ImportInvoices)/,
    );
  });

  it("mantiene acotada la lectura financiera del navegador", () => {
    const gateway = readFileSync(
      join(
        sourceRoot,
        "infrastructure/supabase/SupabaseCobraClaroGateway.ts",
      ),
      "utf8",
    );
    const limits = readFileSync(
      join(sourceRoot, "infrastructure/supabase/supabasePortfolioLimits.ts"),
      "utf8",
    );
    expect(limits).toMatch(/openInvoices: 500/);
    expect(limits).toMatch(/recentPaidInvoices: 100/);
    expect(limits).toMatch(/recentPayments: 200/);
    expect(limits).toMatch(/activePromises: 200/);
    expect(limits).toMatch(/recentEvaluations: 100/);
    expect(gateway).toContain('rpc("portfolio_summary")');
    expect(gateway).toContain('rpc("search_invoice_page"');
    expect(gateway).toContain('rpc("search_client_page"');
    expect(gateway).toContain('rpc("workspace_client_window_v2"');
    expect(gateway).toContain('rpc("client_risk_summary"');
    expect(gateway).not.toContain('.from("clients")');
    expect(gateway).toMatch(/pageSize = Math\.min\(100/);
  });

  it("mantiene la API pública autenticada, versionada y sin selector de tenant", () => {
    const contract = readFileSync(
      join(process.cwd(), "shared/read-api-contract.ts"),
      "utf8",
    );
    const edgeFunction = readFileSync(
      join(process.cwd(), "supabase/functions/read-api-v1/index.ts"),
      "utf8",
    );
    const edgeConfig = readFileSync(
      join(process.cwd(), "supabase/config.toml"),
      "utf8",
    );
    const schema = canonicalDatabaseSchema();
    const sandbox = readFileSync(
      join(process.cwd(), "shared/read-api-sandbox.ts"),
      "utf8",
    );
    const packageJson = readFileSync(
      join(process.cwd(), "package.json"),
      "utf8",
    );

    expect(contract).toMatch(/READ_API_VERSION = "\d{4}-\d{2}-\d{2}"/);
    expect(contract).toContain("assertParameters");
    expect(contract).not.toMatch(/organization_?id/i);
    expect(edgeFunction).toContain("supabase.auth.getUser()");
    expect(edgeFunction).toContain("supabase.rpc(call.rpc, call.args)");
    expect(edgeFunction).toContain("supabasePublishableKey()");
    expect(edgeFunction).toContain('bearer.startsWith("cc_live_")');
    expect(edgeFunction).toContain("supabaseSecretKey()");
    expect(edgeFunction).toContain('"authorize_read_api_request"');
    expect(edgeFunction).toContain('"execute_authorized_read_api_request"');
    expect(edgeFunction).toContain("readApiLifecycleHeaders()");
    expect(edgeFunction).toContain("Deprecation, Sunset, Link");
    expect(edgeFunction).toContain(
      'execution.apiEnvironment === "sandbox"',
    );
    expect(edgeFunction).toContain("createSandboxReadApiData(");
    expect(edgeFunction.indexOf('execution.apiEnvironment === "sandbox"'))
      .toBeLessThan(
        edgeFunction.indexOf('"execute_authorized_read_api_request"'),
      );
    expect(edgeFunction).not.toMatch(/\.from\(["']/);
    expect(edgeConfig).toMatch(
      /\[functions\.read-api-v1\]\s+verify_jwt = false/u,
    );
    expect(schema).toContain("private.api_client_secrets");
    expect(schema).toMatch(
      /execute_read_api_request[\s\S]*to service_role;/u,
    );
    expect(schema).toMatch(
      /execute_read_api_request[\s\S]*from public, anon, authenticated;/u,
    );
    expect(schema).toContain(
      "if api_client.environment <> 'production' then",
    );
    expect(sandbox).toContain("Datos sintéticos de CobraClaro");
    expect(sandbox).not.toMatch(/supabase|organizationId|localStorage/);
    expect(packageJson).toContain("generate-developer-portal.ts");
    expect(packageJson).toContain("test:developer-portal");
  });

  it("mantiene la evidencia SLO privada, agregada y autenticada", () => {
    const contract = readFileSync(
      join(
        process.cwd(),
        "supabase/functions/_shared/slo-contract.ts",
      ),
      "utf8",
    );
    const ingestFunction = readFileSync(
      join(
        process.cwd(),
        "supabase/functions/ingest-slo-window/index.ts",
      ),
      "utf8",
    );
    const edgeConfig = readFileSync(
      join(process.cwd(), "supabase/config.toml"),
      "utf8",
    );
    const schema = canonicalDatabaseSchema();

    expect(contract).toContain("allowedKeys");
    expect(contract).toContain("parseSloMeasurement");
    expect(contract).not.toMatch(
      /organizationId|userId|clientId|contactEmail|requestBody|responseBody/,
    );
    expect(ingestFunction).toContain("SLO_INGEST_SHARED_SECRET");
    expect(ingestFunction).toContain("requireSharedSecret(");
    expect(ingestFunction).toContain('rpc(\n      "record_api_slo_window"');
    expect(edgeConfig).toMatch(
      /\[functions\.ingest-slo-window\]\s+verify_jwt = false/u,
    );
    expect(schema).toContain("create table private.api_slo_windows");
    expect(schema).toMatch(
      /evaluate_api_slo[\s\S]*from public, anon, authenticated;/u,
    );
    expect(schema).toMatch(
      /record_api_slo_window[\s\S]*to service_role;/u,
    );
  });

  it("envía fallos de capacidad autenticados sin secretos ni PII", () => {
    const contract = readFileSync(
      join(
        process.cwd(),
        "supabase/functions/_shared/client-telemetry-contract.ts",
      ),
      "utf8",
    );
    const edgeFunction = readFileSync(
      join(
        process.cwd(),
        "supabase/functions/ingest-client-telemetry/index.ts",
      ),
      "utf8",
    );
    const adapter = readFileSync(
      join(
        sourceRoot,
        "infrastructure/telemetry/SupabaseOperationalTelemetryGateway.ts",
      ),
      "utf8",
    );
    const main = readFileSync(join(sourceRoot, "main.tsx"), "utf8");
    const edgeConfig = readFileSync(
      join(process.cwd(), "supabase/config.toml"),
      "utf8",
    );
    const schema = canonicalDatabaseSchema();

    expect(contract).toContain(
      'new Set(["capability", "releaseId"])',
    );
    expect(contract).not.toMatch(
      /organizationId|tenantId|userId|clientId|email|url|errorMessage/,
    );
    expect(edgeFunction).toContain("requireUserJwt(");
    expect(edgeFunction).toContain('"client.capability_error"');
    expect(edgeFunction).toContain(
      "new FixedWindowRateLimiter(20, 60_000, 10_000)",
    );
    expect(edgeFunction).toContain("await sha256Hex(authorization)");
    expect(edgeFunction).toContain(
      '"consume_client_telemetry_quota"',
    );
    expect(edgeFunction).toContain("status: 429");
    expect(edgeFunction).toContain('"Retry-After"');
    expect(edgeFunction).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(edgeFunction).not.toMatch(/auth\.user\.(?:id|email)/);
    expect(schema).toContain(
      "create table private.client_telemetry_rate_limits",
    );
    expect(schema).toMatch(
      /consume_client_telemetry_quota\(\)[\s\S]*from public, anon;[\s\S]*consume_client_telemetry_quota\(\)[\s\S]*to authenticated;/u,
    );
    expect(adapter).toContain('"ingest-client-telemetry"');
    expect(adapter).toContain(
      "body: { capability, releaseId: this.releaseId }",
    );
    expect(main).toContain(
      "installCapabilityTelemetry(runtime.telemetryGateway)",
    );
    expect(edgeConfig).toMatch(
      /\[functions\.ingest-client-telemetry\]\s+verify_jwt = true/u,
    );
  });

  it("mantiene RTO y RPO como evidencia privada por región", () => {
    const schema = canonicalDatabaseSchema();
    const restoreScript = readFileSync(
      join(process.cwd(), "scripts/verify-database-restore.sh"),
      "utf8",
    );
    const retentionWorker = readFileSync(
      join(
        process.cwd(),
        "supabase/functions/process-retention/index.ts",
      ),
      "utf8",
    );

    expect(schema).toContain("create table private.dr_drill_evidence");
    expect(schema).toContain("rto_seconds numeric");
    expect(schema).toContain("rpo_seconds numeric");
    expect(schema).toContain("array['south-america-west', 'north-america']");
    expect(schema).toMatch(
      /evaluate_dr_readiness[\s\S]*from public, anon, authenticated;/u,
    );
    expect(schema).toMatch(
      /record_dr_drill_evidence[\s\S]*to service_role;/u,
    );
    expect(restoreScript).toContain(
      'if [ "$dr_environment" = "production" ]',
    );
    expect(restoreScript).toContain("record-dr-evidence.sql");
    expect(retentionWorker).toContain('"purge_dr_drill_evidence"');
  });

  it("publica analítica regional sin identificadores ni cohortes pequeñas", () => {
    const schema = canonicalDatabaseSchema();
    const worker = readFileSync(
      join(
        process.cwd(),
        "supabase/functions/process-regional-analytics/index.ts",
      ),
      "utf8",
    );
    const retentionWorker = readFileSync(
      join(
        process.cwd(),
        "supabase/functions/process-retention/index.ts",
      ),
      "utf8",
    );
    const edgeConfig = readFileSync(
      join(process.cwd(), "supabase/config.toml"),
      "utf8",
    );

    expect(schema).toContain(
      "create table private.regional_portfolio_metrics_monthly",
    );
    expect(schema).toContain("minimum_organizations constant integer := 20");
    expect(schema).toContain(
      "maximum_organization_share_bps constant integer := 2000",
    );
    expect(schema).toContain("policy_version_constant constant text");
    expect(schema).toMatch(
      /regional_portfolio_analytics[\s\S]*from public, anon, authenticated;/u,
    );
    expect(schema).toMatch(
      /refresh_regional_portfolio_analytics[\s\S]*to service_role;/u,
    );
    expect(worker).toContain('requireWorkerSecret(request, "process-regional-analytics", requestId)');
    expect(worker).toContain('"refresh_regional_portfolio_analytics"');
    expect(retentionWorker).toContain('"purge_regional_analytics"');
    expect(edgeConfig).toMatch(
      /\[functions\.process-regional-analytics\]\s+verify_jwt = false/u,
    );
  });

  it("conserva un gate regional para la escala objetivo 2031", () => {
    const fixture = readFileSync(
      join(process.cwd(), "supabase/tests/scale_fixture.sql"),
      "utf8",
    );
    const assertions = readFileSync(
      join(process.cwd(), "supabase/tests/target_scale_assertions.sql"),
      "utf8",
    );
    const packageJson = readFileSync(
      join(process.cwd(), "package.json"),
      "utf8",
    );

    expect(fixture).toContain(
      "array['PE', 'CO', 'EC', 'CL', 'MX']",
    );
    expect(fixture).toContain("organization.currency");
    expect(fixture).toContain("pack.data_region");
    expect(assertions).toContain("pen_original_amount < 1000000000");
    expect(assertions).toContain("smallest_country <> 400");
    expect(assertions).toContain("visible_invoices <> expected_invoices");
    expect(packageJson).toContain('"test:target-scale"');
    expect(packageJson).toContain("SCALE_ORGANIZATIONS=2000");
    expect(packageJson).toContain("INVOICES_PER_ORGANIZATION=5000");
  });
});
