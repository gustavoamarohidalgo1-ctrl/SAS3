import { expect, test, type Page } from "@playwright/test";

async function enterWorkspace(page: Page) {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.reload();
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("heading", { name: /Buenos días,/u })).toBeVisible();
  await page.locator(".view-skeleton").waitFor({ state: "detached" }).catch(() => undefined);
}

test.beforeEach(async ({ page }) => enterWorkspace(page));

test("dashboard conserva su jerarquía visual", async ({ page }) => {
  await expect(page).toHaveScreenshot("dashboard.png", {
    mask: [page.locator(".heading-date"), page.locator(".data-freshness")],
  });
});

test("cartera conserva controles y tabla operativa", async ({ page }) => {
  await page.goto("/cartera");
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.locator(".table-panel")).toBeAttached();
  await expect(page).toHaveScreenshot("portfolio.png", {
    mask: [page.locator(".heading-date"), page.locator(".data-freshness")],
  });
});

const routeSnapshots = [
  ["/clientes", "clients"], ["/comercial", "commercial"],
  ["/mensajes", "messages"], ["/operacion", "operations"],
  ["/portal", "portal"], ["/estrategias", "automation"],
  ["/resultados", "analytics"], ["/meta-2031", "vision"],
  ["/configuracion", "settings"],
] as const;

for (const [route, snapshot] of routeSnapshots) {
  test(`${snapshot} conserva su contrato visual`, async ({ page }) => {
    await page.goto(route);
    await expect(page.locator(".page-heading h1")).toBeVisible();
    await page.locator(".view-skeleton").waitFor({ state: "detached" }).catch(() => undefined);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <=
      document.documentElement.clientWidth)).toBe(true);
    await expect(page).toHaveScreenshot(`${snapshot}.png`, {
      mask: [page.locator(".heading-date"), page.locator(".data-freshness")],
    });
  });
}
