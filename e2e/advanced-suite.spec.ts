import { expect, test, type Page } from "@playwright/test";

async function enter(page: Page) {
  await page.goto("/");
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload();
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("heading", { name: /Buenos días,/u })).toBeVisible();
}

async function navigate(page: Page, name: string) {
  const menu = page.getByRole("button", { name: "Abrir menú" });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("button", { name, exact: true }).click();
}

async function expectNoBodyOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

test.beforeEach(async ({ page }) => enter(page));

test("opera los centros financiero, cobranza e inteligencia", async ({ page }) => {
  await navigate(page, "Operación");
  await expect(page.getByRole("heading", { name: "Operaciones sensibles con revisión" })).toBeVisible();
  const finance = page.locator(".finance-control-center");
  await finance.getByLabel("Importe").fill("500");
  await finance.getByRole("button", { name: "Enviar a aprobación" }).click();
  await expect(finance.getByText("1 aprobaciones pendientes")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Trabajo coordinado de principio a fin" })).toBeVisible();
  await expectNoBodyOverflow(page);

  await navigate(page, "Resultados");
  await expect(page.getByRole("heading", { name: "Predicciones verificables y control humano" })).toBeVisible();
  await expect(page.getByText("Riesgo de incumplimiento")).toBeVisible();
  await expectNoBodyOverflow(page);
});

test("presenta autoservicio, omnicanalidad y gobierno de plataforma", async ({ page }) => {
  await navigate(page, "Portal de pago");
  await expect(page.getByRole("heading", { name: "Bandeja omnicanal y autoservicio" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Autoservicio", exact: true })).toBeVisible();
  await expectNoBodyOverflow(page);

  await navigate(page, "Configuración");
  await expect(page.getByRole("heading", { name: "Control operativo del producto" })).toBeVisible();
  await page.getByRole("button", { name: "Seguridad y API", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Identidad, evidencia y privacidad" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cerrar todas las demás sesiones" })).toBeDisabled();
  await expectNoBodyOverflow(page);
});
