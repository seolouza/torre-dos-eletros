import { test, expect } from "@playwright/test";
import { selectOffers, money } from "../../site/model.js";

let catalog;
test.beforeAll(async ({ request }) => {
  const response = await request.get("./data/catalog.json");
  expect(response.ok()).toBe(true);
  catalog = await response.json();
});
test.beforeEach(async ({ page }) => {
  await page.goto("./");
  await expect(page.locator(".card").first()).toBeVisible();
});

test("o catálogo abre com imagens reais, paginação e layout responsivo", async ({ page }, info) => {
  await expect(page.getByRole("heading",{name:"Radar de preços."})).toBeVisible();
  await expect(page.locator("#results-count")).toHaveText(catalog.products.length + " modelos");
  await expect(page.locator(".card")).toHaveCount(Math.min(12,catalog.products.length));
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => page.locator(".photo-link img").first().evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await page.screenshot({ path:info.outputPath("catalogo.png") });
  if (catalog.products.length > 12) {
    await page.getByRole("button",{name:"Mostrar mais produtos"}).click();
    await expect(page.locator(".card")).toHaveCount(Math.min(24,catalog.products.length));
  }
  for (const width of [320,390,768,1024,1440]) {
    await page.setViewportSize({width,height:850});
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  }
});
test("busca e quatro filtros combinam preço e voltagem da mesma oferta", async ({ page }) => {
  const firstAvailable = selectOffers(catalog,{min:0}).rows[0];
  const p = firstAvailable?.product || catalog.products[0];
  const v = firstAvailable?.variant || p.variants[0];
  const bound = v.price ?? 0;
  await page.getByRole("searchbox").fill(p.name.toUpperCase());
  await page.getByLabel("Categoria",{exact:true}).selectOption(p.category);
  await page.getByLabel("Marca",{exact:true}).selectOption(p.brand);
  await page.getByLabel("Voltagem",{exact:true}).selectOption(v.voltage);
  await page.locator("#price-toggle").click();
  await page.getByLabel("Mínimo (R$)").fill(String(bound / 100 + 1));
  await page.getByLabel("Máximo (R$)").fill(String(bound / 100));
  await page.getByRole("button",{name:"Aplicar",exact:true}).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.getByLabel("Mínimo (R$)").fill(String(bound / 100));
  await page.getByRole("button",{name:"Aplicar",exact:true}).click();
  const match = selectOffers(catalog,{query:p.name,category:p.category,brand:p.brand,voltage:v.voltage,min:bound,max:bound});
  await expect(page.locator(".card")).toHaveCount(match.rows.length);
  if (match.rows.length) await expect(page.locator(".card-price").first()).toHaveText(money(v.price));
  await page.getByRole("button",{name:"Limpar filtros",exact:true}).first().click();
  await expect(page.locator("#results-count")).toHaveText(catalog.products.length + " modelos");
  await page.getByRole("searchbox").fill("nenhum-modelo-com-este-nome");
  await expect(page.getByRole("heading",{name:"Nenhum modelo encontrado"})).toBeVisible();
  await expect(page.locator("#catalog-announcer")).toHaveText(/Nenhum modelo encontrado\..*Limpar filtros\.$/);
  await page.locator("#empty").getByRole("button",{name:"Limpar filtros",exact:true}).click();
  await expect(page.getByRole("searchbox")).toBeFocused();
});
test("o favorito persiste ao recarregar e pode ser removido", async ({ page }) => {
  const name = await page.locator(".card h3").first().innerText();
  await page.locator(".fav-btn").first().click();
  await page.locator("#nav-favorites").click();
  await expect(page.locator(".card")).toHaveCount(1);
  await page.reload();
  await expect(page.locator(".card h3")).toHaveText(name);
  await page.locator(".fav-btn").click();
  await expect(page.getByRole("heading",{name:"Seus favoritos começam aqui"})).toBeVisible();
  await page.getByRole("link",{name:"Explorar o radar"}).click();
  await expect(page.locator("#catalog-title")).toHaveText("Produtos no radar");
});
test("os filtros de oportunidades e alertas correspondem à classificação dos dados", async ({ page }) => {
  for (const group of ["good","alert"]) {
    await page.locator('[data-group="' + group + '"]').click();
    const matches = selectOffers(catalog,{group}).rows;
    await expect(page.locator(".card")).toHaveCount(Math.min(12,matches.length));
    if (!matches.length) await expect(page.locator("#empty")).toBeVisible();
  }
  await page.locator('[data-group="all"]').click();
  await page.getByLabel("Ordenar produtos").selectOption("low");
  const first = selectOffers(catalog,{sort:"low"}).rows[0];
  await expect(page.locator(".card h3").first()).toHaveText(first.product.name);
  await page.getByRole("button",{name:"Como funciona o radar"}).click();
  await expect(page.getByRole("dialog").getByRole("heading",{name:"Fontes monitoradas"})).toBeVisible();
  await expect(page.locator("#source-list a")).toHaveCount(catalog.sources.length);
  await page.getByRole("button",{name:"Fechar explicação"}).click();
});
test("o histórico carrega o SKU certo e permite trocar variante, período e consultar a fonte", async ({ page, request },info) => {
  const p = catalog.products.find(p => p.variants.length > 1) || catalog.products[0];
  const history = await (await request.get("./data/history/" + p.id + ".json")).json();
  await page.getByRole("searchbox").fill(p.name);
  await page.locator(".history-link").first().click();
  await expect(page.getByRole("dialog").getByRole("heading",{name:p.name})).toBeVisible();
  const v = p.variants.at(-1);
  await page.getByLabel("Variante do produto").selectOption(v.id);
  await page.getByRole("button",{name:"Tudo",exact:true}).click();
  await expect(page.getByRole("link",{name:"Ver na loja"})).toHaveAttribute("href",v.url);
  await expect(page.getByRole("link",{name:"Dados da fonte"})).toHaveAttribute("href",p.api);
  const points = history.variants[v.id].points;
  await expect(page.locator(".chart circle")).toHaveCount(points.filter(p=>p.price !== null).length);
  await page.locator(".readings summary").click();
  await expect(page.locator(".readings tbody tr")).toHaveCount(points.length);
  await page.screenshot({path:info.outputPath("historico.png")});
  const deepLink = page.url();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto(deepLink);
  await expect(page.getByLabel("Variante do produto")).toHaveValue(v.id);
  await page.getByRole("button",{name:"Fechar histórico"}).click();
  await expect(page.locator("#detail")).toBeHidden();
});
test("erros de catálogo e histórico têm recuperação", async ({ page }) => {
  await page.route("**/data/catalog.json",route=>route.fulfill({status:503,body:""}),{times:1});
  await page.reload();
  await page.getByRole("button",{name:"Tentar novamente"}).click();
  await expect(page.locator(".card").first()).toBeVisible();
  await page.route("**/data/history/*.json*",route=>route.fulfill({status:503,body:""}),{times:1});
  await page.locator(".history-link").first().click();
  await page.getByRole("button",{name:"Tentar novamente"}).click();
  await expect(page.locator(".readings")).toBeVisible();
});
