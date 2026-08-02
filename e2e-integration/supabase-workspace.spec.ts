import { expect, test } from "@playwright/test";

test("autentica, carga el tenant autoritativo y cierra la sesión", async ({
  page,
}) => {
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
  await expect(page.getByText("Operativo")).toBeVisible();
  await expect(page.getByText("Plan", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("Configuración incompleta")).toHaveCount(0);

  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(
    page.getByRole("heading", { name: "Tu cartera, bajo control." }),
  ).toBeVisible();
});
