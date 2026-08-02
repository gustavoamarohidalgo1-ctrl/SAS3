import { expect, test, type Page } from "@playwright/test";

// RUCs válidos según el seed demo (src/application/workspace/demoSeed.ts):
// 20518476321 → Comercial San Martín, 20603851947 → Restaurantes Norte.
// El importador rechaza RUCs sin cliente registrado.
const pilotCsv = [
  "ruc,factura,monto,emision,vencimiento",
  "20518476321,F001-00901,1750,2026-07-27,2026-08-26",
  "20603851947,F001-00902,3240,2026-07-25,2026-08-24",
].join("\n");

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

test("embudo del piloto: importar cartera, registrar pago y ver saldo actualizado", async ({
  page,
}) => {
  await test.step("navega a Cartera e importa el CSV de cartera", async () => {
    const openMenu = page.getByRole("button", { name: "Abrir menú" });
    if (await openMenu.isVisible()) await openMenu.click();
    await page.getByRole("button", { name: "Cartera", exact: true }).click();

    await page.getByRole("button", { name: "Importar CSV" }).click();
    const importDialog = page.getByRole("dialog", {
      name: "Importar cartera CSV",
    });
    await expect(importDialog).toBeVisible();

    await importDialog.locator('input[type="file"]').setInputFiles({
      name: "cartera-piloto.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(pilotCsv, "utf8"),
    });
    await expect(importDialog.getByLabel("Vista previa editable")).toHaveValue(
      /F001-00902/u,
    );

    await importDialog
      .getByRole("button", { name: "Validar e importar" })
      .click();
    await expect(
      importDialog.locator(".import-result.success"),
    ).toContainText("2 importadas · 0 duplicadas");
    await expect(page.locator("button.toast")).toContainText(
      "2 facturas importadas.",
    );

    await importDialog.getByRole("button", { name: "Cerrar" }).click();
    await expect(importDialog).not.toBeVisible();
  });

  const invoiceRow = page.getByRole("row", { name: /F001-00901/u });

  await test.step("la factura importada aparece en la tabla de cartera", async () => {
    await expect(invoiceRow).toBeVisible();
    await expect(invoiceRow).toContainText("Comercial San Martín");
    await expect(invoiceRow).toContainText("1,750.00");
    await expect(
      page.getByRole("row", { name: /F001-00902/u }),
    ).toContainText("Restaurantes Norte");
  });

  await test.step("registra un pago parcial desde el modal de cobro", async () => {
    await page
      .getByRole("button", { name: "Registrar pago para F001-00901" })
      .click();
    const paymentDialog = page.getByRole("dialog", { name: "F001-00901" });
    await expect(paymentDialog).toBeVisible();
    await expect(paymentDialog).toContainText("Saldo");

    await paymentDialog.getByLabel("Monto recibido").fill("700");
    await paymentDialog.getByLabel("Medio de pago").selectOption("transfer");
    await paymentDialog
      .getByLabel(/Número de operación/u)
      .fill("BCP-894210");
    await paymentDialog
      .getByRole("button", { name: "Confirmar pago" })
      .click();

    await expect(page.locator("button.toast")).toContainText("Pago de");
    await expect(paymentDialog).not.toBeVisible();
  });

  await test.step("el saldo de la factura refleja el pago parcial", async () => {
    await expect(invoiceRow).toContainText("1,050.00");
    await expect(invoiceRow).not.toContainText("1,750.00");
    await expect(invoiceRow).not.toContainText("Pagada");
    await expect(
      page.getByRole("row", { name: /F001-00902/u }),
    ).toContainText("3,240.00");
  });
});
