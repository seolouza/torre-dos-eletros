import { expect, test } from "@playwright/test";

test("adicionar produto valida o link e prepara a solicitação no GitHub", async ({ page, context }) => {
  await context.route("https://github.com/seolouza/torre-dos-eletros/issues/new?*", route =>
    route.fulfill({ contentType: "text/plain", body: "Solicitação de teste" }));
  await page.goto("./");
  const open = page.getByRole("button", { name: "Adicionar produto" });
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Adicionar produto" });
  const url = dialog.getByLabel("URL do produto");
  const category = dialog.getByLabel("Categoria (opcional)");
  const submit = dialog.getByRole("button", { name: "Continuar no GitHub" });
  await expect(url).toBeFocused();

  await url.fill("https://brastemp.com.br@127.0.0.1/geladeira/p");
  await submit.click();
  await expect(dialog.getByText(/link HTTPS público/)).toBeVisible();
  await expect(url).toHaveAttribute("aria-invalid", "true");
  expect(context.pages()).toHaveLength(1);

  await url.fill("https://www.brastemp.com.br/geladeira");
  await submit.click();
  await expect(dialog.getByText(/terminar em \/p/)).toBeVisible();

  await url.fill("https://loja.electrolux.com.br/geladeira-teste/p?utm_source=teste");
  await category.fill("Geladeiras");
  await expect(dialog.getByText(/compatível com a coleta automática/)).toBeVisible();
  const automatic = await openIssue(page, submit);
  expect(automatic.searchParams.get("title")).toBe("[Adicionar produto]");
  expect(automatic.searchParams.get("body").split(/\r?\n/)).toEqual([
    "URL: https://loja.electrolux.com.br/geladeira-teste/p",
    "Categoria: Geladeiras",
  ]);

  await url.fill("https://varejista.com.br/produto?sku=123");
  await category.fill("");
  await expect(dialog.getByText(/análise manual/).last()).toBeVisible();
  const manual = await openIssue(page, submit);
  expect(manual.searchParams.get("title")).toBe("[Sugerir produto]");
  expect(manual.searchParams.get("body")).toBe("URL: https://varejista.com.br/produto?sku=123");

  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(open).toBeFocused();
});

async function openIssue(page, submit) {
  const [popup] = await Promise.all([page.waitForEvent("popup"), submit.click()]);
  await popup.waitForURL("https://github.com/seolouza/torre-dos-eletros/issues/new?*");
  const url = new URL(popup.url());
  await popup.close();
  return url;
}

test("o formulário abre com o link direto e ao mudar o hash", async ({ page }) => {
  await page.goto("./#adicionar");
  const dialog = page.getByRole("dialog", { name: "Adicionar produto" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Fechar cadastro" }).click();
  await expect(page).toHaveURL(/#radar$/);
  await expect(dialog).not.toBeVisible();
  await page.evaluate(() => { location.hash = "adicionar"; });
  await expect(dialog).toBeVisible();
  await page.evaluate(() => { location.hash = "favoritos"; });
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole("heading", { name: "Meus favoritos" })).toBeVisible();
});
