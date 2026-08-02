import { expect, test, type Page } from "@playwright/test";

/**
 * Flujos críticos de dinero contra el tenant Supabase REAL (no el workspace
 * local en localStorage). Corre con playwright.supabase.config.ts, que exige
 * VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, VITE_DATA_REGION,
 * VITE_RELEASE_ID, E2E_USER_EMAIL y E2E_USER_PASSWORD.
 *
 * Convenciones copiadas de e2e-integration/supabase-workspace.spec.ts (login
 * por labels "Correo corporativo"/"Contraseña", heading "Tu cartera, bajo
 * control.") y de e2e/workspace.spec.ts (navigateTo con "Abrir menú" para el
 * proyecto móvil, selectores por rol/name accesible).
 *
 * Los tests son SERIADOS y construyen sus propios datos vía UI: el tenant E2E
 * es desechable y cada corrida usa un sufijo único (Date.now) para RUC,
 * nombre de cliente y números de factura, de modo que corridas repetidas no
 * colisionen entre sí ni con datos previos.
 *
 * Supuestos del entorno (documentados porque no siempre son verificables
 * desde el spec):
 * - El tenant E2E está en región Perú: taxIdLabel "RUC", moneda con 2
 *   decimales y locale es-PE (igual que el piloto local).
 * - El usuario E2E puede registrar pagos/facturas/disputas: rol collector o
 *   owner/admin con sesión elevada a AAL2. Los triggers
 *   `enforce_administrator_mfa` (ver 202607270014_administrator_mfa_enforcement.sql)
 *   rechazan con 42501 las mutaciones de owner/admin sin MFA, incluso vía RPC.
 */

// ---------------------------------------------------------------------------
// Datos únicos por corrida (tenant desechable).
// ---------------------------------------------------------------------------
const runId = Date.now().toString(36);
const clientName = `Cliente E2E ${runId}`;
// RUC de prueba de 11 dígitos (formato peruano "20" + 9 dígitos del timestamp).
const clientRuc = `20${String(Date.now()).slice(-9)}`;
const clientEmail = `e2e-${runId}@example.com`;
// Factura A: pago parcial (test 1) y pago que la completa (test 2).
const invoiceNumber = `E2E-${runId}-A`;
// Factura B: queda pendiente y se usa para la disputa (test 3) y como
// duplicado en la importación CSV (test 4).
const disputeInvoiceNumber = `E2E-${runId}-B`;
// Factura C: llega solo por CSV (test 4).
const csvInvoiceNumber = `E2E-${runId}-C`;
// Vencimiento lejano para que el badge de pendiente sea determinista
// ("Vence en N días", independiente de la fecha de corrida).
const dueDate = "2030-12-31";

// ---------------------------------------------------------------------------
// Helpers (mismo estilo que e2e/workspace.spec.ts).
// ---------------------------------------------------------------------------

/** Login contra Supabase Auth; réplica del spec supabase-workspace. */
async function enterSupabaseWorkspace(page: Page) {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Tu cartera, bajo control." }),
  ).toBeVisible();
  await page
    .getByLabel("Correo corporativo")
    .fill(process.env.E2E_USER_EMAIL!);
  await page
    .getByLabel("Contraseña")
    .fill(process.env.E2E_USER_PASSWORD!);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(
    page.getByRole("heading", { name: /Buenos días,/u }),
  ).toBeVisible();
}

/** Navega por el sidebar; en el proyecto móvil primero abre el menú. */
async function navigateTo(page: Page, name: string) {
  const openMenu = page.getByRole("button", { name: "Abrir menú" });
  if (await openMenu.isVisible()) await openMenu.click();
  await page.getByRole("button", { name, exact: true }).click();
}

/**
 * Alta de cliente vía UI (Clientes → "Crear cliente"). Se filtra el
 * directorio por el nombre único antes de crear, así la tarjeta queda
 * visible al refrescar la página aunque el directorio esté paginado.
 */
async function createClientViaUi(page: Page) {
  await navigateTo(page, "Clientes");
  await page.getByPlaceholder(/Buscar nombre o/u).fill(clientName);
  await page.getByRole("button", { name: "Crear cliente" }).click();
  const form = page.getByRole("form", { name: "Crear cliente" });
  await form.getByLabel("Razón social").fill(clientName);
  await form.getByLabel("RUC").fill(clientRuc);
  await form.getByLabel("Correo").fill(clientEmail);
  await form.getByLabel("Límite de crédito").fill("5000");
  await form.getByRole("button", { name: "Guardar cliente" }).click();
  await expect(page.getByText(clientName)).toBeVisible();
}

