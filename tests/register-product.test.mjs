import assert from "node:assert/strict";
import test from "node:test";
import { issueTitle, parseIssue, parseProductUrl, resolveProduct } from "../scripts/register-product.mjs";

const productUrl = "https://www.consul.com.br/maquina-de-lavar-14kg-branca-consul-com-modo-eco-cwn14ab/p";
const owner = { login: "seolouza" };
const event = {
  issue: { user: owner, author_association: "OWNER", state: "open", title: issueTitle, body: "URL: " + productUrl },
  sender: owner,
  repository: { full_name: "seolouza/torre-dos-eletros", default_branch: "main" },
};
const withBody = body => ({ ...event, issue: { ...event.issue, body } });

test("cadastro aceita o domínio oficial e ignora parâmetros de rastreamento", () => {
  const request = parseIssue(withBody("URL: " + productUrl + "?skuId=1&redirect=https://example.com/#sku\r\n\r\nCategoria: Lavadoras"));
  assert.equal(request.source.id, "consul");
  assert.equal(request.slug, "maquina-de-lavar-14kg-branca-consul-com-modo-eco-cwn14ab");
  assert.equal(request.category, "Lavadoras");
  assert.equal(parseIssue(event).category, null);
});

test("somente o proprietário do repositório correto pode cadastrar produtos", () => {
  assert.throws(() => parseIssue({ ...event, sender: { login: "alguem" } }), /proprietário/);
  assert.throws(() => parseIssue({ ...event, issue: { ...event.issue, user: { login: "alguem" } } }), /proprietário/);
  assert.throws(() => parseIssue({ ...event, issue: { ...event.issue, author_association: "NONE" } }), /proprietário/);
  assert.throws(() => parseIssue({ ...event, repository: { ...event.repository, full_name: "outra/pagina" } }), /proprietário/);
  assert.throws(() => parseIssue({ ...event, issue: { ...event.issue, state: "closed" } }), /proprietário/);
  assert.throws(() => parseIssue(withBody(event.issue.body + "\nURL: " + productUrl)), /uma linha/);
  assert.throws(() => parseIssue(withBody(event.issue.body + "\nCategoria: <script>")), /texto simples/);
});

test("URL de produto rejeita domínios, credenciais, portas e caminhos inesperados", () => {
  for (const value of [
    "http://www.consul.com.br/slug/p",
    "https://www.consul.com.br.example.org/slug/p",
    "https://abc@www.consul.com.br/slug/p",
    "https://www.consul.com.br:443/slug/p",
    "https://www.consul.com.br/outro/../slug/p",
    "https://www.consul.com.br/slug%2fp/p",
    "https://www.consul.com.br/slug",
    "https://127.0.0.1/slug/p",
  ]) assert.throws(() => parseProductUrl(value), /HTTPS|loja oficial/, value);
});

test("consulta somente a API VTEX oficial e exige correspondência exata do link", async () => {
  const request = parseIssue(event);
  const match = { link: productUrl, productId: "20127885", productName: 'Lavadora 14 kg: Modo Eco + 22"', categories: ["/Lavanderia/Lavadoras/"] };
  const other = { ...match, link: "https://www.consul.com.br/outro-modelo/p", productId: "21" };
  const fetcher = (api, options) => {
    assert.equal(api.href, request.source.origin + "/api/catalog_system/pub/products/search/" + request.slug + "/p");
    assert.equal(options.redirect, "error");
    return Response.json([other, match]);
  };
  assert.deepEqual(await resolveProduct(request, fetcher), {
    id: "consul-20127885",
    row: ["consul", "20127885", "Lavadoras", match.productName],
  });
  const accepted = await resolveProduct({ ...request, category: "Lavanderia" }, fetcher);
  assert.equal(accepted.row[2], "Lavanderia");
  await assert.rejects(() => resolveProduct(request, () => Response.json([other])), /exatamente um/);
  await assert.rejects(() => resolveProduct(request, () => Response.json([match, match])), /exatamente um/);
  await assert.rejects(() => resolveProduct(request, () => Response.json([{ ...match, productId: "../config" }])), /inválido/);
});
