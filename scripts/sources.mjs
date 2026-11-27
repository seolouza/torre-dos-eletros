import { readFile } from "node:fs/promises";

// IDs dos produtos nos catálogos públicos. Os títulos curtos identificam os mesmos modelos.
export const sources = [
  { id: "brastemp", name: "Brastemp", origin: "https://www.brastemp.com.br", sellerId: "1" },
  { id: "consul", name: "Consul", origin: "https://www.consul.com.br", sellerId: "1" },
  { id: "electrolux", name: "Electrolux", origin: "https://loja.electrolux.com.br", sellerId: "1" },
  { id: "panasonic", name: "Panasonic", origin: "https://loja.panasonic.com.br", sellerId: "1" },
];

const initialProducts = [
  ["brastemp", "2016489", "Fogões de embutir", "Fogão de Embutir Inox 4 bocas Dupla Chama BYO4EBR"],
  ["brastemp", "20127872", "Geladeiras", "Geladeira Inverse Frost Free 500 L BRE66AK"],
  ["consul", "20127885", "Lavadoras", "Lavadora 14 kg com Modo Eco CWN14AB"],
  ["electrolux", "2012927", "Air fryers", "Air Fryer Oven Rita Lobo 12 L EAF85"],
  ["panasonic", "45222", "Micro-ondas", "Micro-ondas Ideal+ Black Glass 34 L ST66"],
  ["consul", "1519", "Fogões", "Fogão 5 bocas Inox com Mesa de Vidro CFS5VAR"],
  ["electrolux", "2011327", "Fogões de embutir", "Fogão de Embutir 5 bocas com Grill e Mesa de Vidro FE5EB"],
  ["brastemp", "20101459", "Lava-louças", "Lava-louças Smart Sensor 15 serviços BLF61AR"],
  ["brastemp", "934", "Cooktops", "Cooktop Gourmand Inox 5 bocas BDK75DR"],
  ["consul", "20112455", "Fornos", "Forno de Embutir Elétrico 84 L COB84BE"],
  ["electrolux", "2006118", "Secadoras", "Secadora de Roupas de Parede e Piso 11 kg SVB11"],
  ["electrolux", "2011293", "Depuradores", "Depurador Retrátil Efficient 60 cm DE6RB"],
  ["brastemp", "2003590", "Fogões de embutir", "Fogão de Embutir 5 bocas com Turbo Chama BYS5PCR"],
  ["brastemp", "20127851", "Geladeiras", "Geladeira Duplex Frost Free 385 L BRM46MK"],
  ["consul", "20127961", "Lavadoras", "Lavadora com Dosagem Econômica 10 kg CWB10BB"],
  ["electrolux", "2004032", "Air fryers", "Air Fryer Oven Rita Lobo 12 L com Espeto EAF90"],
  ["panasonic", "45049", "Micro-ondas", "Micro-ondas Ideal+ Espelhado 27 L ST55"],
  ["consul", "1161", "Fogões", "Fogão Inox 4 bocas com Mesa de Vidro CFO4VAR"],
  ["electrolux", "2003986", "Fogões de embutir", "Fogão de Embutir Experience 5 bocas com Grill FE5EC"],
  ["brastemp", "20112401", "Lava-louças", "Lava-louças Smart Sensor Inox 14 serviços BLF60AR"],
  ["brastemp", "20124733", "Cooktops", "Cooktop a Gás 5 bocas com Chama Simmer BDD75BE"],
  ["consul", "20112456", "Fornos", "Forno de Embutir a Gás com Grill 78 L COA84CE"],
  ["brastemp", "20128059", "Geladeiras", "Geladeira French Door Black Inox 630 L BRO88AE"],
  ["consul", "20127959", "Lavadoras", "Lavadora 16 kg com Modo Eco CWN16AB"],
  ["brastemp", "2016479", "Fogões de embutir", "Fogão de Embutir 4 bocas com Mesa de Vidro BYO4XAE"],
  ["electrolux", "2002840", "Secadoras", "Secadora de Roupas Essential Care 11 kg STL11"],
  ["electrolux", "2012402", "Air fryers", "Air Fryer Oven Experience Vermelha 12 L EAF86"],
  ["panasonic", "45353", "Micro-ondas", "Micro-ondas Ideal+ Black Glass 21 L ST26"],
  ["consul", "1516", "Fogões", "Fogão Inox 6 bocas com Botões Removíveis CFS6NAR"],
  ["brastemp", "20100903", "Lava-louças", "Lava-louças Preta 8 serviços BLF08AE"],
  ["electrolux", "2011267", "Air fryers", "Air Fryer Expert com Vapor 7 L EAF180"],
  ["brastemp", "2003591", "Fogões de embutir", "Fogão de Embutir 5 bocas com Mesa de Vidro BYS5VCR"],
  ["electrolux", "2012931", "Depuradores", "Depurador de Ar Inox 80 cm com Filtragem Dupla DE8SS"],
  ["panasonic", "45223", "Micro-ondas", "Micro-ondas Intuitive+ 4 em 1 com Airfryer 30 L CD89"],
];

export const watchlistFile = new URL("./watchlist.json", import.meta.url);
export const addedProducts = JSON.parse(await readFile(watchlistFile, "utf8"));
export const watchlist = [...initialProducts, ...addedProducts]
  .map(([source, productId, category, name], order) => ({ source, productId, category, name, order, id: source + "-" + productId }));

export function endpoint(source, ids) {
  const url = new URL("/api/catalog_system/pub/products/search", source.origin);
  for (const id of ids) url.searchParams.append("fq", "productId:" + id);
  url.searchParams.set("_from", "0");
  url.searchParams.set("_to", String(ids.length - 1));
  return url.href;
}
