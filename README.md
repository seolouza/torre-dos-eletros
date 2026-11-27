# Torre dos Eletros

Radar brasileiro de preços de eletrodomésticos. Compare ofertas por loja, categoria, marca, voltagem e faixa de preço, salve favoritos e consulte o histórico de cada variante. [Abrir o site](https://seolouza.github.io/torre-dos-eletros/)

## Como adicionar um produto pelo site

Abra **Adicionar produto**, cole o link da página do eletrodoméstico e escolha uma categoria, se desejar. O site abre uma solicitação preenchida no GitHub. Entre na sua conta e confirme o envio. O cadastro automático aceita páginas de produto das lojas Brastemp, Consul, Electrolux e Panasonic enviadas pelo proprietário do repositório. Outros participantes e links de outros varejistas entram como sugestões para revisão.

O coletor confere o produto no catálogo da loja. Depois da primeira coleta válida e da publicação, o modelo aparece no radar. O histórico começa com os preços que a loja efetivamente informar. O pedido pode ser acompanhado na [lista de solicitações](https://github.com/seolouza/torre-dos-eletros/issues).

## De onde vêm os dados

O coletor consulta por ID fixo os catálogos públicos das lojas de fábrica Brastemp, Consul, Electrolux e Panasonic. A seleção inclui fogões de embutir, fogões de piso, cooktops, fornos, depuradores e secadoras. As fotos dos produtos vêm das lojas. A imagem de capa é uma ilustração editorial.

| Varejista | Origem do preço | Identificação da oferta |
| --- | --- | --- |
| Fast Shop | Catálogo público da própria loja | Produto, SKU, EAN, voltagem e vendedor Fast Shop |
| Amazon Brasil | Cupoom e RedeAchados | ASIN e modelo do anúncio, com vendedor e horário quando publicados |
| Magalu | Catálogo público do Jota Agora | SKU do Magalu, voltagem ou código comercial da variante, vendedor e preço no Pix |

O detalhe de cada oferta mostra o vendedor, a condição de pagamento, o horário da leitura, a fonte e o link de compra. No Magalu, a última mudança publicada pode anteceder a consulta ao comparador. Na Amazon, um horário publicado sem data é identificado dessa forma. Os valores dos intermediários recebem a indicação **Via comparador**.

Os registros usam centavos de real e data ISO em UTC. A série de cada produto distingue SKU, voltagem e vendedor. O campo de preço usa o valor de venda publicado na oferta, sem frete ou cupom. O preço “de” anunciado fica em outro campo. Produtos sem estoque recebem preço nulo. Uma falha de consulta preserva as leituras já obtidas e interrompe a classificação da variante. A interface também sinaliza leituras com mais de 12 horas. O gráfico interrompe a linha se há indisponibilidade ou um intervalo maior que nove horas.

O catálogo de fábrica, as ofertas adicionais e as coletas por SKU estão nos arquivos públicos. [Catálogo](site/data/catalog.json), [varejistas](site/data/retail.json) e [registros por SKU](site/data/history)

**Histórico anterior** reúne datas e preços publicados por Cupoom, FarejaPreço, Jota Agora, Shoprime, RedeAchados, CaiuPreço e IA da Economia. Cada série informa modelo, loja ou conjunto de anúncios, fonte, condições e voltagem disponível. O importador guarda as datas civis publicadas. Nas séries com horários Unix, usa o dia em Brasília. Uma promoção com período só fornece um ponto na data de início. Dias sem registro ficam em branco. [Séries e fontes](site/data/market-history.json)

## Como o radar classifica

A referência é a mediana das medianas diárias nos 30 dias de calendário anteriores, no fuso de Brasília. São necessários pelo menos sete dias distintos com preços disponíveis. Enquanto as coletas próprias se formam, o radar pode usar uma tabela diária com a mesma loja, vendedor, EAN, voltagem e condição de preço anunciado. A série habilitada para a EAF90 de 127 V vem da tabela da própria Electrolux no FarejaPreço. O detalhe da oferta informa a mediana e o link da série usada. As demais variantes em formação aparecem como **Em observação**.

| Classificação | Critério em relação à referência |
| --- | --- |
| Ótima oportunidade | Preço atual pelo menos 15% menor |
| Boa oportunidade | Preço atual entre 8% e menos de 15% abaixo |
| Acima do habitual | Preço atual pelo menos 8% maior |
| Preço habitual | Demais variações sem sinal de alerta |

**Promoção em alerta** tem precedência quando o valor atual permanece em pelo menos 97% da referência e ocorre uma destas situações.

1. A loja anuncia desconto de pelo menos 10% sobre um preço “de” pelo menos 10% acima da referência.
2. Nas últimas 72 horas, as coletas diretas com horário registraram um preço de venda pelo menos 12% acima da referência e 10% acima do valor atual.

O detalhe mostra o motivo e os valores observados. O indicador aponta uma possível falsa promoção. A confirmação de uma conduta comercial exige informações adicionais.

## Coleta automática e publicação

O GitHub Actions coleta às **03h17, 09h17, 15h17 e 21h17 de Brasília**. O horário de início pode variar com a fila do GitHub. Também é possível iniciar uma coleta manual pela aba Actions. Uma coleta bem-sucedida valida os dados, grava um commit e publica o mesmo catálogo no GitHub Pages. Falha total de coleta preserva a última publicação. Alterações de código em main passam pela suíte funcional e por testes de navegador antes da publicação. [Execuções do radar](https://github.com/seolouza/torre-dos-eletros/actions/workflows/radar.yml)

Os modelos têm IDs fixos. Para adicionar um varejista, cadastre o identificador exato de cada anúncio e sua origem. Para importar histórico, confira o modelo, a loja, a variante e a data das leituras na página original. [Modelos](scripts/sources.mjs), [ofertas de varejo](scripts/retailers.mjs) e [fontes históricas](scripts/history-sources.mjs)

## Desenvolvimento

Use Node.js 22 ou posterior. O site usa módulos JavaScript nativos, o coletor usa Cheerio para ler as páginas públicas, e os testes de navegador usam Playwright.

~~~sh
npm ci
npm start
npm run collect
npm test
npm run check:data
~~~

A prévia abre em http://127.0.0.1:4173/torre-dos-eletros/. Para testar a interface, execute os comandos abaixo. No Windows, a configuração usa o Microsoft Edge instalado. Nos demais sistemas, usa o Chromium do Playwright.

~~~sh
npx playwright install chromium
npm run test:browser
~~~

Os testes usam os registros reais do repositório e razões numéricas para testar os limites da classificação. Capturas de celular e desktop ficam em test-results. Defina TEST_BASE_URL com a URL publicada para repetir os testes sobre a versão hospedada.
