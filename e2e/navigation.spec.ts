import { expect, test, type Page } from "@playwright/test";

// Cobertura e2e del router hand-rolled (src/app/router.tsx + navigation.tsx).
// Usa el mismo arranque local/demo que workspace.spec.ts.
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

async function navigateTo(page: Page, name: string) {
  const openMenu = page.getByRole("button", { name: "Abrir menú" });
  if (await openMenu.isVisible()) await openMenu.click();
  await page.getByRole("button", { name, exact: true }).click();
}

// Encabezado principal de cada ruta (src/app/navigation.tsx). El dashboard
// saluda con el nombre de la usuaria en lugar del título de la vista.
const rutas: Array<{ path: string; encabezado: string | RegExp }> = [
  { path: "/resumen", encabezado: /Buenos días,/u },
  { path: "/cartera", encabezado: "Cartera de clientes" },
  { path: "/clientes", encabezado: "Tus clientes" },
  { path: "/comercial", encabezado: "Pedidos y gestión comercial" },
  { path: "/mensajes", encabezado: "Centro de mensajes" },
  { path: "/operacion", encabezado: "Centro operativo" },
  { path: "/portal", encabezado: "Portal del cliente" },
  { path: "/estrategias", encabezado: "Estrategias de cobranza" },
  { path: "/resultados", encabezado: "Resultados" },
  { path: "/meta-2031", encabezado: "Meta 2031" },
  { path: "/configuracion", encabezado: "Configuración" },
];

test.describe("navegación del workspace", () => {
  test.beforeEach(async ({ page }) => {
    await enterLocalWorkspace(page);
  });

  for (const ruta of rutas) {
    test(`carga directa de ${ruta.path} renderiza su vista`, async ({
      page,
    }) => {
      await page.goto(ruta.path);
      await expect(page).toHaveURL(new RegExp(`${ruta.path}$`, "u"));
      await expect(page.locator(".page-heading h1")).toHaveText(
        ruta.encabezado,
      );
    });
  }

  test("todas las rutas principales evitan desbordamiento horizontal", async ({ page }) => {
    for (const ruta of rutas) {
      await page.goto(ruta.path);
      await expect(page.locator(".page-heading h1")).toHaveText(ruta.encabezado);
      await expect.poll(() => page.evaluate(() =>
        document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    }
  });

  test("sincroniza history con el router al ir atrás y adelante", async ({
    page,
  }) => {
    await expect(page).toHaveURL(/\/resumen$/u);

    await navigateTo(page, "Cartera");
    await expect(page).toHaveURL(/\/cartera$/u);
    await expect(page.locator(".page-heading h1")).toHaveText(
      "Cartera de clientes",
    );

    await navigateTo(page, "Clientes");
    await expect(page).toHaveURL(/\/clientes$/u);
    await expect(page.locator(".page-heading h1")).toHaveText("Tus clientes");

    await page.goBack();
    await expect(page).toHaveURL(/\/cartera$/u);
    await expect(page.locator(".page-heading h1")).toHaveText(
      "Cartera de clientes",
    );

    await page.goBack();
    await expect(page).toHaveURL(/\/resumen$/u);
    await expect(page.locator(".page-heading h1")).toHaveText(/Buenos días,/u);

    await page.goForward();
    await expect(page).toHaveURL(/\/cartera$/u);
    await expect(page.locator(".page-heading h1")).toHaveText(
      "Cartera de clientes",
    );

    await page.goForward();
    await expect(page).toHaveURL(/\/clientes$/u);
    await expect(page.locator(".page-heading h1")).toHaveText("Tus clientes");
  });

  test("una ruta desconocida ofrece recuperación sin falsear la URL", async ({ page }) => {
    await page.goto("/no-existe");
    await expect(page).toHaveURL(/\/no-existe$/u);
    await expect(page.locator(".page-heading h1")).toHaveText(
      "Página no encontrada",
    );
    const recovery = page.getByRole("button", {
      name: "Ir a una página disponible",
    });
    await expect(recovery).toBeVisible();
    await recovery.click();
    await expect(page).toHaveURL(/\/resumen$/u);
  });

  test("configuración usa subrutas enlazables con historial", async ({ page }) => {
    await page.goto("/configuracion/general");
    await expect(page.getByRole("heading", { name: "Empresa" })).toBeVisible();

    await page.getByRole("button", { name: "Seguridad y API" }).click();
    await expect(page).toHaveURL(/\/configuracion\/seguridad$/u);
    await expect(
      page.getByRole("heading", { name: "Autenticación reforzada" }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Privacidad" }).click();
    await expect(page).toHaveURL(/\/configuracion\/privacidad$/u);
    await expect(
      page.getByRole("heading", { name: "Derechos del titular" }),
    ).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/\/configuracion\/seguridad$/u);
  });
});

test("monta el portal público aislado en /pago", async ({ page }) => {
  await page.goto("/pago");
  // Sin token ni backend el enlace no se valida: superficie pública con error
  // accesible, sin el chrome del workspace (sidebar, login, navegación).
  const alerta = page.getByRole("alert");
  await expect(
    alerta.getByRole("heading", { name: "Enlace no disponible" }),
  ).toBeVisible();
  await expect(alerta).toContainText("El enlace es obligatorio.");
  await expect(page.locator(".app-shell")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Ingresar" }),
  ).toHaveCount(0);
  await expect(page.getByRole("navigation")).toHaveCount(0);
});
