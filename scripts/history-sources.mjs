import { retailListings } from "./retailers.mjs";

const source = (id, productId, model, gtin, voltage, store, provider, url, condition, extra = {}) => ({
  id, productId, model, gtin, voltage, store, seller: null, provider, url,
  condition, kind: 'tracking', ...extra,
});

const cupoom = (id, productId, model, gtin, voltage, store, slug) => source(
  id, productId, model, gtin, voltage, store, 'Cupoom', 'https://cupoom.com.br/produtos/' + slug,
  'Capturas do anúncio. A fonte não especifica pagamento, frete ou cupom por leitura.',
);

const fareja = (id, productId, model, gtin, voltage, store, slug, extra) => source(
  id, productId, model, gtin, voltage, store, 'FarejaPreço', 'https://farejapreco.com.br/p/' + slug,
  'Preço anunciado em cada leitura, sem frete, cupom, desconto no Pix ou cashback.', extra,
);

export const historySources = [
  cupoom('cupoom-blf61ar-fastshop-127', 'brastemp-20101459', 'BLF61AR', '7891129582026', '127 V', 'Fast Shop',
    'lava-loucas-brastemp-com-smart-sensor-inox-com-15-servicos-05-ljazaz9'),
  cupoom('cupoom-brm46mk-americanas-220', 'brastemp-20127851', 'BRM46MK', '7891129598799', '220 V', 'Americanas',
    'geladeira-refrigerador-brastemp-frost-free-duplex-385l-brm46mk-evox-n3pn8mi'),
  cupoom('cupoom-byo4ebr-fastshop', 'brastemp-2016489', 'BYO4EBR', '7891129530331', 'Bivolt', 'Fast Shop',
    'fogao-brastemp-4-bocas-de-embutir-inox-com-dupla-chama-e-grades-u4vzfn1'),
  cupoom('cupoom-bys5pcr-fastshop', 'brastemp-2003590', 'BYS5PCR', '7891129264625', 'Bivolt', 'Fast Shop',
    'fogao-brastemp-5-bocas-de-embutir-inox-com-turbo-chama-e-touch-timer-yp9adqg'),
  source('shoprime-cwb10bb', 'consul-20127961', 'CWB10BB', null, null, 'Ofertas acompanhadas', 'Shoprime',
    'https://www.shoprime.com.br/produto/maquina-de-lavar-consul-10-kg-dosagem-economica-cwb10bb-branca',
    'A Shoprime reúne preços de anúncios do modelo. A loja, a voltagem e o pagamento de cada ponto não são identificados.'),
  source('redeachados-cfs5var-amazon', 'consul-1519', 'CFS5VAR', null, 'Bivolt', 'Amazon', 'RedeAchados',
    'https://redeachados.com.br/achado/fogao-consul-5-bocas-cor-inox-com-mesa-de-vidro-e-grade-de-ferro-fundido-cfs5var/',
    'Leituras do anúncio Amazon B07FTNP6GV. A fonte não informa pagamento nem frete.'),
  source('redeachados-eaf85-shopee', 'electrolux-2012927', 'EAF85', null, null, 'Shopee', 'RedeAchados',
    'https://redeachados.com.br/achado/air-fryer-oven-electrolux-por-rita-lobo-12l-digital-grafite-experience-1700w-eaf/',
    'Leituras do anúncio na Shopee. A fonte não informa voltagem, pagamento ou frete.'),
  fareja('fareja-cwn14ab-ml-127', 'consul-20127885', 'CWN14AB', null, '127 V', 'Mercado Livre',
    'mercadolivre-MLB66484708/maquina-de-lavar-consul-14kg-branca-com-modo-eco-cwn14ab'),
  fareja('fareja-cwn14ab-ml-220', 'consul-20127885', 'CWN14AB', null, '220 V', 'Mercado Livre',
    'mercadolivre-MLB66787132/maquina-de-lavar-consul-14kg-branca-com-modo-eco-cwn14ab'),
  fareja('fareja-eaf90-electrolux-127', 'electrolux-2004032', 'EAF90', '7896347195867', '127 V', 'Electrolux',
    'awin-17858-43821301168/air-fryer-oven-electrolux-rita-lobo-12l-digital-grafite-c-espeto-e-grelhas-antia',
    { seller:'Electrolux', dailyReference:true }),
  source('caiupreco-st66-ml-127', 'panasonic-45222', 'NN-ST66NBRU', null, '127 V', 'Mercado Livre', 'CaiuPreço',
    'https://caiupreco.com.br/produto/microondas-panasonic-nn-st66nbru-black-glass-34l-dupla-refeicao-mlb22491295',
    'Preços publicados para o anúncio MLB22491295. Cada intervalo usa a data de início publicada.',
    { kind: 'promotion' }),
  ...retailListings.filter(listing => listing.storeId === 'magalu').map(listing =>
    source('jota-' + listing.sku, listing.productId, listing.model, null, listing.voltage, 'Magalu', 'Jota Agora', listing.evidenceUrl,
      'Mudanças de preço do anúncio. A forma de pagamento de cada registro anterior não foi especificada.',
      { sku: listing.sku, seller: listing.seller })),
  source('iada-eaf90-amazon-220', 'electrolux-2004032', 'EAF90', null, '220 V', 'Amazon', 'IA da Economia',
    'https://iadaeconomia.net.br/produto/electrolux-air-fryer-forno-5-x-1-12l-1700w-digital-espeto-gi-47549',
    'Preços publicados para o ASIN B0BYK2VCP7. Frete à parte. Consulte na fonte as condições de cada promoção.', { kind: 'promotion' }),
];
