// Captura temporal de pantallas del workspace para revision de diseno.
import { chromium } from "playwright";

const base = "http://localhost:4173";
const shots = [
  { path: "/resumen", name: "resumen" },
  { path: "/cartera", name: "cartera" },
  { path: "/clientes", name: "clientes" },
  { path: "/mensajes", name: "mensajes" },
  { path: "/comercial", name: "comercial" },
  { path: "/operacion", name: "operacion" },
  { path: "/resultados", name: "resultados" },
];

async function login(page) {
  await page.goto(`${base}/`);
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.reload();
  await page.waitForTimeout(800);
  await page.screenshot({ path: "screenshots/login.png", fullPage: false });
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.getByText(/Buenos días,/u).waitFor({ timeout: 20000 });
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

await login(page);
await page.screenshot({ path: "screenshots/00-landing-workspace.png", fullPage: false });

for (const shot of shots) {
  await page.goto(`${base}${shot.path}`);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `screenshots/${shot.name}.png`, fullPage: false });
}

// Tema oscuro (desktop) en las dos rutas principales.
await page.evaluate(() => {
  localStorage.setItem("cobraclaro:theme", "dark");
});
await page.reload();
await page.waitForTimeout(1500);
const reLogin = page.getByRole("button", { name: "Ingresar" });
if (await reLogin.isVisible().catch(() => false)) {
  await reLogin.click();
}
await page.goto(`${base}/resumen`);
await page.getByText(/Buenos días,/u).waitFor({ timeout: 20000 });
await page.waitForTimeout(1200);
await page.screenshot({ path: "screenshots/dark-resumen.png", fullPage: false });
await page.goto(`${base}/cartera`);
await page.waitForTimeout(2500);
await page.screenshot({ path: "screenshots/dark-cartera.png", fullPage: false });
await page.evaluate(() => {
  localStorage.setItem("cobraclaro:theme", "light");
});

await page.close();

// Movil 390x844.
const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
await login(mobile);
await mobile.waitForTimeout(1200);
await mobile.screenshot({ path: "screenshots/mobile-resumen.png", fullPage: false });
await mobile.goto(`${base}/cartera`);
await mobile.waitForTimeout(2500);
await mobile.screenshot({ path: "screenshots/mobile-cartera.png", fullPage: false });

await browser.close();
console.log("OK");
