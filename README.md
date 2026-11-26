# Torre dos Eletros

Radar brasileiro de preços de eletrodomésticos. O catálogo permite filtrar por categoria, marca, voltagem e faixa de preço, salvar favoritos neste navegador e consultar o histórico de cada variante. [Abrir o site](https://seolouza.github.io/torre-dos-eletros/)

## De onde vêm os dados

O coletor consulta por ID fixo os catálogos VTEX das lojas oficiais de Brastemp, Consul, Electrolux e Panasonic. A seleção inicial cobre 24 modelos de oito categorias. Cada detalhe apresenta o SKU, o vendedor, a página da variante, a consulta pública de origem e o horário de Brasília. As fotos dos produtos vêm das lojas. A imagem de capa é uma ilustração editorial.

Os registros usam centavos de real e data ISO em UTC. A série de cada produto distingue SKU, voltagem e vendedor. O campo de preço usa o valor de venda publicado na oferta, sem frete ou cupom. O preço “de” anunciado fica em outro campo. Produtos sem estoque recebem preço nulo. Uma falha de consulta preserva as leituras já obtidas e interrompe a classificação da variante. A interface também sinaliza leituras com mais de 12 horas. O gráfico interrompe a linha se há indisponibilidade ou um intervalo maior que nove horas.

O catálogo atual fica em [site/data/catalog.json](site/data/catalog.json). Os registros por SKU ficam em [site/data/history](site/data/history). O histórico começa no primeiro acesso bem-sucedido a cada oferta. Os favoritos usam armazenamento local do navegador.

## Como o radar classifica

A referência é a mediana das medianas diárias nos 30 dias de calendário anteriores, no fuso de Brasília. São necessários pelo menos sete dias distintos com preços disponíveis. Uma variante em formação aparece como **Em observação**.

| Classificação | Critério em relação à referência |
| --- | --- |
| Ótima oportunidade | Preço atual pelo menos 15% menor |
| Boa oportunidade | Preço atual entre 8% e menos de 15% abaixo |
| Acima do habitual | Preço atual pelo menos 8% maior |
| Preço habitual | Demais variações sem sinal de alerta |

**Promoção em alerta** tem precedência quando o valor atual permanece em pelo menos 97% da referência e ocorre uma destas situações.

1. A loja anuncia desconto de pelo menos 10% sobre um preço “de” pelo menos 10% acima da referência.
2. Nas últimas 72 horas, observamos um preço de venda pelo menos 12% acima da referência e 10% acima do valor atual.

O detalhe mostra o motivo e os valores observados. O indicador aponta uma possível falsa promoção. A confirmação de uma conduta comercial exige informações adicionais.

## Coleta automática e publicação

O GitHub Actions coleta às **03h17, 09h17, 15h17 e 21h17 de Brasília**. O horário de início pode variar com a fila do GitHub. Também é possível iniciar uma coleta manual pela aba Actions. Uma coleta bem-sucedida valida os dados, grava um commit e publica o mesmo catálogo no GitHub Pages. Falha total de coleta preserva a última publicação. Alterações de código em main passam pela suíte funcional e por testes de navegador antes da publicação. [Execuções do radar](https://github.com/seolouza/torre-dos-eletros/actions/workflows/radar.yml)

Para acompanhar outro modelo, adicione seu ID, loja, categoria e título em [scripts/sources.mjs](scripts/sources.mjs). Preços, estoques e séries são gerados pelo coletor.

## Desenvolvimento

Use Node.js 22 ou posterior. A aplicação e o coletor usam APIs nativas. O Playwright é uma dependência de desenvolvimento.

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