/**
 * Creación de factura vía UI (topbar "Nueva factura" → modal .modal, que no
 * expone role="dialog"; se acota por clase). El select de cliente se llena
 * por búsqueda server-side con debounce: se espera la opción antes de elegir.
 * Tras guardar, la app muestra el toast y navega a Cartera.
 */
async function createInvoiceViaUi(
  page: Page,
  { number, amount }: { number: string; amount: string },
) {
  await page.getByRole("button", { name: "Nueva factura" }).click();
  const form = page.locator("form.modal");
  await form.getByLabel("Número de factura").fill(number);
  await form.getByLabel("Buscar cliente").fill(clientName);
  const clientSelect = form.getByLabel(/^Cliente/u);
  await expect(
    clientSelect.getByRole("option", { name: clientName }),
  ).toHaveCount(1);
  await clientSelect.selectOption({ label: clientName });
  // La etiqueta incluye la moneda del tenant: "Monto (PEN)", etc.
  await form.getByLabel(/^Monto \(/u).fill(amount);
  await form.getByLabel("Vencimiento").fill(dueDate);
  await form.getByRole("button", { name: "Guardar factura" }).click();
  await expect(
    page.getByText(/Factura guardada correctamente\./u),
  ).toBeVisible();
}

/**
 * Busca una factura en Cartera con el filtro de estado dado y devuelve su
 * fila. Escribir en la búsqueda y cambiar el filtro disparan una consulta
 * fresca al backend (loadInvoicePage), así la fila refleja el estado
 * autoritativo y no datos en caché del cliente.
 */
async function openInvoiceRow(page: Page, number: string, status: string) {
  await navigateTo(page, "Cartera");
  await page.getByPlaceholder("Buscar...", { exact: true }).fill(number);
  await page
    .getByLabel("Filtrar facturas por estado")
    .selectOption(status);
  const row = page.getByRole("row", { name: new RegExp(number) });
  await expect(row).toBeVisible();
  return row;
}

/** Registra un pago desde la fila de cartera hasta el toast de confirmación. */
async function registerPaymentViaUi(
  page: Page,
  number: string,
  { amount, reference }: { amount?: string; reference: string },
) {
  await page
    .getByRole("button", { name: `Registrar pago para ${number}` })
    .click();
  // El modal de pago sí expone role="dialog" con título = número de factura.
  const dialog = page.getByRole("dialog", { name: number });
  if (amount !== undefined) {
    await dialog.getByLabel("Monto recibido").fill(amount);
  }
  await dialog.getByLabel("Medio de pago").selectOption("transfer");
  await dialog.getByLabel("Número de operación (opcional)").fill(reference);
  await dialog.getByRole("button", { name: "Confirmar pago" }).click();
  await expect(page.getByText(/Pago de .* registrado\./u)).toBeVisible();
}

test.describe("flujos de dinero contra Supabase", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeEach(async ({ page }) => {
    // Las llamadas RPC + refresco del workspace hacen estos flujos más
    // lentos que el workspace local; se amplía el presupuesto por test.
    test.setTimeout(90_000);
    await enterSupabaseWorkspace(page);
  });

  test("registra un pago parcial y conserva el saldo restante", async ({
    page,
  }) => {
    await createClientViaUi(page);
    await createInvoiceViaUi(page, { number: invoiceNumber, amount: "1000" });

    const row = await openInvoiceRow(page, invoiceNumber, "pending");
    await expect(row.getByText(/Vence en \d+ días/u)).toBeVisible();

    await registerPaymentViaUi(page, invoiceNumber, {
      amount: "400",
      reference: `E2E-REF-${runId}-1`,
    });

    // Recarga para releer el workspace autoritativo: la factura sigue
    // pendiente, pero el saldo visible baja de 1000 a 600.
    await page.reload();
    await expect(page.locator("main h1").first()).toBeVisible();
    const reloadedRow = await openInvoiceRow(page, invoiceNumber, "pending");
    await expect(
      reloadedRow.getByText(/Vence en \d+ días/u),
    ).toBeVisible();
    await expect(reloadedRow).toContainText("600");
    await expect(reloadedRow).not.toContainText("Pagada");
  });

  test("un segundo pago completa la factura y queda pagada", async ({
    page,
  }) => {
    // La factura A ya tiene un pago parcial de 400 (test anterior): el
    // modal precarga el saldo restante (600) como monto por defecto.
    const pendingRow = await openInvoiceRow(page, invoiceNumber, "pending");
    await expect(pendingRow).toContainText("600");

    await page
      .getByRole("button", { name: `Registrar pago para ${invoiceNumber}` })
      .click();
    const dialog = page.getByRole("dialog", { name: invoiceNumber });
    await expect(dialog.getByText(/Saldo .*600/u)).toBeVisible();
    await dialog.getByLabel("Medio de pago").selectOption("transfer");
    await dialog
      .getByLabel("Número de operación (opcional)")
      .fill(`E2E-REF-${runId}-2`);
    await dialog.getByRole("button", { name: "Confirmar pago" }).click();
    await expect(page.getByText(/Pago de .* registrado\./u)).toBeVisible();

    await page.reload();
    await expect(page.locator("main h1").first()).toBeVisible();
    const paidRow = await openInvoiceRow(page, invoiceNumber, "paid");
    await expect(paidRow.getByText("Pagada")).toBeVisible();
    // Una factura pagada ya no ofrece la acción de registrar pago.
    await expect(
      page.getByRole("button", {
        name: `Registrar pago para ${invoiceNumber}`,
      }),
    ).toHaveCount(0);
  });

  test("registra una disputa sobre una factura y la resuelve", async ({
    page,
  }) => {
    await createInvoiceViaUi(page, {
      number: disputeInvoiceNumber,
      amount: "750",
    });

    await navigateTo(page, "Operación");
    await page.getByRole("button", { name: /Registrar disputa/u }).click();
    // El formulario de disputa no tiene nombre accesible; se acota por clase.
    const form = page.locator("form.dispute-form");
    await form
      .getByLabel("Factura")
      .selectOption({ label: disputeInvoiceNumber });
    await form.getByLabel("Categoría").selectOption({ label: "Importe" });
    await form.getByLabel("Importe disputado").fill("250");
    const reason = `Disputa E2E ${runId}: importe no reconocido`;
    await form.getByLabel("Motivo").fill(reason);
    await form.getByRole("button", { name: "Registrar disputa" }).click();

    const dispute = page
      .locator(".dispute-item")
      .filter({ hasText: reason });
    await expect(dispute).toBeVisible();
    await expect(dispute).toContainText(disputeInvoiceNumber);
    await expect(dispute).toContainText("amount");
    await expect(dispute).toContainText("250");

    await dispute
      .getByLabel(`Resolución de ${disputeInvoiceNumber}`)
      .fill("Se emitió nota de crédito por la diferencia.");
    await dispute.locator("select").selectOption("resolved");
    // El read model de operación lista solo disputas no resueltas
    // (.neq("status", "resolved") en loadSupabaseOperations), así que al
    // refrescarse el workspace la disputa resuelta desaparece del panel:
    // ese es el estado visible correcto tras la resolución.
    await expect(dispute).toHaveCount(0);
  });

  test("importa un CSV e informa una importada y una duplicada omitida", async ({
    page,
  }) => {
    // CSV con el formato del README (ruc,factura,monto,emision,vencimiento):
    // - factura C (nueva, para el RUC creado en el test 1) → se importa;
    // - factura B (ya registrada en el test 3) → el importador omite
    //   números duplicados contra la cartera cargada y la cuenta como
    //   "duplicada". La UI resume: "1 importadas · 1 duplicadas".
    const csv = [
      "ruc,factura,monto,emision,vencimiento",
      `${clientRuc},${csvInvoiceNumber},320,2026-07-01,${dueDate}`,
      `${clientRuc},${disputeInvoiceNumber},750,2026-07-01,${dueDate}`,
    ].join("\n");

    await navigateTo(page, "Cartera");
    await page.getByRole("button", { name: /Importar CSV/u }).click();
    const dialog = page.getByRole("dialog", { name: "Importar cartera CSV" });
    await dialog
      .locator('input[type="file"]')
      .setInputFiles({
        name: `cartera-e2e-${runId}.csv`,
        mimeType: "text/csv",
        buffer: Buffer.from(csv, "utf-8"),
      });
    // La vista previa editable confirma que el archivo se leyó en el navegador.
    await expect(dialog.getByLabel("Vista previa editable")).toHaveValue(
      csv,
    );
    await dialog
      .getByRole("button", { name: /Validar e importar/u })
      .click();
    await expect(
      dialog.getByText(/1 importadas · 1 duplicadas/u),
    ).toBeVisible();
  });

  test("el navegador no puede insertar pagos por REST directo", async ({
    page,
  }) => {
    // Guardia de autoridad: la tabla public.payments tiene RLS habilitado y
    // SOLO política de SELECT ("members manage own payments", ver
    // 202607270001_initial_schema.sql): no existe política INSERT/UPDATE/
    // DELETE, así que PostgREST debe rechazar la escritura con 401/403 y
    // código 42501 (row-level security). La vía legítima es el RPC
    // register_payment. Además el trigger payments_require_administrator_mfa
    // eleva a 42501 si el actor es owner/admin sin AAL2. En ambos casos el
    // resultado esperado es el mismo: 0 filas insertadas.
    //
    // Fidelidad de la comprobación: se ejecuta DENTRO del navegador
    // autenticado, reutilizando el JWT que supabase-js persiste en
    // localStorage (clave "sb-<ref>-auth-token"), y se construye un payload
    // TOTALMENTE válido (organization_id, invoice_id y currency reales de la
    // factura A, leídos vía REST, que sí está permitido por RLS). Así, la
    // única razón posible del rechazo es la ausencia de política de
    // escritura — no un FK o un NOT NULL incumplido.
    const supabaseUrl = process.env.VITE_SUPABASE_URL!;
    const anonKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY!;
    const attempt = await page.evaluate(
      async ({ url, key, number, marker }) => {
        const storageKey = Object.keys(window.localStorage).find((name) =>
          /-auth-token$/u.test(name),
        );
        if (!storageKey) {
          return { error: "no-session-key" } as const;
        }
        const stored = JSON.parse(
          window.localStorage.getItem(storageKey) ?? "null",
        );
        const token: string | undefined =
          stored?.access_token ?? stored?.currentSession?.access_token;
        if (!token) return { error: "no-access-token" } as const;

        const headers = {
          apikey: key,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        };
        const invoiceResponse = await fetch(
          `${url}/rest/v1/invoices?select=id,organization_id,currency` +
            `&number=eq.${encodeURIComponent(number)}&limit=1`,
          { headers },
        );
        const invoices = (await invoiceResponse.json()) as Array<{
          id: string;
          organization_id: string;
          currency: string;
        }>;
        const invoice = invoices[0];
        if (!invoice) return { error: "invoice-not-readable" } as const;

        const paymentId = crypto.randomUUID();
        const insertResponse = await fetch(`${url}/rest/v1/payments`, {
          method: "POST",
          headers: { ...headers, Prefer: "return=representation" },
          body: JSON.stringify({
            id: paymentId,
            organization_id: invoice.organization_id,
            invoice_id: invoice.id,
            idempotency_key: marker,
            currency: invoice.currency,
            amount: 1,
            paid_at: new Date().toISOString(),
            method: "transfer",
            reference: marker,
            created_by: stored?.user?.id ?? null,
          }),
        });
        const insertBody = await insertResponse
          .json()
          .catch(() => undefined);

        const checkResponse = await fetch(
          `${url}/rest/v1/payments?select=id&id=eq.${paymentId}`,
          { headers },
        );
        const rowsAfter = (await checkResponse
          .json()
          .catch(() => undefined)) as unknown;
        return {
          insertStatus: insertResponse.status,
          insertCode:
            typeof insertBody === "object" && insertBody !== null
              ? (insertBody as { code?: string }).code
              : undefined,
          rowsAfter: Array.isArray(rowsAfter) ? rowsAfter.length : -1,
        } as const;
      },
      {
        url: supabaseUrl,
        key: anonKey,
        number: invoiceNumber,
        marker: `e2e-guard-${runId}`,
      },
    );

    // Si el intento devolvió 2xx o insertó la fila, la guardia falló.
    expect(attempt).not.toMatchObject({ error: expect.any(String) });
    const result = attempt as {
      insertStatus: number;
      insertCode?: string;
      rowsAfter: number;
    };
    expect(
      result.insertStatus,
      "PostgREST debe rechazar el INSERT directo en payments",
    ).toBeGreaterThanOrEqual(400);
    expect(
      [401, 403].includes(result.insertStatus) ||
        result.insertCode === "42501",
      `rechazo esperado por RLS (401/403/42501), recibido: ` +
        `${result.insertStatus} / ${result.insertCode ?? "sin código"}`,
    ).toBe(true);
    expect(
      result.rowsAfter,
      "ninguna fila de payments pudo quedar insertada",
    ).toBe(0);
  });
});
