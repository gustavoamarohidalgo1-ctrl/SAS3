import { chromium } from "@playwright/test";

const base = process.env.SCREENSHOT_BASE ?? "http://localhost:5173";
const outDir = process.env.SCREENSHOT_DIR ?? "screenshots";
const views = [
  ["dashboard", "/"],
  ["cartera", "/cartera"],
  ["clientes", "/clientes"],
  ["operaciones", "/operaciones"],
  ["analitica", "/analitica"],
];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(base, { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Ingresar" }).click();
await page.getByRole("heading", { name: /Buenos días,/u }).waitFor();
for (const [name, path] of views) {
  await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${outDir}/${name}.png`, fullPage: false });
}
await browser.close();
console.log("done");
