import { test, expect } from "@playwright/test";
import { attachMarket, civilDate, selectOffers, money } from "../../site/model.js";

let catalog;
test.beforeAll(async ({ request }) => {
  const datasets = await Promise.all(["catalog","retail","market-history"].map(async file => {
    const response = await request.get("./data/" + file + ".json");
    expect(response.ok()).toBe(true);
    return response.json();
  }));
  catalog = attachMarket(...datasets);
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
  const p = catalog.products.find(p => p.variants.filter(v=>!v.storeId).length > 1) || catalog.products[0];
  const history = await (await request.get("./data/history/" + p.id + ".json")).json();
  await page.getByRole("searchbox").fill(p.name);
  await page.locator(".history-link").first().click();
  await expect(page.getByRole("dialog").getByRole("heading",{name:p.name})).toBeVisible();
  const v = p.variants.filter(v=>!v.storeId).at(-1);
  await page.getByLabel("Variante do produto").selectOption(v.id);
  await page.getByRole("button",{name:"Tudo",exact:true}).click();
  await expect(page.getByRole("link",{name:"Ver na loja"})).toHaveAttribute("href",v.url);
  await expect(page.getByRole("link",{name:"Dados da fonte"})).toHaveAttribute("href",p.api);
  const points = history.variants[v.id].points;
  await expect(page.locator("#plot .chart circle")).toHaveCount(points.filter(p=>p.price !== null).length);
  await page.locator("#plot .readings summary").click();
  await expect(page.locator("#plot .readings tbody tr")).toHaveCount(points.length);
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
  await page.getByLabel("Loja",{exact:true}).selectOption("consul");
  await page.locator(".history-link").first().click();
  await page.getByRole("button",{name:"Tentar novamente"}).click();
  await expect(page.locator("#plot .readings")).toBeVisible();
});

test("varejistas têm filtros, vendedor, condição, link de compra e fonte próprios", async ({page},info) => {
  for (const id of ["amazon","magalu","fastshop"]) {
    await page.getByLabel("Loja",{exact:true}).selectOption(id);
    const matches = selectOffers(catalog,{store:id}).rows;
    expect(matches.length).toBeGreaterThan(0);
    await expect(page.locator(".card")).toHaveCount(Math.min(12,matches.length));
    const {product,variant} = matches[0];
    await expect(page.locator(".card .source-line").last()).toContainText(variant.store);
    await page.locator(".history-link").first().click();
    await expect(page.getByRole("link",{name:"Ver na loja"})).toHaveAttribute("href",variant.url);
    await expect(page.getByRole("link",{name:"Dados da fonte"})).toHaveAttribute("href",variant.evidenceUrl);
    await expect(page.locator(".source-time")).toContainText(variant.payment);
    if (variant.indirect) await expect(page.locator(".detail-top")).toContainText("via " + variant.provider);
    await page.locator(".compare summary").click();
    const other = product.variants.find(v=>v.id !== variant.id);
    await expect(page.locator(".compare li")).toHaveCount(product.variants.length);
    if (id === "amazon") await page.screenshot({path:info.outputPath("comparar-lojas.png")});
    await page.locator('[data-offer="' + other.id + '"]').click();
    await expect(page.getByLabel("Variante do produto")).toHaveValue(other.id);
    await expect(page.getByRole("link",{name:"Ver na loja"})).toHaveAttribute("href",other.url);
    await page.getByRole("button",{name:"Fechar histórico"}).click();
  }
});

test("fogões de embutir têm histórico datado com gráfico e acesso à publicação original", async ({page},info) => {
  await page.getByLabel("Categoria",{exact:true}).selectOption("Fogões de embutir");
  expect(await page.locator(".card").count()).toBeGreaterThanOrEqual(6);
  await page.getByRole("button",{name:"Com histórico anterior"}).click();
  const target = catalog.products.find(p=>p.category === "Fogões de embutir" && p.archives.length);
  await page.getByRole("searchbox").fill(target.name);
  await page.locator(".history-link").click();
  const series = target.archives[0];
  await page.locator("#archive-series").selectOption(series.id);
  await expect(page.locator("#archive-plot .chart circle")).toHaveCount(series.points.length);
  await expect(page.getByRole("link",{name:"Conferir em " + series.provider})).toHaveAttribute("href",series.url);
  await page.locator(".archive-readings summary").click();
  await expect(page.locator(".archive-readings tbody tr")).toHaveCount(series.points.length);
  const p = series.points[0];
  const row = page.locator(".archive-readings tbody tr").filter({hasText:civilDate(p.date)}).filter({hasText:money(p.price)});
  await expect(row.first()).toBeVisible();
  await expect(row.first().locator("td").first()).toHaveText(civilDate(p.date));
  await page.locator(".archive-readings summary").click();
  await page.locator("#archive-title").scrollIntoViewIfNeeded();
  await page.screenshot({path:info.outputPath("historico-anterior.png")});
});

test("o catálogo continua acessível se o histórico externo não carregar", async ({page}) => {
  await page.route("**/data/market-history.json",route=>route.fulfill({status:503,body:""}),{times:1});
  await page.reload();
  await expect(page.locator(".card").first()).toBeVisible();
  await expect(page.locator("#data-status")).toBeVisible();
  await page.getByRole("button",{name:"Recarregar dados"}).click();
  await expect(page.locator("#data-status")).toBeHidden();
  await page.getByRole("button",{name:"Com histórico anterior"}).click();
  await expect(page.locator(".card").first()).toBeVisible();
});
