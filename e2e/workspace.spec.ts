import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function enterLocalWorkspace(page: Page) {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Tu cartera, bajo control." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(
    page.getByRole("heading", { name: /Buenos días,/u }),
  ).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await enterLocalWorkspace(page);
});

async function navigateTo(page: Page, name: string) {
  const openMenu = page.getByRole("button", { name: "Abrir menú" });
  if (await openMenu.isVisible()) await openMenu.click();
  await page.getByRole("button", { name, exact: true }).click();
}

test("navega por capacidades y distingue el portal demostrativo", async ({
  page,
}) => {
  await navigateTo(page, "Portal de pago");
  await expect(page.getByText("Vista demostrativa.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Pagar/u })).toBeDisabled();
});

test("registra una disputa local mediante un formulario accesible", async ({
  page,
}) => {
  await navigateTo(page, "Operación");
  await page.getByRole("button", { name: /Registrar disputa/u }).click();
  await page.getByLabel("Motivo").fill("Importe incorrecto en la factura");
  await page
    .locator("form")
    .getByRole("button", { name: "Registrar disputa" })
    .click();
  await expect(
    page.getByText("Importe incorrecto en la factura"),
  ).toBeVisible();
});

test("conserva una estrategia local después de recargar", async ({ page }) => {
  await navigateTo(page, "Estrategias");
  const toggle = page.getByRole("checkbox").first();
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await page.reload();
  await expect(page.getByRole("checkbox").first()).not.toBeChecked();
});

test("crea un cliente y conserva sus preferencias de contacto", async ({
  page,
}) => {
  await navigateTo(page, "Clientes");
  await page.getByRole("button", { name: "Crear cliente" }).click();
  const form = page.getByRole("form", { name: "Crear cliente" });
  await form.getByLabel("Razón social").fill("Cliente de prueba accesible");
  await form.getByLabel("RUC").fill("20999999991");
  await form.getByLabel("Correo").fill("cobranza@example.com");
  await form.getByLabel("Límite de crédito").fill("1500");
  await form.getByLabel("No contactar por canales automáticos").check();
  await form.getByRole("button", { name: "Guardar cliente" }).click();
  await expect(page.getByText("Cliente de prueba accesible")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Cliente de prueba accesible")).toBeVisible();
});

test("consulta y pagina el historial operativo de un cliente", async ({
  page,
}) => {
  await navigateTo(page, "Clientes");
  await page.getByRole("button", { name: "Ver historial" }).first().click();
  const dialog = page.getByRole("dialog", { name: /.+/u });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("HISTORIAL AUTORITATIVO")).toBeVisible();
  await expect(dialog.getByRole("listitem").first()).toBeVisible();
  const results = await new AxeBuilder({ page })
    .include(".client-activity-panel")
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    results.violations.filter(
      (violation) =>
        ["critical", "serious", "moderate"].includes(violation.impact ?? ""),
    ),
  ).toEqual([]);
});

test("no presenta violaciones críticas de accesibilidad", async ({ page }) => {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    results.violations.filter(
      (violation) =>
        ["critical", "serious", "moderate"].includes(violation.impact ?? ""),
    ),
  ).toEqual([]);
});

test("conserva el tema oscuro y mantiene contraste accesible", async ({
  page,
}) => {
  await navigateTo(page, "Configuración");
  await page.getByLabel("Tema visual").selectOption("dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    results.violations.filter(
      (violation) =>
        ["critical", "serious", "moderate"].includes(violation.impact ?? ""),
    ),
  ).toEqual([]);
});

test("todas las capacidades principales pasan el control WCAG", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const capabilities = [
    ["Resumen", "/resumen"],
    ["Cartera", "/cartera"],
    ["Clientes", "/clientes"],
    ["Mensajes", "/mensajes"],
    ["Operación", "/operacion"],
    ["Portal de pago", "/portal"],
    ["Estrategias", "/estrategias"],
    ["Resultados", "/resultados"],
    ["Meta 2031", "/meta-2031"],
    ["Configuración", "/configuracion"],
  ];
  for (const [capability, path] of capabilities) {
    await page.goto(path);
    await expect(page.locator("main h1").first()).toBeVisible();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(
      results.violations.filter(
        (violation) =>
          ["critical", "serious", "moderate"].includes(violation.impact ?? ""),
      ),
      capability,
    ).toEqual([]);
  }
});

test("mantiene la operación con redimensionamiento de texto al 200%", async ({
  page,
}) => {
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  await navigateTo(page, "Configuración");
  await expect(
    page.getByRole("heading", { name: "Lista de habilitación responsable" }),
  ).toBeVisible();
  await expect(page.getByRole("checkbox").first()).toBeVisible();
  const horizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth >
      document.documentElement.clientWidth + 1,
  );
  expect(horizontalOverflow).toBe(false);
});

test("permite recorrer y cerrar operaciones críticas con teclado", async ({
  page,
}) => {
  await navigateTo(page, "Clientes");
  await page.keyboard.press("Tab");
  const focused = page.locator(":focus");
  await expect(focused).toBeVisible();
  await page.getByRole("button", { name: "Crear cliente" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("form", { name: "Crear cliente" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("form", { name: "Crear cliente" }),
  ).not.toBeVisible();
});
