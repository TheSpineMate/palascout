import { convertCurrency, roundUsd } from './rates.mjs';
import { buildStoreVariantUrl } from './affiliates.mjs';
import { cleanInlineTitle, compileSkipMatcher } from './download.mjs';

export const CATEGORY_FLOORS_USD = {
  'power-rackets': 48,
  'hybrid-rackets': 48,
  'control-rackets': 45,
  'light-rackets': 30,
  'padel-shoes': 38
};

// Reject placeholder prices >= 850 USD or exact native 999 / 999.99 / 9999
export const MAX_VARIANT_PRICE_USD = 849.99;

// Multi-sport stores where shoes and rackets MUST carry explicit padel proof or signature padel model names
const MULTI_SPORT_STORES = new Set([
  'iambeachtennis',
  'racquetguys-ca',
  'controlthet-ca',
  'osaka-us',
  'osaka-eu',
  'racketnow',
  'ongoal',
  'dropshot'
]);

// Official brand stores mapped to their canonical brand name
const STORE_DEFAULT_BRAND = {
  blancapadel: 'Blanca Padel',
  'nox-us': 'NOX',
  'nox-eu': 'NOX',
  'siux-us': 'Siux',
  'siux-eu': 'Siux',
  'cork-us': 'Cork',
  'osaka-us': 'Osaka',
  'osaka-eu': 'Osaka',
  starvie: 'StarVie',
  dropshot: 'Drop Shot',
  oxdog: 'Oxdog',
  tacticalpadel: 'Tactical Padel',
  slazengerpadel: 'Slazenger',
  'bullpadel-au': 'Bullpadel'
};

// Brands that NEVER make padel rackets or padel shoes (casual clogs, running, apparel-only, eyewear, nets, nutrition, braces)
const BLOCKED_NON_PADEL_BRANDS = new Set([
  'nike',
  'on',
  'crocs',
  'birkenstock',
  'quiet-please',
  'red-bull-spect-eyewear',
  'red-bull-spect',
  'bolle',
  'floky',
  'overstims',
  'overstim-s',
  'emoi',
  'maison-du-filet',
  'tegra',
  'toolz',
  'voon',
  'zastor',
  'padelplay',
  'gimadd',
  'acepad',
  'tiva',
  'joyas',
  'pinq'
]);

// Brands valid ONLY for `padel-shoes` (never allowed in the 4 padel racket categories)
const SHOE_ONLY_BRAND_SLUGS = new Set([
  'asics',
  'mizuno',
  'k-swiss',
  'new-balance',
  'kanso',
  'fila',
  'munich'
]);

// Multi-brand retailer vendor strings (when raw.vendor matches one of these, extract brand from title)
const RETAILER_VENDORS = new Set([
  'padel usa', 'padelusa', 'padelusa.com',
  'casas padel', 'casaspadel', 'casa',
  'padel padel', 'padel padel us', 'padelpadel',
  'padel market', 'padel market usa', 'padel market europe', 'padelmarket',
  'prime padel', 'primepadel',
  'padel store us', 'padelstoreus', 'padel store',
  'i am beach tennis', 'i am beach tennis & padel', 'iambeachtennis',
  'padelgo', 'padelgo canada', 'padel go',
  'padel plus canada', 'padelpluscanada', 'padel plus',
  'padel point', 'padel point canada', 'padel-point', 'padelpoint',
  'padel nation', 'padel nation canada', 'padelnation',
  'racquetguys', 'racquetguys canada', 'racquet guys',
  "control the 't' sports", 'control the t sports', 'control the t', 'controlthet',
  'ninepadel', 'nine padel', 'ninepadel uk',
  'everything padel', 'everything padel uk', 'everything padel australia', 'everythingpadel',
  'express padel', 'express padel uk', 'expresspadel',
  'padelhq', 'padel hq', 'padelhq uk',
  'all things padel', 'all things padel uk', 'allthingspadel',
  'lovepadel', 'love padel', 'lovepadel ireland',
  'padel pro shop', 'padelproshop', 'pro padel', 'pro padel toulouse', 'my pro padel shop', 'mypropadelshop',
  'stock padel', 'stockpadel',
  'padel kiwi', 'padelkiwi',
  'justpadel', 'just padel', 'justpadel europe', 'justpadel australia',
  'padel webshop', 'padelwebshop',
  'bestelpadel', 'bestel padel',
  'padelpatron', 'padel patron',
  'pace shop', 'paceshop', 'pace-shop', 'pace',
  'racketnow', 'racket now',
  'ongoal', 'on goal',
  'esprit padel shop', 'esprit padel', 'esprit-padel-shop', 'esprit padel shop eps',
  'padel avenue', 'padelavenue',
  'padel par 4', 'padelpar4',
  'padel-gear', 'padel gear', 'padel-gear switzerland',
  'padel code', 'padel code australia', 'padelcode',
  'padel racket', 'padel racket australia', 'padelracket'
]);

// 85+ Canonical Padel Racket & Shoe Brands (most specific aliases first)
const BRAND_DEFINITIONS = [
  { name: 'Royal Padel', slug: 'royal-padel', racketBrand: true, aliases: ['royal padel', 'royalpadel'] },
  { name: 'Black Crown', slug: 'black-crown', racketBrand: true, aliases: ['black crown padel', 'black crown', 'blackcrown'] },
  { name: 'Drop Shot', slug: 'drop-shot', racketBrand: true, aliases: ['drop shot espana', 'drop shot padel', 'drop shot official', 'dropshot', 'drop shot'] },
  { name: 'Tactical Padel', slug: 'tactical-padel', racketBrand: true, aliases: ['tactical padel', 'tacticalpadel', 'tactical'] },
  { name: 'Blanca Padel', slug: 'blanca-padel', racketBrand: true, aliases: ['blanca padel', 'blancapadel'] },
  { name: 'COCO Padel', slug: 'coco-padel', racketBrand: true, aliases: ['coco padel', 'cocopadel'] },
  { name: 'RS Padel', slug: 'rs-padel', racketBrand: true, aliases: ['rs by robin soderling', 'rs by robin soederling', 'robin soderling', 'rs padel', 'rs sports'] },
  { name: 'New Balance', slug: 'new-balance', racketBrand: false, shoeOnly: true, aliases: ['new balance', 'newbalance'] },
  { name: 'Middle Moon', slug: 'middle-moon', racketBrand: true, aliases: ['middle moon', 'middlemoon'] },
  { name: 'FZ Forza', slug: 'fz-forza', racketBrand: true, aliases: ['fz forza', 'forza padel'] },
  { name: 'Bidi Badu', slug: 'bidi-badu', racketBrand: false, aliases: ['bidi badu'] },
  { name: "Heroe's", slug: 'heroes', racketBrand: true, aliases: ["heroe's brand sport", 'heroes brand sport', "heroe's padel", 'heroes padel', "heroe's", 'heroes'] },
  { name: 'Ocean Air', slug: 'ocean-air', racketBrand: true, aliases: ['ocean air performance', 'ocean air'] },
  { name: 'Indian Maharadja', slug: 'indian-maharadja', racketBrand: true, aliases: ['the indian maharadja', 'indian maharadja'] },
  { name: 'Pro Kennex', slug: 'pro-kennex', racketBrand: true, aliases: ['pro kennex', 'prokennex'] },
  { name: 'Paddle Coach', slug: 'paddle-coach', racketBrand: true, aliases: ['paddle coach'] },
  { name: 'Stealth Padel', slug: 'stealth-padel', racketBrand: true, aliases: ['stealth padel'] },
  { name: 'Teddy Padel', slug: 'teddy-padel', racketBrand: true, aliases: ['teddy padel'] },
  { name: 'Impero Padel', slug: 'impero-padel', racketBrand: true, aliases: ['impero padel', 'impero'] },
  { name: 'Skull Padel', slug: 'skull-padel', racketBrand: true, aliases: ['skull padel'] },
  { name: 'Power Padel', slug: 'power-padel', racketBrand: true, ambiguousWord: true, aliases: ['power padel'] },
  { name: 'Just Ten', slug: 'just-ten', racketBrand: true, aliases: ['just ten'] },
  { name: "J'hayber", slug: 'jhayber', racketBrand: true, aliases: ["j'hayber", 'jhayber'] },
  { name: 'Bullpadel', slug: 'bullpadel', racketBrand: true, aliases: ['bullpadel australia', 'bullpadel sport', 'bullpadel', 'bull padel'] },
  { name: 'NOX', slug: 'nox', racketBrand: true, aliases: ['nox sport usa', 'nox official', 'nox sport', 'nox padel', 'nox'] },
  { name: 'Adidas', slug: 'adidas', racketBrand: true, aliases: ['adidas padel', 'adidas'] },
  { name: 'Babolat', slug: 'babolat', racketBrand: true, aliases: ['babolat padel', 'babolat'] },
  { name: 'HEAD', slug: 'head', racketBrand: true, aliases: ['head padel', 'head'] },
  { name: 'Siux', slug: 'siux', racketBrand: true, aliases: ['siux padel', 'siux official', 'siux'] },
  { name: 'Wilson', slug: 'wilson', racketBrand: true, aliases: ['wilson padel', 'wilson'] },
  { name: 'StarVie', slug: 'starvie', racketBrand: true, aliases: ['starvie padel', 'star vie', 'starvie'] },
  { name: 'Oxdog', slug: 'oxdog', racketBrand: true, aliases: ['oxdog padel', 'oxdog'] },
  { name: 'Osaka', slug: 'osaka', racketBrand: true, aliases: ['usa b2c osaka world', 'osaka world usa', 'osaka world', 'osaka padel', 'osaka'] },
  { name: 'Lok', slug: 'lok', racketBrand: true, aliases: ['lok padel', 'lok'] },
  { name: 'Pallap', slug: 'pallap', racketBrand: true, aliases: ['pallap padel', 'pallap'] },
  { name: 'Harlem', slug: 'harlem', racketBrand: true, aliases: ['harlem padel', 'harlem'] },
  { name: 'Kanso', slug: 'kanso', racketBrand: false, shoeOnly: true, aliases: ['kanso sports na', 'kanso sports', 'kanso padel', 'kanso'] },
  { name: 'Kuikma', slug: 'kuikma', racketBrand: true, aliases: ['kuikma decathlon', 'kuikma'] },
  { name: 'Varlion', slug: 'varlion', racketBrand: true, aliases: ['varlion padel', 'varlion'] },
  { name: 'Vibor-A', slug: 'vibor-a', racketBrand: true, aliases: ['vibor-a', 'vibora padel', 'vibora'] },
  { name: 'Enebe', slug: 'enebe', racketBrand: true, aliases: ['enebe padel', 'nb enebe', 'enebe'] },
  { name: 'Akkeron', slug: 'akkeron', racketBrand: true, aliases: ['akkeron padel', 'akkeron'] },
  { name: 'Joma', slug: 'joma', racketBrand: true, aliases: ['joma sport', 'joma padel', 'joma'] },
  { name: 'ASICS', slug: 'asics', racketBrand: false, shoeOnly: true, aliases: ['asics padel', 'asics'] },
  { name: 'K-Swiss', slug: 'k-swiss', racketBrand: false, shoeOnly: true, aliases: ['k-swiss', 'kswiss', 'k swiss'] },
  { name: 'Mizuno', slug: 'mizuno', racketBrand: false, shoeOnly: true, aliases: ['mizuno padel', 'mizuno'] },
  { name: 'Puma', slug: 'puma', racketBrand: true, aliases: ['puma padel', 'puma'] },
  { name: 'Lotto', slug: 'lotto', racketBrand: true, aliases: ['lotto sport', 'lotto padel', 'lotto'] },
  { name: 'Munich', slug: 'munich', racketBrand: false, shoeOnly: true, aliases: ['munich sports', 'munich padel', 'munich'] },
  { name: 'Cork', slug: 'cork', racketBrand: true, aliases: ['cork padel usa', 'cork padel', 'cork'] },
  { name: 'Slazenger', slug: 'slazenger', racketBrand: true, aliases: ['slazenger padel', 'slazenger'] },
  { name: 'Hirostar', slug: 'hirostar', racketBrand: true, aliases: ['hirostar padel', 'hirostar'] },
  { name: 'Xcalion', slug: 'xcalion', racketBrand: true, aliases: ['xcalion padel', 'xcalion'] },
  { name: 'Karakal', slug: 'karakal', racketBrand: true, aliases: ['karakal padel', 'karakal'] },
  { name: 'Nordicdots', slug: 'nordicdots', racketBrand: true, aliases: ['nordicdots'] },
  { name: 'DoPadel', slug: 'dopadel', racketBrand: true, aliases: ['dopadel', 'do padel'] },
  { name: 'TwoTwo', slug: 'twotwo', racketBrand: true, aliases: ['twotwo', 'two two'] },
  { name: 'Vibepadel', slug: 'vibepadel', racketBrand: true, aliases: ['vibepadel', 'vibe padel'] },
  { name: 'Y1', slug: 'y1', racketBrand: true, aliases: ['y1 padel', 'y1'] },
  { name: 'STIGA', slug: 'stiga', racketBrand: true, aliases: ['stiga sports', 'stiga padel', 'stiga'] },
  { name: 'Dunlop', slug: 'dunlop', racketBrand: true, aliases: ['dunlop padel', 'dunlop'] },
  { name: 'Tecnifibre', slug: 'tecnifibre', racketBrand: true, aliases: ['tecnifibre padel', 'tecnifibre'] },
  { name: 'Prince', slug: 'prince', racketBrand: true, aliases: ['prince padel', 'prince'] },
  { name: 'Kelme', slug: 'kelme', racketBrand: true, aliases: ['kelme padel', 'kelme'] },
  { name: 'Macron', slug: 'macron', racketBrand: true, aliases: ['macron padel', 'macron'] },
  { name: 'Fila', slug: 'fila', racketBrand: false, shoeOnly: true, aliases: ['fila padel', 'fila'] },
  { name: 'Cartri', slug: 'cartri', racketBrand: true, aliases: ['cartri padel', 'cartri'] },
  { name: 'Kompakt', slug: 'kompakt', racketBrand: true, aliases: ['kompakt padel', 'kompakt'] },
  { name: 'Softee', slug: 'softee', racketBrand: true, aliases: ['softee padel', 'softee'] },
  { name: 'Vairo', slug: 'vairo', racketBrand: true, aliases: ['vairo padel', 'vairo'] },
  { name: 'Sane', slug: 'sane', racketBrand: true, aliases: ['sane padel', 'sane'] },
  { name: 'Mystica', slug: 'mystica', racketBrand: true, aliases: ['mystica padel', 'mystica'] },
  { name: 'Kombat', slug: 'kombat', racketBrand: true, aliases: ['kombat padel', 'kombat'] },
  { name: 'Salming', slug: 'salming', racketBrand: true, aliases: ['salming padel', 'salming'] },
  { name: 'Tretorn', slug: 'tretorn', racketBrand: true, aliases: ['tretorn padel', 'tretorn'] },
  { name: 'Alkemia', slug: 'alkemia', racketBrand: true, aliases: ['alkemia padel', 'alkemia'] },
  { name: 'Hummel', slug: 'hummel', racketBrand: true, aliases: ['hummel padel', 'hummel'] },
  { name: 'Diadora', slug: 'diadora', racketBrand: false, shoeOnly: true, aliases: ['diadora'] },
  { name: 'Lacoste', slug: 'lacoste', racketBrand: false, shoeOnly: true, aliases: ['lacoste'] },
  { name: 'Yonex', slug: 'yonex', racketBrand: false, shoeOnly: true, aliases: ['yonex'] },
  { name: 'Zerv', slug: 'zerv', racketBrand: true, aliases: ['zerv padel', 'zerv'] },
  // Ambiguous single-word padel racket brands (in titles, single-word alias matches ONLY at start of model title so "Bullpadel Flow Legend" or "Joma Set" never mis-detect!)
  { name: 'SET', slug: 'set', racketBrand: true, ambiguousWord: true, aliases: ['set padel', 'set sport', 'set'] },
  { name: 'Volt', slug: 'volt', racketBrand: true, ambiguousWord: true, aliases: ['volt padel', 'volt'] },
  { name: 'Hook', slug: 'hook', racketBrand: true, ambiguousWord: true, aliases: ['hook padel', 'hook'] },
  { name: 'Legend', slug: 'legend', racketBrand: true, ambiguousWord: true, aliases: ['legend padel', 'legend'] },
  { name: 'Ares', slug: 'ares', racketBrand: true, ambiguousWord: true, aliases: ['ares padel', 'ares'] },
  { name: 'Quad', slug: 'quad', racketBrand: true, ambiguousWord: true, aliases: ['quad padel', 'quad'] },
  // Explicitly recognized non-padel / apparel-only brands so they get cleanly blocked
  { name: 'Quiet Please', slug: 'quiet-please', racketBrand: false, aliases: ['quiet please'] },
  { name: 'Crocs', slug: 'crocs', racketBrand: false, aliases: ['crocs europe', 'crocs'] },
  { name: 'Birkenstock', slug: 'birkenstock', racketBrand: false, aliases: ['birkenstock europe', 'birkenstock'] },
  { name: 'Nike', slug: 'nike', racketBrand: false, aliases: ['nike'] },
  { name: 'Floky', slug: 'floky', racketBrand: false, aliases: ['floky'] },
  { name: 'Endless', slug: 'endless', racketBrand: false, aliases: ['endless'] }
];

const BRAND_BY_NAME = new Map(BRAND_DEFINITIONS.map((b) => [b.name.toLowerCase(), b]));
const VALID_PADEL_RACKET_BRAND_SLUGS = new Set(
  BRAND_DEFINITIONS.filter((b) => b.racketBrand && !b.shoeOnly).map((b) => b.slug)
);

// Pro player signatures stripped from mergeKey so multilingual listings merge cleanly, stored in `proPlayer`
const PRO_PLAYER_SIGNATURES = [
  { canonical: 'Agustin Tapia', patterns: ['agustin tapia', 'a\\. tapia'] },
  { canonical: 'Ale Galan', patterns: ['alejandro galan', 'ale galan', 'a\\. galan'] },
  { canonical: 'Juan Lebron', patterns: ['juan lebron', 'j\\. lebron'] },
  { canonical: 'Arturo Coello', patterns: ['arturo coello', 'a\\. coello'] },
  { canonical: 'Paquito Navarro', patterns: ['paquito navarro', 'paco navarro'] },
  { canonical: 'Martin Di Nenno', patterns: ['martin di nenno', 'di nenno'] },
  { canonical: 'Franco Stupaczuk', patterns: ['franco stupaczuk', 'stupaczuk', 'stupa'] },
  { canonical: 'Fede Chingotto', patterns: ['federico chingotto', 'fede chingotto'] },
  { canonical: 'Juan Tello', patterns: ['juan tello', 'j\\. tello'] },
  { canonical: 'Bea Gonzalez', patterns: ['beatriz gonzalez', 'bea gonzalez'] },
  { canonical: 'Ari Sanchez', patterns: ['ariana sanchez', 'ari sanchez'] },
  { canonical: 'Marta Ortega', patterns: ['martita ortega', 'marta ortega'] },
  { canonical: 'Delfi Brea', patterns: ['delfina brea', 'delfi brea'] },
  { canonical: 'Claudia Fernandez', patterns: ['claudia fernandez'] },
  { canonical: 'Miguel Lamperti', patterns: ['miguel lamperti'] },
  { canonical: 'Leo Augsburger', patterns: ['leo augsburger', 'leandro augsburger'] },
  { canonical: 'Maxi Arce', patterns: ['maxi arce', 'maximiliano arce'] },
  { canonical: 'Mike Yanguas', patterns: ['mike yanguas', 'miguel yanguas'] },
  { canonical: 'Momo Gonzalez', patterns: ['momo gonzalez', 'jeronimo gonzalez'] },
  { canonical: 'Alex Ruiz', patterns: ['alex ruiz', 'alejandro ruiz'] },
  { canonical: 'Fernando Belasteguin', patterns: ['fernando belasteguin', 'belasteguin'] },
  { canonical: 'Sanyo Gutierrez', patterns: ['sanyo gutierrez', 'carlos daniel gutierrez'] },
  { canonical: 'Gemma Triay', patterns: ['gemma triay'] },
  { canonical: 'Paula Josemaria', patterns: ['paula josemaria'] },
  { canonical: 'Pablo Lima', patterns: ['pablo lima'] },
  { canonical: 'Juan Martin Diaz', patterns: ['juan martin diaz', 'juan m\\.? diaz', 'j\\.?\\s*m\\.? diaz', 'juan diaz'] },
  { canonical: 'Alejandra Salazar', patterns: ['alejandra salazar', 'ale salazar'] },
  { canonical: 'Sofia Araujo', patterns: ['sofia araujo'] },
  { canonical: 'Patty Llaguno', patterns: ['patty llaguno', 'patricia llaguno'] },
  { canonical: 'Tino Libaak', patterns: ['tino libaak', 'valentino libaak'] },
  { canonical: 'Alex Chozas', patterns: ['alex chozas'] },
  { canonical: 'Franco Dal Bianco', patterns: ['franco dal bianco', 'dal bianco'] },
  { canonical: 'Mafalda Fernandes', patterns: ['mafalda fernandes'] },
  { canonical: 'Tamara Icardo', patterns: ['tamara icardo'] },
  { canonical: 'Virginia Riera', patterns: ['virginia riera'] },
  { canonical: 'Javi Leal', patterns: ['javi leal'] },
  { canonical: 'Pablo Cardona', patterns: ['pablo cardona'] },
  { canonical: 'Lucas Bergamini', patterns: ['lucas bergamini'] },
  { canonical: 'Lorena Rufo', patterns: ['lorena rufo'] },
  { canonical: 'Aranzazu Osoro', patterns: ['aranzazu osoro', 'zazu osoro'] },
  { canonical: 'Bea Caldera', patterns: ['bea caldera', 'beatriz caldera'] },
  { canonical: 'Carmen Goenaga', patterns: ['carmen goenaga', 'goenaga'] },
  { canonical: 'Fran Guerrero', patterns: ['fran guerrero'] },
  { canonical: 'Manu Martin', patterns: ['manu martin'] },
  { canonical: 'Tolito Aguirre', patterns: ['tolito aguirre'] },
  { canonical: 'Javi Ruiz', patterns: ['javi ruiz'] },
  { canonical: 'Coki Nieto', patterns: ['coki nieto'] },
  { canonical: 'Jon Sanz', patterns: ['jon sanz'] },
  { canonical: 'Javi Garrido', patterns: ['javi garrido'] },
  { canonical: 'Edu Alonso', patterns: ['edu alonso'] },
  { canonical: 'Lucas Campagnolo', patterns: ['lucas campagnolo'] }
];

// Signature 100% Padel Shoe models (accepted even on multi-sport stores when "padel" is omitted from title)
const SIGNATURE_PADEL_SHOE_RE = /\b(jet\s+premura|premura\s*[23]|jet\s+ritma|jet\s+viva|movea|sensations|\bsensa\b|hurakn|hack\s+vibram|vertex\s+vibram|vertex\s+hybrid\s+fly|hack\s+hybrid\s+fly|vertex\s+grip|next\s+pro|at10\s+lux|ml10\s+hexa|nerbo\s+shoe|at10\s+pro\s+shoe|t[.\s-]slam|slam\s+padel|open\s+padel|spin\s+padel|motion\s+pro\s+padel|motion\s+pro\s+boa|bela\s+tour|bela\s+pro\s+shoe|crazyquick(?:\s+boost|\s+ls)?\s+padel|courtquick(?:\s+padel)?|sonicsmash|munich\s+padx|\bpadx\b|kuikma\s+ps)\b/;

// Signature 100% Padel Racket model families
const SIGNATURE_PADEL_RACKET_RE = /\b(at10|ml10|tl10|vk10|la10|ea10|vertex\s*0?[2345]|hack\s*0?[2345]|neuron\s*0?[23]?|xplo|x-plo|indiga|ionic\s+(?:power|ctrl|control|light)|metalbone|adipower|cross\s+it|arrow\s+hit|technical\s+viper|air\s+viper|counter\s+viper|technical\s+veron|air\s+veron|counter\s+veron|technical\s+vertuo|air\s+vertuo|counter\s+vertuo|viper\s+juan\s+lebron|veron\s+juan\s+lebron|electra\s+st[2345]|fenix\s+(?:pro|elite|4|ii|iii|iv)|diablo\s+revolution|trilogy|metheora|triton|kenta|basalto|aquila|titania|bela\s+(?:pro|elite|lt|team)\s*v[23]|coello\s+(?:pro|motion|team|vibe|jr|junior)|cork\s+(?:supreme|premium)|oxdog\s+(?:ultimate|hyper|sense)|evoforce|velocity\s+(?:pro|elite|star))\b/;

// Foreign color words normalized to English on rackets so "BL002 Jaune" === "BL002 Yellow" and "BL003 Bleu" === "BL003 Blue"
const RACKET_FOREIGN_COLOR_MAP = [
  [/\b(noir|noire|negro|negra|negras|negros|zwart|schwarz)\b/g, 'black'],
  [/\b(blanc|blanche|blanches|blanco|blanca|blancas|blancos|wit|weiss)\b/g, 'white'],
  [/\b(jaune|jaunes|amarillo|amarilla|amarillas|amarilo|geel|gelb)\b/g, 'yellow'],
  [/\b(bleu|bleue|bleues|azul|azules|blauw|blau)\b/g, 'blue'],
  [/\b(vert|verte|vertes|verde|verdes|groen|grun)\b/g, 'green'],
  [/\b(rouge|rouges|rojo|roja|rojas|rood|rot)\b/g, 'red'],
  [/\b(naranja|naranjas|oranje)\b/g, 'orange'],
  [/\b(bronce)\b/g, 'bronze'],
  [/\b(fucsia|fucsias|fuchsia)\b/g, 'pink'],
  [/\b(morado|morada|moradas)\b/g, 'purple'],
  [/\b(turquesa)\b/g, 'turquoise'],
  [/\b(gris|grise|grises|grijs|grau)\b/g, 'grey'],
  [/\b(corail)\b/g, 'coral']
];

// Multi-word shoe color phrases stripped before single-word shoe colors (protects model names like "Salming Fusion" or "K-Swiss Express Light")
const SHOE_COLOR_PHRASES = [
  'navy blazer', 'arctic fusion', 'core black', 'core white', 'ftwr white', 'ftwr blanco', 'ftwr negro',
  'cloud white', 'crystal white', 'chalk white', 'off white', 'warm white', 'bright white',
  'classic navy', 'dark blue', 'light blue', 'sky blue', 'cyan blue', 'royal blue', 'cobalt blue', 'pulse blue', 'pulse azul',
  'dark green', 'light green', 'dark grey', 'light grey', 'light pink', 'luci pink', 'lucid pink', 'lucid lemon', 'lucid red', 'lucid blue',
  'beam orange', 'beam naranja', 'solar red', 'solar orange', 'solar yellow', 'zero met', 'zero metallic', 'wine red'
];

const SHOE_COLOR_WORDS = [
  // Standard English + residual colorway words (kept in offer color label via parseShoeColor, stripped from shoe model key!)
  'white', 'black', 'navy', 'blue', 'red', 'orange', 'green', 'yellow', 'lime', 'neon', 'coral', 'pink',
  'purple', 'violet', 'grey', 'gray', 'silver', 'gold', 'beige', 'cream', 'sand', 'mint', 'teal', 'cyan',
  'turquoise', 'burgundy', 'maroon', 'olive', 'khaki', 'brown', 'copper', 'bronze', 'anthracite', 'charcoal',
  'gardenia', 'titan', 'roseberry', 'quarry', 'airy', 'blazer', 'petrol', 'ice', 'gum', 'lilac', 'lila',
  'berry', 'sage', 'sky', 'tigerlily', 'peony', 'apricot', 'peach', 'lavender', 'plum', 'magenta', 'ochre',
  'amber', 'rust', 'camel', 'taupe', 'stone', 'ash', 'smoke', 'steel', 'metallic', 'ftwr', 'lucid', 'luci',
  'lemon', 'beam', 'chalk', 'putty', 'halo', 'aurora', 'cobalt', 'crimson', 'scarlet', 'obsidian', 'slate',
  'midnight', 'graphite', 'aqua', 'ocean', 'marine', 'champagne', 'candy', 'rubi', 'ruby', 'wine', 'bordeaux',
  'thyme', 'espresso',
  // Spanish singular & plural/feminine
  'blanco', 'blanca', 'blancas', 'blancos', 'negro', 'negra', 'negras', 'negros',
  'azul', 'azules', 'rojo', 'roja', 'rojas', 'rojos', 'naranja', 'naranjas',
  'verde', 'verdes', 'amarillo', 'amarilla', 'amarillas', 'amarillos', 'amarilo',
  'rosa', 'rosas', 'gris', 'grises', 'plata', 'oro', 'marino', 'fluor',
  'fucsia', 'fucsias', 'fuchsia', 'morado', 'morada', 'moradas', 'turquesa', 'bronce',
  // French singular & plural/feminine
  'blanc', 'blanche', 'blanches', 'noir', 'noire', 'noires', 'bleu', 'bleue', 'bleues',
  'rouge', 'rouges', 'vert', 'verte', 'vertes', 'jaune', 'jaunes', 'rose', 'argente', 'dore', 'corail', 'creme',
  // Dutch & German
  'wit', 'zwart', 'blauw', 'rood', 'groen', 'geel', 'grijs', 'oranje',
  'weiss', 'schwarz', 'blau', 'rot', 'grun', 'gelb', 'grau', 'silber'
];

// Multilingual generic stopwords stripped from model keys (NEVER contains carbon grades, hardness, attack/ctrl/light/woman/jr, tiers, or years!)
const PADEL_GENERIC_STOPWORDS = new Set([
  // Racket & Shoe generic nouns across EN, ES, FR, NL, DE, SE, IT, PT
  'padel', 'pala', 'palas', 'racket', 'rackets', 'racquet', 'racquets',
  'raquette', 'raquettes', 'raqueta', 'raquetas', 'racchetta', 'racchette', 'raquete', 'raquetes',
  'padelracket', 'padelrackets', 'padelschlager', 'schlager', 'padelrack', 'spade', 'paddle', 'paddles',
  'shoe', 'shoes', 'footwear', 'sneaker', 'sneakers', 'trainer', 'trainers',
  'zapatilla', 'zapatillas', 'calzado', 'chaussure', 'chaussures',
  'schoen', 'schoenen', 'padelschoen', 'padelschoenen',
  'schuh', 'schuhe', 'padelschuhe', 'padelschuh',
  'skor', 'padelskor', 'scarpe', 'scarpa', 'tenis',
  // Generic descriptors & prepositions (note: never 'x', 's', 'v', 'w', 'pro', 'team', 'vibe', 'motion', 'elite', 'one', 'evo', 'ls', 'lt', 'tour'!)
  'by', 'the', 'and', 'for', 'with', 'in', 'of', 'to', 'on', 'at', 'from',
  'de', 'del', 'la', 'el', 'los', 'las', 'para', 'con', 'por', 'y', 'en',
  'le', 'les', 'du', 'des', 'un', 'une', 'pour', 'avec', 'par', 'et', 'sur',
  'van', 'voor', 'met', 'het', 'een',
  'der', 'die', 'das', 'und', 'fur', 'mit', 'von',
  'och', 'med', 'per', 'di', 'da',
  'adult', 'adults', 'adulto', 'adultos', 'adulte', 'adultes', 'senior', 'unisex', 'uniseks',
  'new', 'nuevo', 'nueva', 'nouveau', 'nouvelle', 'nieuw', 'neu', 'brand',
  'official', 'oficial', 'officiel', 'collection', 'coleccion', 'season', 'temporada', 'saison', 'model', 'modelo', 'modele', 'series', 'serie'
]);

const UPPERCASE_ACRONYMS = new Set([
  'NOX', 'HEAD', 'ASICS', 'STIGA', 'RS', 'FZ', 'SET', 'Y1',
  'AT10', 'ML10', 'TL10', 'VK10', 'LA10', 'EA10', 'MM2', 'MP10', 'MJ10',
  'BL001', 'BL002', 'BL003', 'M27', 'R30', 'EQ', 'SC', 'CC', 'CS', 'FF', 'APT',
  'HRD', 'HRD+', 'CMF', 'CTRL', 'ATK', 'PWR', 'EVA', 'HR3', 'HES', 'BOA',
  'ST2', 'ST3', 'ST4', 'RX', 'LT', 'LS', 'UL', 'JR', 'II', 'III', 'IV', 'V2', 'V3', 'V5',
  '1K', '2K', '3K', '6K', '12K', '15K', '16K', '18K', '21K', '24K', '30K', 'X3', 'PS'
]);

const LOWERCASE_CONNECTORS = new Set(['and', 'or', 'for', 'with', 'of', 'in', 'on', 'to', 'by']);

export function foldAccents(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/ł/gi, 'l')
    .replace(/ß/g, 'ss')
    .replace(/æ/gi, 'ae')
    .replace(/œ/gi, 'oe')
    .replace(/ø/gi, 'o');
}

export function slugify(str) {
  return foldAccents(str)
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, '-')
    .replace(/\.+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-+/g, '-');
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Strips retailer SKU tails and numeric ID prefixes from a raw handle for clean year/tier inspection.
 */
function cleanRetailerHandle(rawHandle) {
  return foldAccents(String(rawHandle || '').trim())
    .toLowerCase()
    .replace(/^\d{3,5}-/, '')
    .replace(/-pn-\d+$/, '')
    .replace(/-[pa]0000\d+(?:-[a-z]{2})?$/, '')
    .replace(/-0\d{11,14}(?:-[a-z]{2})?$/, '');
}

/**
 * Reconciles explicit handle vs title sub-tier typos (e.g. padelgear-ch `head-coello-vibe-2025` mis-titled `"Head Coello Motion 2025"`).
 */
export function reconcileHandleAndTitle(rawTitle, rawHandle) {
  let title = cleanInlineTitle(rawTitle);
  const cleanH = cleanRetailerHandle(rawHandle);
  const hTokens = new Set(cleanH.split('-').filter(Boolean));
  const tLower = foldAccents(title).toLowerCase();

  const tierFixes = [
    ['vibe', /\bmotion\b/i, 'Vibe'],
    ['vibe', /\bpro\b/i, 'Vibe'],
    ['evo', /\bpro\b/i, 'Evo'],
    ['junior', /\bpro\b/i, 'Junior']
  ];

  for (const [handleTier, wrongTitleRe, replacementLabel] of tierFixes) {
    if (hTokens.has(handleTier) && !new RegExp(`\\b${handleTier}\\b`, 'i').test(tLower) && wrongTitleRe.test(tLower)) {
      title = title.replace(wrongTitleRe, replacementLabel);
    }
  }

  // Handle vs Title Year Conflict (`2023`..`2027`): if handle explicitly specifies a different `202[3-7]` year than title
  // (e.g. padelpar4 handle ending in `-2027` while title still said `2026`), prefer the newer `202[3-7]` year so `-2027` never mixes into `2026`.
  const hYearMatch = cleanH.match(/(?:^|-)(202[3-7])(?=-|$)/);
  const tYearMatch = title.match(/\b(202[1-7])\b/);
  if (hYearMatch && tYearMatch && hYearMatch[1] !== tYearMatch[1]) {
    const resolvedYear = String(Math.max(Number(hYearMatch[1]), Number(tYearMatch[1])));
    if (resolvedYear !== tYearMatch[1]) {
      title = title.replace(new RegExp(`\\b${tYearMatch[1]}\\b`, 'g'), resolvedYear);
    }
  }

  return title;
}

/**
 * Strips promotional free-gift suffixes ("+ FREE Backpack", "+ Free Thermobag", "+ 3 Free Overgrips",
 * "| Pre-Sale - Fulfilment from...") so standard rackets with a free bonus merge cleanly with standard listings,
 * while paid multi-item bundles ("Pack Racket + Paletero" without "free") remain untouched and get excluded.
 */
export function stripPromoGiftSuffix(rawTitle) {
  let t = cleanInlineTitle(rawTitle);
  if (!t) return '';

  t = t
    .replace(/\s*\|\s*(?:pre[\s-]*sale|pre[\s-]*order|preventa|precommande|ships?\s+from|fulfil+ment|envio|livraison).*$/i, '')
    .replace(/\s*[\[(]\s*(?:pre[\s-]*sale|pre[\s-]*order|preventa|precommande|(?:with\s+|incl\.?\s*)?(?:\d+\s*)?(?:free|gratis|regalo|offert)\b[^)\]]*)[)\]]/gi, '')
    .replace(/\s*(?:\+|&|\bwith\b|\bw\/|\bincl\.?|\bincluding\b|\bcon\b|\bavec\b)\s*(?:\d+\s*x?\s*)?(?:free|gratis|de\s+regalo|regalo|cadeau)\s+.*$/i, '')
    .replace(/\s*(?:\+|\bavec\b)\s*(?:\d+\s*x?\s*)?(?:housse|sac|surgrips?|overgrips?|tube|boite|prot[eé]ge[\s-]*cadre|dragonne)[^+]*?\boffert(?:e|s|es)?\b.*$/i, '')
    .replace(/\s+-\s+(?:pre[\s-]*order|pre[\s-]*sale|free\s+shipping|outlet\s+final\s+sale)\b.*$/i, '')
    .replace(/\boutlet\s+final\s+sale(?:\s+brand\s+new)?\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return t;
}

function stripFreeGiftFromHandle(handleNorm) {
  return handleNorm
    .replace(/\b(?:plus\s+|with\s+|con\s+|avec\s+)?(?:free|gratis|regalo|offert)\s+(?:back\s*pack|thermobag|racket\s*bag|padel\s*bag|bag|cover|case|funda|housse|overgrips?|surgrips?|grips?|protectors?|balls?|gift|pack)\b.*$/i, '')
    .replace(/\b(?:pre\s*sale|pre\s*order|outlet\s+final\s+sale)\b.*$/i, '')
    .trim();
}

/**
 * Strict Surgical Exclusion Check across EN, ES, FR, NL, DE, SE, IT, PT.
 * Folds ALL accents first (`Débardeur` -> `debardeur`, `Brassière` -> `brassiere`, `Énergétique` -> `energetique`, `à capuche` -> `a capuche`)
 * on `title + handle + product_type + tags` before evaluating any exclusion rule.
 */
export function checkPadelExclusion(raw) {
  const rawTitle = cleanInlineTitle(raw.title);
  const promoCleanTitle = stripPromoGiftSuffix(rawTitle);

  // Strictly fold accents FIRST on every field
  const titleNorm = foldAccents(promoCleanTitle).toLowerCase();
  const rawTitleNorm = foldAccents(rawTitle).toLowerCase();
  const rawHandleLower = String(raw.handle || '').trim().toLowerCase();
  const rawHandleNorm = foldAccents(rawHandleLower).replace(/-/g, ' ');
  const hadFreeBonusInTitle = promoCleanTitle.length < rawTitle.length;
  const handleNorm = hadFreeBonusInTitle ? stripFreeGiftFromHandle(rawHandleNorm) : rawHandleNorm;
  const typeNorm = foldAccents(raw.product_type || '').toLowerCase().trim();
  const rawTagsNorm = foldAccents((raw.tags || []).join(' | ')).toLowerCase();
  const tagsNorm = hadFreeBonusInTitle
    ? rawTagsNorm.replace(/\b(bundles?|free\s+gifts?|back\s*packs?|thermobags?|overgrips?)\b/g, ' ')
    : rawTagsNorm;
  const vendorNorm = foldAccents(raw.vendor || '').toLowerCase().replace(/^brand_/, '').trim();

  // 0. Draft / Test / Copy handles & blocked non-padel brands (Nike, ON, Crocs, Birkenstock, Quiet Please, Eyewear, Nutrition, Nets, Braces)
  if (/(?:^|-)copy(?:-of-|-|$)|(?:^|-)draft(?:-|$)|(?:^|-)test(?:-product|-|$)/i.test(rawHandleLower)) {
    return { excluded: true, reason: 'draft_test_or_copy_handle' };
  }
  if (
    vendorNorm === 'on' ||
    vendorNorm === 'on running' ||
    BLOCKED_NON_PADEL_BRANDS.has(slugify(vendorNorm))
  ) {
    return { excluded: true, reason: 'blocked_non_padel_brand' };
  }

  const combined = `${titleNorm} | ${handleNorm} | ${typeNorm}`;
  const fullContext = `${titleNorm} | ${handleNorm} | ${typeNorm} | ${tagsNorm}`;
  const rawFullContext = `${rawTitleNorm} | ${rawHandleNorm} | ${typeNorm} | ${tagsNorm}`;

  // 1. Used, Second-Hand, Demo, Test, Tester, Refurbished, B-Stock, Aesthetic Defect (EN/ES/FR/NL/DE/SE)
  if (
    /\b(like\s+new|used|second[\s-]*hand|2nd[\s-]*hand|segunda\s+mano|occasion|d'occasion|tweedehands|gebruikt|beschadigd|gebraucht|b[\s-]*ware|begagnad|begagnat|reconditionn\w*|refurbished|b[\s-]*stock|grade\s*[abc]|demo|demorack\w*|testers?|test\s+rackets?|racket\s+test|testrackets?|testrack\w*|testschlager|testhyra|palas?\s+(?:de\s+)?test|raquettes?\s+(?:de\s+)?test|pre[\s-]*owned|ex[\s-]*display|ex[\s-]*demo|as[\s-]*is|outlet\s+defect\w*|tara\s+estetica|tarad[ao]s?|estetic[ao]|defectuos[ao]|blemish(?:ed)?|repaired|cracked|rental|alquiler)\b/.test(rawFullContext)
  ) {
    return { excluded: true, reason: 'used_demo_or_bstock' };
  }

  // 2. Other Sports & Non-Padel Footwear (Running, Lifestyle, Clogs, Slippers, Crocs, Birkenstock, ON Cloud, Pickleball, Beach Tennis, Squash, Tennis)
  if (
    /\b(pickleball\w*|pickelball|beach\s*tennis|beachtennis|tenis\s+de\s+playa|racquet\s+beach|squash\w*|racquetball|racketball|badminton\w*|shuttlecocks?|table\s*tennis|ping[\s-]*pong|pingis\w*|bordtennis\w*|tafeltennis|tischtennis|field\s*hockey|indoor\s*hockey|ice\s*hockey|hockey\s*sticks?|veldhockey|feldhockey|low\s+bow|mid\s+bow|pro\s+bow|late\s+bow|floorball|innebandy\w*|unihockey|salibandy|lacrosse|platform\s*tennis|pop\s*tennis|frontenis|golf|futsal|football\s+boots?|handboll\w*)\b/.test(rawFullContext) ||
    /\b(slippers?|clogs?|crocs|birkenstock|sandals?|slides?|chanclas?|claquettes?|flip[\s-]*flops?|chaussures?[\s-]+de[\s-]+running|running|loparskor|trail\s+running|lifestyle|on\s+cloud)\b/.test(fullContext) ||
    /\b(stringing|strung|unstrung|tennis\s+rackets?|tennis\s+racquets?|raquettes?\s+de\s+tennis|raquetas?\s+de\s+tenis|tennisschlager|tennisrackets?|16\s*x\s*19|18\s*x\s*20|16\s*x\s*18)\b/.test(rawFullContext) ||
    (!/\b(padel|pala|palas)\b/.test(rawFullContext) && /\b(pure\s+aero|pure\s+drive|pure\s+strike|pro\s+staff|clash\s+100|ultra\s+100|blade\s+98|ezone|vcore|percept|t[\s-]*fight|astrox|nanoflare|tennisskor|tennisschoenen|tennisschuhe|indoor\s+court\s+shoes?)\b/.test(combined))
  ) {
    return { excluded: true, reason: 'other_sport_or_non_padel_footwear' };
  }

  // 3. Balls, Tubes, Cases of 24x3 Cans & Ball Pressurizers
  if (
    /\b(balls?|padelballen|ballen|padelbollar|bollar|bollror|padelballe|balldose|pelotas?|balles?|bolas?|palline|24\s*x\s*3|12\s*x\s*3|3\s*x\s*3|box\s+of\s+\d+|doos\s+ballen|cajon(?:\s+de)?|botes?\s+de|tubes?\s+(?:of|de)|cans?\s+of|pressuriz\w*|presuriz\w*|pascal\s*box|tuboplus|ball\s*rescu\w*|bounce\s+tube)\b/.test(combined) ||
    /^(?:balls?|pelotas?|balles?|padel\s+balls?|padelballen|padelbollar|pressurizers?)$/.test(typeNorm)
  ) {
    return { excluded: true, reason: 'balls_or_pressurizer' };
  }

  // 4. Multi-Item Packs, Starter Kits, Grip Multi-Packs & Paid Bundles (preserves Spanish brand `SET` and shoe `Joma Set`!)
  if (
    /\b(packs?|starter\s+kits?|starter\s+sets?|combo\s+sets?|gift\s+sets?|padel\s+sets?|padel\s+kits?|padma\s+sets?|komplettsets?|bundle\s+with|bundles?|polybags?|\d+\s*-\s*p\b|\d+\s*-?\s*(?:packs?|pieces?|pcs|unidades|units?)|lot\s+de\s+\d+|[2-9]\s+palas|[2-9]\s+rackets|[2-9]\s+raquettes)\b/.test(fullContext) ||
    /\bkariba\s*(?:&|and)?\s*orinoco\b/.test(combined) ||
    /(?:\+|\bwith\b|\bcon\b|\bavec\b)\s*(?:paletero|paletro|mochila|back\s*pack|racket\s*bag|padel\s*bag|thermobag|bolsa|bolso|padeltas|padelvaska|zapatillas)\b/.test(titleNorm)
  ) {
    return { excluded: true, reason: 'multi_item_pack_or_bundle' };
  }

  // 5. Bags, Paleteros, Bolsas, Trolleys, Backpacks (with or without space), Covers & Toiletry Bags
  if (
    /\b(bags?|paleteros?|paletros?|mochilas?|bolsas?|bolsos?|bandoleras?|rinoneras?|trolleys?|maletas?|valises?|back\s*packs?|sacs?|sac\s+a\s+dos|racket\s*bags?|padel\s*bags?|thermobags?|duffels?|duffles?|totes?|trousses?|toiletry|necessaire|neceser|necessar|fundas?|covers?|housses?|cases?|padeltas(?:sen)?|rackettas(?:sen)?|sporttas(?:sen)?|\btas(?:sen)?\b|rugzak(?:ken)?|hoes|padeltaschen?|schlagertaschen?|sporttaschen?|taschen?|rucksacks?|kulturbeutel|schuhbeutel|schlagerhullen?|hullen?|padelvask\w*|vaskor|vaska|ryggsack\w*|fodral|skovask\w*|gymsacks?|shoe\s*bags?)\b/.test(fullContext)
  ) {
    return { excluded: true, reason: 'bag_paletero_or_cover' };
  }

  // 6. Grips, Grap, Truetac, Overgrips, Hesacore, Frame Protectors, Protection Tape, ProtecPro, Straps, Dampeners & Sprays
  if (
    /\b(overgrips?|surgrips?|hesacore|undergrips?|basisgrips?|griffband\w*|basisgriff\w*|grepplind\w*|overlind\w*|grips?|\bgrap\b|truetac|znake|x[\s-]*grip|noene|total\s*grip|totalgrip|total\s*spin|totalspin|total\s*dry|totaldry|spin\s*max|spinmax|sablage|spin\s+enhancement|sprays?|towel\s+grip|drum\s+of|jar\s+of|bucket\s+of|protectors?|protecteurs?|protecpro|protection\s+tapes?|frame\s+protections?|framebeschermers?|beschermers?|rahmenschutz|ramskydd|bumpers?|frame\s*guards?|protector\s+de\s+marco|marcos?\s+protector|straps?|cordons?|dragonnes?|smartstraps?|handledsband|handgelenkband|shock\s*out|shockout|dampeners?|antivibrad\w*|anti[\s-]*vibrat\w*|vibra\s*stop|spin\s*strips?|weight\s*strips?|custom\s*weight|lead\s+tape)\b/.test(fullContext)
  ) {
    return { excluded: true, reason: 'grip_protector_or_spray' };
  }

  // 7. Eyewear, Court Nets, Rebounders, Sensors, Sweet-Spot Trainers, Braces/Sleeves, Nutrition, Sunscreen & Jewelry
  if (
    /\b(lunettes?|sunglasses|eyewear|gafas|red\s+bull\s+spect|\bbolle\b|filets?|maison\s+du\s+filet|\bnetz\b|netzpfosten|net\s+holders?|red\s+de\s+padel|red\s+de\s+head|cubreredes|padel\s+nets?|postes|court\s+lines?|court\s+edges?|court\s+tiles?|turbo[\s-]*besen|brooms?|zastor|tegra|reboteador\w*|rebounders?|\bvoon\b|balance\s+boards?|toolz|schlingen\w*|sling\s+training|padelplay|sensors?|entrainement\s+sweet\s+spot|raquette\s+d'?entrainement|sweet\s+spot\s+trainer|ball\s+machines?|lanzapelotas|energetiques?|overstim\w*|\bemoi\b|em\s+oi|barres?\s+fruitees?|gommes?|energy\s+gels?|cremes?\s+solaires?|sun\s+mist|sunscreen|floky|no\s+strain|knee\s+supports?|knee\s+braces?|elbow\s+supports?|elbow\s+braces?|ankle\s+supports?|ankle\s+braces?|compression\s+supports?|compression\s+sleeves?|active\s+recovery|soporte\s+(?:magnetico\s+)?movil|gimadd|support\s+de\s+smartphone|acepad|colgantes?|joyas?|keychains?|key\s*rings?|porte[\s-]*cles?|llaveros?|mini\s+palas?|mini\s+rackets?|mini\s+raquettes?|souvenirs?|mugs?|umbrellas?)\b/.test(fullContext)
  ) {
    return { excluded: true, reason: 'eyewear_net_training_nutrition_or_brace' };
  }

  // 8. Apparel, Textile, Headwear, Socks, Towels, Insoles, Gift Cards & Services
  // Note: NEVER exclude standalone `blazer` because "Navy Blazer" is a shoe colorway on Wilson Rush Pro / Courtglide Padel!
  if (
    /\b(t[\s-]*shirts?|tees?|camisetas?|polos?|shirts?|langarm\w*|kurzarm\w*|longsleeves?|long\s*sleeves?|short\s*sleeves?|sleeveless|debardeurs?|brassieres?|brami|sujetador\w*|sport[\s-]*bh|sports?\s+bras?|singlets?|baselayers?|muscle\s+tanks?|perf\s+tanks?|tank\s*tops?|crop\s*tops?|\btanks?\b|jerseys?|replicas?|camisas?|shorts|shorty|sprinters?|pantalon\w*|pants?|trousers?|joggers?|jogging\w*|sweatpants?|broek(?:je)?|hosen?|byxor|faldas?|skirts?|skorts?|jupes?|rokje|kjol|sportjurk\w*|kledij|kleedje|dress(?:es)?|robes?|vestidos?|jurk|kleid|klanning|leggings?|tights?|mallas?|hoodies?|hoody|capuche|\bsweat\b|crewnecks?|\bcrew\b|sudaderas?|sweatshirts?|sweaters?|pullovers?|fleece|kapuzenpullover|trui|troja|jackets?|jacke|jacken|chaquetas?|vestes?|vests?|gilets?|jacka|windbreakers?|anoraks?|anoracks?|abrigo|tracksuits?|chandals?|survetements?|trainingsanzug|socks?|calcetines?|chaussettes?|sokken|socken|strumpa|strumpor|caps?|casquettes?|visors?|gorras?|gorros?|viseras?|beanies?|hats?|mutze|kappe|keps|headbands?|bandeaux?|wristbands?|munequeras?|poignets?|sweatbands?|polsband\w*|zweetband\w*|schweissband\w*|svettband|towels?|toallas?|serviettes?|handdoek|handtuch|handduk|sleeves?|bracelets?|shoelaces?|lacets?|cordones|skosnoren|insoles?|plantillas?|semelles?|inlegzolen|einlegesohlen|innersul\w*|water\s*bottles?|bottles?|botellas?|gourdes?|shakers?|gift\s*cards?|e[\s-]*gifts?|tarjetas?\s+regalo|cartes?\s+cadeaux?|cadeaubon|gutscheine?|geschenkkarte|presentkort|gift\s*box(?:es)?|mystery|caja\s+misteriosa|vouchers?|services?|customily|shipping\s+protection|navidium|warranty|insurance)\b/.test(fullContext) ||
    (/\bshort\b/.test(fullContext) && !/\b(rackets?|palas?|raquettes?)\b/.test(fullContext)) ||
    /\b(apparel|clothes|clothing|outerwear|textile|ropa|vetements?|kleding|kledij|kleedje|joggingbroek|klader|bekleidung|abrigo|accessories|accesorios|accesories|accessoires|tillbehor|zubehor|court\s+equipment|materiel\s+club|merchandise|gifts?)\b/.test(typeNorm) ||
    (typeNorm === 'training' && !/\b(rackets?|racquets?|palas?|raquettes?|padelrackets?|shoes?|zapatillas?|chaussures?|schoenen)\b/.test(`${titleNorm} | ${handleNorm}`))
  ) {
    return { excluded: true, reason: 'apparel_or_giftcard' };
  }

  return { excluded: false, reason: null };
}

/**
 * Detects canonical brand from raw Shopify listing + store metadata.
 * - Unifies PALLAP Padel -> Pallap, Harlem Padel -> Harlem, Kanso Sports NA -> Kanso, Set/SET -> SET, Heroe's Brand Sport -> Heroe's, Ocean Air Performance -> Ocean Air, Tactical -> Tactical Padel.
 * - Guards ambiguous single-word brand names (`SET`, `Legend`, `Volt`, `Hook`, `Ares`, `Quad`) so they match in titles ONLY at the beginning of the model title and never hijack `"Bullpadel Flow Legend"` or `"Joma Set"`.
 */
export function detectBrand(raw, store) {
  const titleNorm = foldAccents(stripPromoGiftSuffix(raw.title || '')).toLowerCase();
  const leadStrippedTitle = titleNorm
    .replace(/^(?:palas?\s+de\s+padel|palas?|raquettes?\s+de\s+padel|raquettes?|padel\s+rackets?|rackets?|zapatillas?\s+de\s+padel|zapatillas?|chaussures?\s+de\s+padel|chaussures?|padelschoenen|padelschuhe)\s+(?:(?:homme|femme|hombre|mujer|dames|heren)\s+)?/i, '')
    .trim();

  const vendorNorm = foldAccents(raw.vendor || '').toLowerCase().replace(/^brand_/, '').trim();
  const vendorIsRetailer = !vendorNorm || RETAILER_VENDORS.has(vendorNorm);

  const matchInVendor = (vText) => {
    if (!vText) return null;
    for (const b of BRAND_DEFINITIONS) {
      for (const alias of b.aliases) {
        const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(alias)}(?=[^a-z0-9]|$)`, 'i');
        if (re.test(vText)) return b;
      }
    }
    return null;
  };

  const matchInTitle = (fullTitle, strippedTitle, { startOnly = false } = {}) => {
    if (!fullTitle) return null;
    for (const b of BRAND_DEFINITIONS) {
      for (const alias of b.aliases) {
        const isSingleWordAmbiguous = b.ambiguousWord && !alias.includes(' ');
        if (startOnly || isSingleWordAmbiguous) {
          const startRe = new RegExp(`^${escapeRegex(alias)}(?=[^a-z0-9]|$)`, 'i');
          if (startRe.test(strippedTitle) || startRe.test(fullTitle)) return b;
        } else {
          const anyRe = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(alias)}(?=[^a-z0-9]|$)`, 'i');
          if (anyRe.test(fullTitle)) return b;
        }
      }
    }
    return null;
  };

  const vendorBrand = !vendorIsRetailer ? matchInVendor(vendorNorm) : null;
  const titleStartBrand = matchInTitle(titleNorm, leadStrippedTitle, { startOnly: true });
  const titleAnyBrand = titleStartBrand || matchInTitle(titleNorm, leadStrippedTitle, { startOnly: false });

  // Official brand stores (`store.type === 'brand'`)
  const defaultStoreBrandName = store?.brand || (store?.id ? STORE_DEFAULT_BRAND[store.id] : null);
  if (store?.type === 'brand' && defaultStoreBrandName) {
    const storeBrandDef = BRAND_BY_NAME.get(defaultStoreBrandName.toLowerCase()) || {
      name: defaultStoreBrandName,
      slug: slugify(defaultStoreBrandName),
      racketBrand: true,
      aliases: [defaultStoreBrandName.toLowerCase()]
    };
    if (vendorBrand && vendorBrand.slug !== storeBrandDef.slug) return vendorBrand;
    if (titleStartBrand && titleStartBrand.slug !== storeBrandDef.slug) return titleStartBrand;
    return storeBrandDef;
  }

  // If vendor is a real canonical brand (e.g. "Bullpadel" on "Flow Legend", "Joma" on "Zapatillas Set"), trust vendor unless title literally starts with a different non-ambiguous brand
  if (vendorBrand) {
    if (titleStartBrand && !titleStartBrand.ambiguousWord && titleStartBrand.slug !== vendorBrand.slug) {
      return titleStartBrand;
    }
    return vendorBrand;
  }

  if (titleAnyBrand) return titleAnyBrand;

  if (vendorNorm && !vendorIsRetailer && vendorNorm.length >= 2 && vendorNorm.length <= 28) {
    const cleanName = String(raw.vendor).replace(/^brand_/i, '').trim();
    return { name: cleanName, slug: slugify(cleanName), racketBrand: false, aliases: [vendorNorm] };
  }

  return { name: 'Other', slug: 'other', racketBrand: false, aliases: [] };
}

/**
 * Detects whether a product is a Junior / Kids padel racket or shoe.
 */
export function detectIsJunior(titleNorm, handleNorm = '', typeNorm = '', tagsNorm = '') {
  const combined = `${titleNorm} | ${handleNorm} | ${typeNorm}`;
  if (/\b(junior|jr|jnr|kids?|children|boy'?s?|girl'?s?|enfants?|ninos?|ninas?|youth|jugend|kinder|funny\s+boy|funny\s+girl)\b/.test(combined)) {
    return true;
  }
  if (tagsNorm && /\bdepartment[\s-]*children\b/.test(tagsNorm) && !/\b(men'?s?|women'?s?|woman|hombre|mujer|homme|femme|heren|dames)\b/.test(combined)) {
    return true;
  }
  return false;
}

/**
 * Extracts explicit racket weight in grams if stated in title or body.
 */
export function detectWeightInfo(titleNorm, bodyNorm = '') {
  const rangeMatch = `${titleNorm} ${bodyNorm}`.match(/\b(2[89]\d|3[0-8]\d)\s*[-/]\s*(2[9]\d|3[0-9]\d)\s*g(?:r|rams?)?\b/);
  if (rangeMatch) {
    const lo = Number(rangeMatch[1]);
    const hi = Number(rangeMatch[2]);
    if (hi >= lo && hi <= 395) {
      return { minG: lo, maxG: hi, midG: (lo + hi) / 2, label: `${lo}-${hi}g` };
    }
  }
  const singleMatch = `${titleNorm} ${bodyNorm}`.match(/\b(2[789]\d|3[0-8]\d)\s*g(?:r|rams?)?\b/);
  if (singleMatch) {
    const g = Number(singleMatch[1]);
    return { minG: g, maxG: g, midG: g, label: `${g}g` };
  }
  return null;
}

function hasApparelOnlyVariants(raw) {
  const vars = Array.isArray(raw.variants) ? raw.variants : [];
  if (vars.length === 0) return false;
  const apparelSizeRe = /^(?:2xs|xxs|xs|s|m|l|xl|xxl|2xl|3xl|xs\/s|s\/m|m\/l|l\/xl)(?:\s*[/|-].*)?$/i;
  let apparelHits = 0;
  for (const v of vars) {
    const t = String(v?.option1 || v?.title || '').trim();
    if (apparelSizeRe.test(t)) apparelHits++;
  }
  return apparelHits >= 2 || (vars.length === 1 && apparelHits === 1 && vars[0]?.title !== 'Default Title');
}

/**
 * Classifies a valid listing into one of the 5 PalaScout categories with strict positive racket & shoe guards:
 * - `padel-shoes`
 * - `light-rackets`
 * - `control-rackets`
 * - `power-rackets`
 * - `hybrid-rackets`
 */
export function detectCategory(raw, brand, store = null) {
  if (BLOCKED_NON_PADEL_BRANDS.has(brand.slug)) return null;

  const reconciledTitle = reconcileHandleAndTitle(raw.title, raw.handle);
  const cleanTitle = stripPromoGiftSuffix(reconciledTitle);
  const titleNorm = foldAccents(cleanTitle).toLowerCase();
  const handleNorm = foldAccents(String(raw.handle || '')).toLowerCase().replace(/-/g, ' ');
  const typeNorm = foldAccents(raw.product_type || '').toLowerCase();
  const tagsNorm = foldAccents((raw.tags || []).join(' | ')).toLowerCase();
  const bodyNorm = foldAccents(raw.body_text || '').toLowerCase();
  const combined = `${titleNorm} | ${handleNorm} | ${typeNorm}`;
  const fullMeta = `${combined} | ${tagsNorm}`;
  const isMultiSportStore = Boolean(store?.id && MULTI_SPORT_STORES.has(store.id));

  const shoeNounRe = /\b(shoes?|footwear|sneakers?|trainers?|zapatillas?|calzado|chaussures?|schoenen|padelschoenen|padelschoen|schuhe|padelschuhe|skor|padelskor|scarpe|tenis\s+de\s+padel)\b/;
  const explicitRacketWordRe = /\b(rackets?|racquets?|\bpala\b|\bpalas\b|raquettes?|raquetas?|racchett[ae]|raquetes?|padelrackets?|padelschlager|schlager|padelrack|padel\s+paddles?)\b/;

  const hasSignatureShoe = SIGNATURE_PADEL_SHOE_RE.test(fullMeta);
  const hasSignatureRacket = SIGNATURE_PADEL_RACKET_RE.test(fullMeta);
  const hasExplicitRacketWord = explicitRacketWordRe.test(fullMeta);
  const isWhitelistedRacketBrand = VALID_PADEL_RACKET_BRAND_SLUGS.has(brand.slug) && !SHOE_ONLY_BRAND_SLUGS.has(brand.slug);

  let isShoe = shoeNounRe.test(combined) || (hasSignatureShoe && !hasExplicitRacketWord);

  // Numeric shoe-size variant fallback on dedicated padel shops (strictly requires numeric shoe sizes 36..47, never XS/S/M/L!)
  if (!isShoe && !hasExplicitRacketWord && !isMultiSportStore) {
    const varText = foldAccents((raw.variants || []).map((v) => [v?.title, v?.option1].filter(Boolean).join(' ')).join(' | ')).toLowerCase();
    if (/\b(?:eu\s*)?(40|41|42|43|44|45)(?:\.5|\s*[12]\/3)?\b/.test(varText) && (brand.shoeOnly || SHOE_ONLY_BRAND_SLUGS.has(brand.slug) || hasSignatureShoe)) {
      isShoe = true;
    }
  }

  // 1. `padel-shoes`
  if (isShoe) {
    if (hasApparelOnlyVariants(raw)) return null;
    const hasExplicitPadel = /\bpadel\b/.test(fullMeta) || /\bpadelschoen|\bpadelschuhe|\bpadelskor/.test(fullMeta);
    const hasPadelInBody = /\b(padel|padelschoen|padelschuhe|padelskor)\b/.test(bodyNorm);
    if (isMultiSportStore && !hasExplicitPadel && !hasSignatureShoe) {
      return null;
    }
    const tennisOrHockeyShoeRe = /\b(tennis\s+(?:(?:men'?s?|women'?s?|boy'?s?|girl'?s?|junior)\s+)?shoes?|chaussures?\s+de\s+tennis|zapatillas?\s+de\s+tenis|tennisschuhe|tennisschoenen|tennisskor|hockey\s+shoes?|turf\s+hockey|ido\s+mk|kai\s+mk)\b/;
    // A. Explicit tennis/hockey shoe in title, handle, product_type, or tags without padel in metadata
    if (!hasExplicitPadel && !hasSignatureShoe && tennisOrHockeyShoeRe.test(fullMeta)) {
      return null;
    }
    // B. 100% Tennis shoe in raw description (`body_text`) without "padel" anywhere in title, tags, or description (e.g. Yonex Eclipsion 5)
    if (!hasExplicitPadel && !hasPadelInBody && !hasSignatureShoe && tennisOrHockeyShoeRe.test(bodyNorm)) {
      return null;
    }
    return 'padel-shoes';
  }

  // 2. Positive Racket Guard:
  //    - Never allow shoe-only brands (ASICS, Mizuno, K-Swiss, New Balance, Kanso, Fila, Munich) or apparel-sized S/M/L/XL products into rackets!
  //    - Must have EITHER an explicit racket noun in `title / handle / product_type / tags` OR belong to `VALID_PADEL_RACKET_BRAND_SLUGS` with real racket signals!
  if (SHOE_ONLY_BRAND_SLUGS.has(brand.slug) || brand.shoeOnly) return null;
  if (hasApparelOnlyVariants(raw)) return null;

  const hasRacketShapeOrSpecInMetaOrBody =
    hasSignatureRacket ||
    /\b(diamond|teardrop|round|hybrid|lagrima|redonda|diamante|18k|12k|15k|16k|24k|3k|6k|multieva|hr3|eva|carbon|fiberglass)\b/.test(`${fullMeta} | ${bodyNorm.slice(0, 600)}`);

  const isRacket = hasExplicitRacketWord || (isWhitelistedRacketBrand && hasRacketShapeOrSpecInMetaOrBody);
  if (!isRacket) return null;

  // On multi-sport stores, require explicit "padel"/"pala" or signature padel racket model
  if (isMultiSportStore && !/\b(padel|palas?)\b/.test(fullMeta) && !hasSignatureRacket) {
    return null;
  }

  // 3. `light-rackets`: Junior, Women's (Woman / W), Light/Lite/Ultralight/Motion/Flow/Pearl/Wonder/Zephyr/LT, or weight < 355g
  const isJr = detectIsJunior(titleNorm, handleNorm, typeNorm, tagsNorm);
  if (isJr) return 'light-rackets';

  const hasLightOrWomanToken =
    /\b(light|lite|ultralight|ultra\s+light|ul|woman|women'?s?|mujer|femmes?|damen|dames|flow|pearl|wonder|zephyr|motion|dyna\s+spirit|stella|reveal|ml10\s+pro\s+cup\s+silver)\b/.test(titleNorm) ||
    /\b(bela|defy|blade|accent|radical|speed|extreme)\s+lt\b/.test(titleNorm) ||
    /\bw\b/.test(titleNorm);

  if (hasLightOrWomanToken) return 'light-rackets';

  const weightInfo = detectWeightInfo(titleNorm, bodyNorm);
  if (weightInfo && weightInfo.maxG < 355) {
    return 'light-rackets';
  }

  // 4. `control-rackets`
  const isControlModel =
    /\b(ctrl|control|ml10|equation|counter\s+viper|counter\s+veron|counter\s+vertuo|trilogy|metheora|kenta|radical|gravity|astrum|titania|piton|whip|lw|drive)\b/.test(titleNorm) ||
    (/\bcross\s+it\b/.test(titleNorm) && !/\b(attack|pwr|power)\b/.test(titleNorm));

  const isPowerModel =
    /\b(attack|atk|technical\s+viper|technical\s+veron|technical\s+vertuo|viper\s+juan\s+lebron|extreme\s+pro|extreme\s+one|extreme\s+elite|coello\s+(?:pro|team)|fenix|bela\s+pro|triton|delta|power|pwr|xplo|x-plo|nerbo|bourne|canyon|maxima)\b/.test(titleNorm) ||
    (/\bmetalbone\b/.test(titleNorm) && !/\b(ctrl|control)\b/.test(titleNorm)) ||
    (/\badipower\b/.test(titleNorm) && !/\b(ctrl|control)\b/.test(titleNorm)) ||
    (/\bvertex\b/.test(titleNorm) && !/\b(ctrl|control|hybrid)\b/.test(titleNorm)) ||
    (/\bhack\b/.test(titleNorm) && !/\b(ctrl|control|hybrid)\b/.test(titleNorm)) ||
    (/\bviper\b/.test(titleNorm) && !/\b(air|counter)\b/.test(titleNorm));

  const isHybridModel =
    /\b(hybrid|hibrida|hybride|bl\.?\s*00[123]|bl00[123]|at10|tl10|vk10|ea10|electra|diablo|pegasus|speed\s+pro|speed\s+team|speed\s+elite|speed\s+one|coello\s+vibe|air\s+viper|air\s+veron|air\s+vertuo|neuron|hyper|defy|blade|raptor|basalto|aquila)\b/.test(titleNorm);

  if (isControlModel && !/\b(attack|atk)\b/.test(titleNorm)) {
    return 'control-rackets';
  }
  if (isPowerModel) {
    return 'power-rackets';
  }
  if (isHybridModel) {
    return 'hybrid-rackets';
  }

  const shapeSource = `${fullMeta} | ${bodyNorm.slice(0, 500)}`;
  if (/\b(round|redonda|ronde|rund|rond)\b/.test(shapeSource) && !/\b(diamond|diamante|teardrop|lagrima)\b/.test(titleNorm)) {
    return 'control-rackets';
  }
  if (/\b(diamond|diamante|diamant)\b/.test(shapeSource) && !/\b(round|redonda|teardrop|lagrima)\b/.test(titleNorm)) {
    return 'power-rackets';
  }

  return 'hybrid-rackets';
}

/**
 * Extracts pro player signature if present in title or body.
 */
export function detectProPlayer(rawTitle, bodyText = '') {
  const norm = foldAccents(`${rawTitle} | ${String(bodyText || '').slice(0, 350)}`).toLowerCase();
  for (const entry of PRO_PLAYER_SIGNATURES) {
    for (const pat of entry.patterns) {
      const re = new RegExp(`(?:^|[^a-z0-9])${pat}(?=[^a-z0-9]|$)`, 'i');
      if (re.test(norm)) return entry.canonical;
    }
  }
  if (/\bcoello\b/i.test(norm)) return 'Arturo Coello';
  if (/\bbela\s+(?:pro|elite|lt|team|tour)\b/i.test(norm)) return 'Fernando Belasteguin';
  if (/\bat10\b/i.test(norm)) return 'Agustin Tapia';
  if (/\bml10\b/i.test(norm)) return 'Miguel Lamperti';
  return null;
}

/**
 * Extracts technical padel attributes (`racketShape`, `carbonFace`, `coreFeel`, `seasonYear`, `soleType`, `shoeGender`).
 */
export function extractPadelAttributes(category, modelTokens, titleNorm, bodyNorm) {
  const tokenSet = new Set(modelTokens);
  const full = `${titleNorm} | ${bodyNorm}`;

  let seasonYear = null;
  for (const yr of ['2027', '2026', '2025', '2024', '2023', '2022', '2021']) {
    if (tokenSet.has(yr)) {
      seasonYear = yr;
      break;
    }
  }
  if (!seasonYear) {
    const bodyYr = full.match(/\b(202[1-7])\b/);
    if (bodyYr) seasonYear = bodyYr[1];
  }

  if (category === 'padel-shoes') {
    let soleType = 'all-court';
    if (/\bvibram\b/.test(full)) soleType = 'vibram';
    else if (/\b(mondo|omni|turf|wpt|360|new\s+clay|padel\s+sole|supergrip)\b/.test(full)) soleType = 'mondo-turf';
    else if (/\b(clay|espiga|herringbone|terre\s+battue|tierra\s+batida|\bhb\b)\b/.test(full)) soleType = 'clay';

    let shoeGender = 'mens';
    if (tokenSet.has('junior')) shoeGender = 'junior';
    else if (tokenSet.has('womens')) shoeGender = 'womens';

    return {
      racketShape: null,
      carbonFace: null,
      coreFeel: null,
      seasonYear,
      soleType,
      shoeGender
    };
  }

  let racketShape = 'teardrop';
  if (category === 'power-rackets') racketShape = 'diamond';
  else if (category === 'control-rackets') racketShape = 'round';
  else if (category === 'light-rackets') {
    if (/\b(diamond|diamante|diamant|extreme\s+motion|coello\s+motion|bela\s+lt|defy\s+lt)\b/.test(full)) racketShape = 'diamond';
    else if (/\b(teardrop|lagrima|goutte|speed\s+motion|vertex.*w|elite\s+w|flow)\b/.test(full)) racketShape = 'teardrop';
    else racketShape = 'round';
  }

  let carbonFace = null;
  for (const grade of ['24k', '21k', '18k', '16k', '15k', '12k', '6k', '3k']) {
    if (tokenSet.has(grade) || new RegExp(`\\b${grade}\\b`).test(full)) {
      carbonFace = grade;
      break;
    }
  }
  if (!carbonFace) {
    if (/\b(fiberglass|fibre\s+de\s+verre|fibra\s+de\s+vidrio|fiber\s+glass|glasfaser|glaphite|polyglass|vertuo|vibe|indiga|drive|match|beat|evo)\b/.test(full)) {
      carbonFace = 'fiberglass';
    } else if (/\b(carbon|carbone|carbono|xtend\s+carbon|tricarbon|alutex)\b/.test(full)) {
      carbonFace = 'carbon';
    }
  }

  let coreFeel = 'medium';
  if (
    tokenSet.has('hrd') || tokenSet.has('hrd-plus') || tokenSet.has('hard') ||
    /\b(hard\s+eva|high\s+memory|pro\s+eva|black\s+eva\s+hard|eva\s+hard|hrd\+?|technical\s+viper|air\s+viper|counter\s+viper|fenix\s+pro)\b/.test(full)
  ) {
    coreFeel = 'hard';
  } else if (
    tokenSet.has('comfort') || tokenSet.has('soft') ||
    /\b(soft\s+eva|eva\s+soft|soft\s+performance|comfort|cmf|fiberglass|vertuo|vibe|zephyr|flow|indiga|ml10\s+pro\s+cup)\b/.test(full)
  ) {
    coreFeel = 'soft';
  }

  return {
    racketShape,
    carbonFace,
    coreFeel,
    seasonYear,
    soleType: null,
    shoeGender: null
  };
}

/**
 * Extracts year (`2021`..`2027`) from rawHandle when omitted from title.
 */
function extractYearFromHandle(rawHandle) {
  const cleanH = cleanRetailerHandle(rawHandle);
  if (!cleanH) return null;

  const fullMatch = cleanH.match(/(?:^|-)(202[1-7])(?=-|$)/);
  if (fullMatch) return fullMatch[1];

  const seasonCode = cleanH.match(/(?:^|-)(?:fw|ss|aw)(2[3-7])(?=-|$)/);
  if (seasonCode) return `20${seasonCode[1]}`;

  const bullpadelSeason = cleanH.match(/(?:^|-)(2[3-7])[vi](?=-|$)/);
  if (bullpadelSeason) return `20${bullpadelSeason[1]}`;

  // Trailing `-23` / `-24` / `-25` / `-26` / `-27` on model handles (excluding generic numeric handles like `adidas-13` or model numbers like `padx-46`, `ag-lt-25`, `m27`)
  const tailShort = cleanH.match(/^([a-z0-9-]+?)-(2[3-7])(?:-(?:padel|rackets?|palas?|raquettes?|padelrackets?|shoes?|zapatillas?))*$/);
  if (tailShort) {
    const prefix = tailShort[1];
    if (prefix.includes('-') && !/(?:^|-)(?:eu|eur|us|uk|size|talla|padx|cinetik|no|st|at|ml|tl|hes|lt|ag)$/.test(prefix)) {
      return `20${tailShort[2]}`;
    }
  }

  return null;
}

/**
 * Strips retailer SEO marketing suffixes appended after `Padel Racket` or ` - ` (e.g. primepadel `"Padel Racket Diamond Advanced"`,
 * padelpadel-us `"- Lightweight Control Frame for Serious Players"`, `"- For Advanced Players"`, Babolat 6-digit MPNs `150175`).
 */
function stripSeoMarketingTail(str) {
  return String(str || '')
    .replace(/\(\s*\d{5,7}\s*\)/g, ' ')
    .replace(/\b22[0-9]{4}\b/g, ' ')
    .replace(/\b150[012]\d{2}\b/g, ' ')
    .replace(/\bwith\s+auxetic\b.*$/i, ' ')
    .replace(/\b(padel\s+rackets?|rackets?)\s+(?:round|teardrop|diamond|hybrid)\s+(?:beginner|intermediate|advanced|pro|expert)\b.*$/i, '$1')
    .replace(/\s+[-–]\s+(?:(?:round|teardrop|diamond|hybrid)\s*,\s*(?:beginner|intermediate|advanced|junior|pro|expert)\b.*)$/i, '')
    .replace(/\s+[-–]\s+(?:lightweight\s+(?:control\s+frame|version)|diamond\s+(?:advanced|attack)|teardrop\s+(?:intermediate|advanced)|round\s+(?:beginner|intermediate|advanced)|stability\s*,\s*(?:durable|cushioned|lightweight)|cushioned\s*,\s*(?:stability|lightweight)|(?:[a-z]+\s+){0,2}edition\s+for\s+(?:power|control|precision)|for\s+(?:advanced|serious|intermediate|beginner|precision)\b).*$/i, '');
}

/**
 * Extracts canonical model tokens for `mergeKey` with ZERO abusive merging and clean multi-store grouping:
 * - Preserves all sub-tiers (`vibe`, `motion`, `pro`, `team`, `elite`, `one`, `evo`, `ls`, `lt`, `x`, `s`, `tour`, `advance`, `indiga`, `ionic`)
 * - Preserves carbon grade, core hardness, play style, Woman/Junior, series numbers, and release year (`2021`..`2027` from title OR handle)
 * - Normalizes `BL.002` -> `bl002`, collab `x`, foreign racket colors, Bullpadel `25v/25i` & `fw25/ss26`, and strips Joma 4-digit shoe color SKUs + residual shoe colorways.
 */
export function extractModelSignature(rawTitle, brand, category, rawHandle = '', rawTags = []) {
  const reconciled = reconcileHandleAndTitle(rawTitle, rawHandle);
  const promoClean = stripPromoGiftSuffix(reconciled);
  const seoClean = stripSeoMarketingTail(promoClean);
  let text = foldAccents(seoClean).toLowerCase();
  const tagsNorm = foldAccents((rawTags || []).join(' | ')).toLowerCase();
  const cleanHNorm = cleanRetailerHandle(rawHandle).replace(/-/g, ' ');

  // 1. Expand season codes (`25v`, `25i`, `fw25`, `ss26`, `'26`, `25/26`, and trailing `23`..`27`)
  text = text
    .replace(/\b(2[3-7])[vi]\b/g, '20$1')
    .replace(/\b(?:fw|ss|aw|pv|oi)\s*(2[3-7])\b/g, '20$1')
    .replace(/\b2[3-6]\s*[/|-]\s*(2[4-7])\b/g, '20$1')
    .replace(/(?:^|\s)'(2[3-7])\b/g, ' 20$1');

  if (!/\b202[1-8]\b/.test(text)) {
    text = text.replace(/(?<![a-z0-9.])\b(2[3-7])(?=\s*(?:padel\s+rackets?|rackets?|palas?|raquettes?|padelrackets?|$))/g, (m, yy, offset, fullStr) => {
      const before = fullStr.slice(0, offset).trim();
      if (/\b(?:eu|eur|us|uk|size|talla|pointure|st|at|ml|tl|hes|padx|cinetik|no|lt|ag)$/.test(before)) return m;
      return `20${yy}`;
    });
  }

  // Extract year from handle if still missing in title (e.g. `padelusa:head-speed-pro-2025-padel-racket`, `bestelpadel:head-speed-pro-x-2023-padel-racket`)
  if (!/\b202[1-8]\b/.test(text) && rawHandle) {
    const handleYear = extractYearFromHandle(rawHandle);
    if (handleYear) {
      text += ` ${handleYear}`;
    }
  }

  // 2. Strip pro player signature phrases ("by Agustin Tapia", "Lorena Rufo", etc.),
  //    while protecting standalone model family names ("HEAD Coello Pro", "Babolat Viper Juan Lebron")
  const preStripCheck = text;
  for (const entry of PRO_PLAYER_SIGNATURES) {
    for (const pat of entry.patterns) {
      const re = new RegExp(`(?:\\b(?:by|par|por|edition|edicion|signature)\\s+)?(?:^|[^a-z0-9])${pat}(?=[^a-z0-9]|$)`, 'gi');
      text = text.replace(re, ' ');
    }
  }
  if (brand.slug === 'head' && /\bcoello\b/.test(preStripCheck) && !/\b(extreme|delta|speed|radical|gravity|zephyr)\b/.test(preStripCheck) && !/\bcoello\b/.test(text)) {
    text = `coello ${text}`;
  }
  if (brand.slug === 'babolat' && /\blebron\b/.test(preStripCheck) && !/\b(technical|air|counter)\b/.test(preStripCheck) && !/\blebron\b/.test(text)) {
    text = `${text} lebron`;
  }
  // Also strip residual "by <First> <Last>" player attribution at end of title so modelTokens and display title never diverge
  text = text.replace(/\s+\bby\s+[a-z][a-z.'-]+(?:\s+[a-z][a-z.'-]+){1,2}(?=\s*(?:202[1-7]|padel|rackets?|palas?|raquettes?|$))/gi, ' ');

  // 3. Remove brand aliases (plus standalone "blanca" when brand is Blanca Padel so "Blanca La Jolla" never translates to "White La Jolla")
  for (const alias of brand.aliases || []) {
    const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(alias)}(?=[^a-z0-9]|$)`, 'gi');
    text = text.replace(re, ' ');
  }
  if (brand.slug === 'blanca-padel') {
    text = text.replace(/\bblanca\b/gi, ' ');
  }

  // 4. Normalize `BL.002` -> `bl002`, collab particle `x` (`Babolat x Lamborghini`, `Macron x Ducati`, `EP x Pallap`), carbon grades & variants
  text = text
    .replace(/\bbl\.?\s*00([123])\b/g, 'bl00$1')
    .replace(/(?:^|\b)(?:ep\s+)?x\s+(?=(?:lamborghini|ducati|cupra|porsche|ferrari|mclaren|pallap)\b)/g, ' ')
    .replace(/\bx-plo\b/g, 'xplo')
    .replace(/\bcarb-on\b/g, 'carbon')
    .replace(/\b(1|2|3|4|6|8|10|12|15|16|18|21|24|30)\s+k\b/g, '$1k')
    .replace(/\baluminized\b|\balum\.?\b/g, 'alum')
    .replace(/\bhrd\s*\+/g, 'hrd plus')
    .replace(/([a-z0-9])\s*\+(?=[^a-z0-9]|$)/g, '$1 plus')
    .replace(/\bv\.?\s*([2345](?:\.5)?)\b/g, 'v$1')
    .replace(/\b(vertex|hack|neuron)\s+([2345])\b/g, '$1 0$2')
    .replace(/\batk\b/g, 'attack')
    .replace(/\bctrl\b/g, 'control')
    .replace(/\bcmf\b/g, 'comfort')
    .replace(/\bpwr\b/g, 'power')
    .replace(/\bplatinium\b/g, 'platinum')
    .replace(/\b(?:jr|jnr|junior|kids?|enfants?|ninos?)\b/g, 'junior')
    .replace(/\bultra\s+light\b/g, 'ultralight');

  if (category === 'padel-shoes') {
    // Harmonize Babolat Premura -> Jet Premura, Sensa -> Sensations, Lacoste AG-LT23/25, Bullpadel Perf Comfort -> Performance Comfort, Softcourt -> SC
    text = text
      .replace(/\bjet\s+premura\b|\bjet\s+permura\b|\bpremura\b/g, 'jet premura')
      .replace(/\bsensations\b|\bsensa\b/g, 'sensa')
      .replace(/\bag[\s-]*l[\s-]*t[\s-]*(2[35])\b/g, 'ag-lt$1')
      .replace(/\bperf\s+comfort\b/g, 'performance comfort')
      .replace(/\bsoft\s*court\b/g, 'sc');

    // Shoe gender separation: Junior (title/handle/tags) vs Women's (`lady`, `ladies`, `woman`, `women`, `mujer`, `femme`, `dames`, `vrouwen`, `damen`, `damer`, `w`) vs Men's (`mens` default)
    const isJrShoe = /\bjunior\b/.test(text) || detectIsJunior(text, cleanHNorm, '', tagsNorm);
    const isFemaleOnlyModel =
      /\b(jet\s+ritma|sensa|avacourt)\b/.test(text) ||
      (brand.slug === 'bullpadel' && /\b(flow|elite|pearl)\b/.test(text));
    const hasWomenMarker =
      !isJrShoe && (
        isFemaleOnlyModel ||
        /\b(women'?s?|woman|lady|ladies|senora|mujer|femmes?|dames|vrouwen|damen|damer|\bw\b)\b/.test(text) ||
        /\b(women|woman|lady|mujer|femme|dames|vrouwen|damen|damer)\b/.test(cleanHNorm) ||
        /\b(department[\s-]*women|gender[\s:-]*womens?|modell[\s_]*dam)\b/.test(tagsNorm)
      );

    text = text
      .replace(/\b(women'?s?|woman|lady|ladies|senora|mujer|femmes?|dames|vrouwen|damen|damer|\bw\b)\b/g, ' ')
      .replace(/\b(men'?s?|man|hombre|hommes?|heren|herren|herr|\bm\b)\b/g, ' ');

    if (isJrShoe) {
      if (!/\bjunior\b/.test(text)) text += ' junior';
    } else {
      text += hasWomenMarker ? ' womens' : ' mens';
    }

    // Strip Joma 4-digit colorway numbers (`2308`, `2501`, `2602`, `2612om` - never `1000` or `2021..2028`!), Babolat/Lacoste/Asics SKUs & shoe colorway words
    text = text
      .replace(/\bt[a-z]{2,6}\d{3,5}[a-z0-9]*\b/g, ' ')
      .replace(/\b[12]\d{2}[\s-]*[1-9]\s*sma\b/g, ' ')
      .replace(/\b126\d(?:\s*sma)?\b/g, ' ')
      .replace(/\b226[0-9]\s*sma\b/g, ' ')
      .replace(/\b\d{2,4}sma\d*\b/g, ' ')
      .replace(/\b2[2-7]\d{2}(?:[a-z]{1,3})?\b/g, ' ')
      .replace(/\b\d{4}[a-z]\d{3}(?:-\d{3})?\b/g, ' ')
      .replace(/\bwrs\d{5,6}\b/g, ' ')
      .replace(/\b3[013][a-z]\d{4,6}(?:-\d{3,4})?\b/g, ' ')
      .replace(/\b[a-z]{2}\d{4}\b/g, ' ')
      .replace(/\b(?:eu|eur|us|uk)\s*\d{1,2}(?:[.,]\d|\s*[12]\/3)?\b/g, ' ');

    for (const phrase of SHOE_COLOR_PHRASES) {
      const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(phrase)}(?=[^a-z0-9]|$)`, 'gi');
      text = text.replace(re, ' ');
    }
    for (const col of SHOE_COLOR_WORDS) {
      const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(col)}(?=[^a-z0-9]|$)`, 'gi');
      text = text.replace(re, ' ');
    }
  } else {
    // Racket Woman / W normalization + foreign color translation (`noir` -> `black`, `jaune` -> `yellow`, `bleu` -> `blue`, `bronce` -> `bronze`, etc.)
    text = text
      .replace(/\b(woman|women'?s?|lady|ladies|mujer|femmes?|damen|dames|\bw\b)\b/g, 'woman')
      .replace(/\b(men'?s?|hombre|hommes?|heren|herren)\b/g, ' ')
      .replace(/\b[23]\d{2}\s*-\s*[23]\d{2}\s*g(?:r|rams?)?\b/g, ' ')
      .replace(/\b[23]\d{2}\s*g(?:r|rams?)?\b/g, ' ');

    for (const [foreignRe, enColor] of RACKET_FOREIGN_COLOR_MAP) {
      text = text.replace(foreignRe, enColor);
    }
  }

  // Adidas 3.1 / 3.2 / 3.3 / 3.4 / 3.5 implicit season harmonization ("Adidas Metalbone 3.4" === "Adidas Metalbone 3.4 2025")
  if (brand.slug === 'adidas' && !/\b202[1-8]\b/.test(text)) {
    if (/\b3\.1\b/.test(text)) text += ' 2022';
    else if (/\b3\.2\b/.test(text)) text += ' 2023';
    else if (/\b3\.3\b/.test(text)) text += ' 2024';
    else if (/\b3\.4\b/.test(text)) text += ' 2025';
    else if (/\b3\.5\b/.test(text)) text += ' 2026';
  }

  const rawTokens = text
    .replace(/[^a-z0-9.]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/^\.+|\.+$/g, ''))
    .filter(Boolean);

  const filtered = [];
  for (const tok of rawTokens) {
    if (PADEL_GENERIC_STOPWORDS.has(tok)) continue;
    // Keep meaningful single-char version/tier tokens (0-9, x, s, v, w, m, l) while dropping stray punctuation letters
    if (tok.length === 1 && !/[0-9xsvwml]/i.test(tok)) continue;
    filtered.push(tok);
  }

  const seenNatural = new Set();
  const naturalOrdered = [];
  for (const tok of filtered) {
    if (!seenNatural.has(tok)) {
      seenNatural.add(tok);
      naturalOrdered.push(tok);
    }
  }

  let uniqueSorted = [...naturalOrdered].sort();
  if (uniqueSorted.length === 0) {
    uniqueSorted = ['core'];
    naturalOrdered.push('core');
  }
  uniqueSorted._natural = naturalOrdered;
  return uniqueSorted;
}

/**
 * Normalizes display casing cleanly while keeping Padel acronyms uppercase.
 */
export function normalizeDisplayCasing(title) {
  const words = String(title || '').trim().split(/\s+/).filter(Boolean);
  return words.map((word, idx) => {
    const m = word.match(/^([([{"']*)([A-Za-z0-9'+./-]+)([)\]}",.:;]*)$/);
    if (!m) return word;
    const [, lead, core, trail] = m;
    const upperCore = core.toUpperCase();

    if (UPPERCASE_ACRONYMS.has(upperCore)) {
      return `${lead}${upperCore}${trail}`;
    }
    if (/\d/.test(core) && /[A-Za-z]/.test(core) && core.length <= 6) {
      if (/^\d+(?:st|nd|rd|th)$/i.test(core)) return `${lead}${core.toLowerCase()}${trail}`;
      if (/^v[2345](?:\.5)?$/i.test(core)) return `${lead}V${core.slice(1)}${trail}`;
      return `${lead}${upperCore}${trail}`;
    }

    const lettersOnly = core.replace(/[^A-Za-z]/g, '');
    const isAllCaps = lettersOnly.length >= 2 && lettersOnly === lettersOnly.toUpperCase();
    const isAllLower = lettersOnly.length >= 2 && lettersOnly === lettersOnly.toLowerCase();

    if (isAllCaps || isAllLower) {
      const lower = core.toLowerCase();
      if (idx > 0 && LOWERCASE_CONNECTORS.has(lower)) {
        return `${lead}${lower}${trail}`;
      }
      if (lower === 'starvie') return `${lead}StarVie${trail}`;
      if (lower === 'bullpadel') return `${lead}Bullpadel${trail}`;
      if (lower === 'kuikma') return `${lead}Kuikma${trail}`;
      if (lower === 'multieva') return `${lead}MultiEVA${trail}`;
      if (lower === 'dopadel') return `${lead}DoPadel${trail}`;
      if (lower === 'twotwo') return `${lead}TwoTwo${trail}`;
      if (lower === "heroe's" || lower === 'heroes') return `${lead}Heroe's${trail}`;
      const titled = lower.replace(/(^|[-'/])([a-z])/g, (_, sep, ch) => `${sep}${ch.toUpperCase()}`).replace(/'S\b/g, "'s");
      return `${lead}${titled}${trail}`;
    }

    return word;
  }).join(' ');
}

function startsWithBrandPrefix(cleanedTitle, brandPrefix) {
  const normClean = foldAccents(cleanedTitle).toLowerCase().replace(/[^a-z0-9]+/g, '');
  const normBrand = foldAccents(brandPrefix).toLowerCase().replace(/[^a-z0-9]+/g, '');
  return Boolean(normBrand && normClean.startsWith(normBrand));
}

function buildDisplayModelName(brand, modelTokens, category, rawTitles) {
  const brandPrefix = brand.name;
  const slugTokens = modelTokens._natural || modelTokens;

  const foreignPrefixRe = /\b(palas?\s+de\s+padel|pala\b|raquettes?\s+de\s+padel|raquettes?|raquetas?|zapatillas?|chaussures?|padelschoenen|schoenen|padelschuhe|padelschlager|racchett[ae]|raquetes?|padelrack|padelskor)\b/i;

  const rankedTitles = [...rawTitles].map((t) => stripSeoMarketingTail(stripPromoGiftSuffix(t))).filter(Boolean).sort((a, b) => {
    const score = (s) => {
      const f = foldAccents(s);
      let penalty = 0;
      if (foreignPrefixRe.test(f)) penalty += 50;
      const letters = f.replace(/[^A-Za-z]/g, '');
      if (letters.length > 6 && letters === letters.toUpperCase()) penalty += 15;
      return penalty * 1000 + s.length;
    };
    return score(a) - score(b);
  });

  if (category === 'padel-shoes') {
    const genderLabel = slugTokens.includes('womens')
      ? "Women's"
      : slugTokens.includes('junior')
        ? 'Junior'
        : "Men's";
    const coreShoeTokens = slugTokens
      .filter((t) => !['mens', 'womens', 'junior'].includes(t));
    const prettyCore = normalizeDisplayCasing(
      coreShoeTokens.join(' ').replace(/\s+plus\b/gi, '+')
    );
    const parts = [
      brand.slug !== 'other' && !startsWithBrandPrefix(prettyCore, brandPrefix) ? brandPrefix : '',
      prettyCore,
      genderLabel,
      'Padel Shoes'
    ].filter(Boolean);
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  }

  let cleaned = rankedTitles[0] || '';
  const sampleIsForeign = foreignPrefixRe.test(foldAccents(cleaned));

  if (cleaned && !sampleIsForeign) {
    cleaned = cleaned
      .replace(/[\u2018\u2019\u02bc]/g, "'")
      .replace(/\u2014|\u2013/g, '-')
      .replace(/\(\s*\d{5,7}\s*\)/g, ' ')
      .replace(/\bwith\s+auxetic\b.*$/i, ' ')
      .replace(/\s+\bby\s+[a-z\s.'-]+$/i, '')
      .replace(/\bbl\.?\s*00([123])\b/gi, 'BL00$1')
      .replace(/\b(?:padel\s+)?(?:rackets?|racquets?|paddles?)\b/gi, ' ')
      .replace(/\b(2[4-7])[vi]\b/gi, '20$1')
      .replace(/(?<![a-z0-9.])\b(2[4-7])\s*$/g, (m, yy) => (/\b202[1-8]\b/.test(cleaned) ? m : `20${yy}`))
      .replace(/[\s/|:,.-]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    // Ensure seasonYear extracted from handle is visible in display title if missing
    const explicitYear = slugTokens.find((t) => /^202[1-8]$/.test(t));
    if (explicitYear && !cleaned.includes(explicitYear)) {
      cleaned = `${cleaned} ${explicitYear}`;
    }

    cleaned = normalizeDisplayCasing(cleaned);

    // Strip any duplicate leading alias or repeated 2nd word of compound brands ("StarVie Vie", "Drop Shot Shot", "Black Crown Crown", "Royal Padel Padel")
    const sortedAliases = [...(brand.aliases || []), brandPrefix].filter(Boolean).sort((a, b) => b.length - a.length);
    let strippedBrandLead = true;
    while (strippedBrandLead) {
      strippedBrandLead = false;
      for (const alias of sortedAliases) {
        const m = foldAccents(cleaned).match(new RegExp(`^${escapeRegex(foldAccents(alias))}(?:\\s+|$)`, 'i'));
        if (m && m[0].trim().length > 0 && m[0].length < cleaned.length) {
          cleaned = cleaned.slice(m[0].length).trim();
          strippedBrandLead = true;
          break;
        }
      }
    }
    const compoundTailMatch = brandPrefix.match(/(?:[A-Z][a-z]+\s+|^Star)([A-Z][a-z]{2,})$/);
    if (compoundTailMatch) {
      const tailWord = foldAccents(compoundTailMatch[1]);
      if (new RegExp(`^${escapeRegex(tailWord)}(?:\\s+|$)`, 'i').test(foldAccents(cleaned)) && cleaned.split(/\s+/).length > 1) {
        cleaned = cleaned.replace(/^\S+\s+/, '').trim();
      }
    }
    cleaned = cleaned.replace(/\s+\bpadel\b$/i, '').trim();

    if (brand.slug !== 'other' && !startsWithBrandPrefix(cleaned, brandPrefix)) {
      cleaned = `${brandPrefix} ${cleaned}`.trim();
    } else if (brand.slug === 'heroes') {
      cleaned = cleaned.replace(/^heroes\b/i, "Heroe's");
    } else if (brand.slug === 'set') {
      cleaned = cleaned.replace(/^set\b/i, 'SET');
    }

    cleaned = `${cleaned} Padel Racket`;
  } else {
    const prettyTokens = normalizeDisplayCasing(
      slugTokens.join(' ').replace(/\bhrd\s+plus\b/gi, 'HRD+').replace(/\s+plus\b/gi, '+')
    );
    cleaned = `${brand.slug !== 'other' ? brandPrefix + ' ' : ''}${prettyTokens} Padel Racket`.trim();
  }

  return cleaned.replace(/\u2014/g, '-').replace(/\s+/g, ' ').trim();
}

/**
 * Parses normalized Padel shoe size (`EU 36`..`EU 48.5`, `US 5`..`US 14`, `UK 4`..`UK 13`).
 */
export function parsePadelShoeSize(text, storeCountry = 'ES', isDedicatedSizeOption = false) {
  if (!text) return '';
  const norm = foldAccents(text).replace(/,/g, '.').trim();
  const lower = norm.toLowerCase();
  if (!lower || lower === 'default title' || lower === 'one size') return '';

  const euExplicit = lower.match(/\b(?:eu|eur|fr)\s*[:.-]?\s*(3[2-9]|4[0-9]|50)(?:(\.[05])|\s*([12]\/3))?\b/);
  if (euExplicit) {
    const frac = euExplicit[3] ? ` ${euExplicit[3]}` : (euExplicit[2] === '.5' ? '.5' : '');
    return `EU ${euExplicit[1]}${frac}`;
  }

  const euBare = lower.match(/(?:^|[\s/|(),:-])(3[3-9]|4[0-9])(?:(\.[05])|\s*([12]\/3))?(?=$|[\s/|(),:-])/);
  if (euBare) {
    const frac = euBare[3] ? ` ${euBare[3]}` : (euBare[2] === '.5' ? '.5' : '');
    return `EU ${euBare[1]}${frac}`;
  }

  const usExplicit = lower.match(/\bus\s*(?:m|w|men'?s?|women'?s?)?\s*[:.-]?\s*(1[0-5]|[4-9])(\.5|\.0)?\b/);
  if (usExplicit) {
    return `US ${usExplicit[1]}${usExplicit[2] === '.5' ? '.5' : ''}`;
  }

  const ukExplicit = lower.match(/\buk\s*[:.-]?\s*(1[0-4]|[3-9])(\.5|\.0)?\b/);
  if (ukExplicit) {
    return `UK ${ukExplicit[1]}${ukExplicit[2] === '.5' ? '.5' : ''}`;
  }

  if (isDedicatedSizeOption || /^(1[0-5]|[4-9])(\.5|\.0)?$/.test(lower)) {
    const bareSmall = lower.match(/(?:^|[\s/|(),:-])(1[0-5]|[4-9])(\.5|\.0)?(?=$|[\s/|(),:-])/);
    if (bareSmall) {
      const prefix = storeCountry === 'GB' ? 'UK' : 'US';
      return `${prefix} ${bareSmall[1]}${bareSmall[2] === '.5' ? '.5' : ''}`;
    }
  }

  return '';
}

/**
 * Parses shoe colorway from variant option or raw product title (preserving residual colorways like Navy Blazer, Gardenia, Coral, Fucsia in the offer label!).
 */
export function parseShoeColor(text, isDedicatedColorOption = false) {
  if (!text) return '';
  const clean = foldAccents(text).trim();
  let lower = clean.toLowerCase();
  if (!lower || lower === 'default title') return '';
  for (const [foreignRe, enColor] of RACKET_FOREIGN_COLOR_MAP) {
    lower = lower.replace(foreignRe, enColor);
  }
  if (isDedicatedColorOption && !/^(3[2-9]|4\d|[4-9]|1[0-5])(\.5)?$/.test(lower)) {
    return normalizeDisplayCasing(lower.slice(0, 28));
  }
  const found = [];
  if (/\bnavy\s+blazer\b/i.test(lower)) found.push('Navy Blazer');
  for (const col of SHOE_COLOR_WORDS) {
    if (col === 'ftwr' || (col === 'blazer' && found.includes('Navy Blazer')) || (col === 'navy' && found.includes('Navy Blazer'))) continue;
    const re = new RegExp(`\\b${escapeRegex(col)}\\b`, 'i');
    if (re.test(lower)) {
      const cap = col.charAt(0).toUpperCase() + col.slice(1);
      if (!found.includes(cap)) found.push(cap);
    }
    if (found.length >= 2) break;
  }
  return found.slice(0, 2).join(' / ');
}

/**
 * Parses custom racket weight option when shops weigh individual units (e.g. "355-360g", "362g").
 */
export function parseRacketVariantWeight(text) {
  if (!text) return '';
  const lower = foldAccents(text).toLowerCase().trim();
  if (!lower || lower === 'default title') return '';
  const range = lower.match(/\b(2[89]\d|3[0-8]\d)\s*[-/]\s*(29\d|3[0-9]\d)\s*g(?:r|rams?)?\b/);
  if (range) return `${range[1]}-${range[2]}g`;
  const single = lower.match(/\b(2[89]\d|3[0-8]\d)(?:\.\d)?\s*g(?:r|rams?)?\b/);
  if (single) return `${single[1]}g`;
  return '';
}

function isExcludedVariantTitle(variantTitle) {
  if (!variantTitle) return false;
  const v = foldAccents(variantTitle).toLowerCase();
  return /\b(overgrips?\s+only|add\s+overgrip|bag\s+only|balls?\s+only|protector\s+only|stringing\s+only|gift\s+wrap|used|demo|tester|b[\s-]*stock|defect)\b/.test(v);
}

function isPlaceholderPrice(priceNative, priceUsd) {
  if (!Number.isFinite(priceNative) || priceNative <= 0) return true;
  if (Math.abs(priceNative - 999) < 0.02 || Math.abs(priceNative - 999.99) < 0.02 || priceNative >= 9999) return true;
  if (!Number.isFinite(priceUsd) || priceUsd >= 850) return true;
  return false;
}

function filterCorruptedIntraListingVariants(variants) {
  const inStock = variants.filter((v) => v.available && v.priceNative > 0);
  if (inStock.length < 2) return variants;
  const sortedPrices = inStock.map((v) => v.priceNative).sort((a, b) => a - b);
  const minP = sortedPrices[0];
  const maxP = sortedPrices[sortedPrices.length - 1];
  if (minP <= 0 || maxP / minP <= 3.2) return variants;
  const mid = Math.floor(sortedPrices.length / 2);
  const median = sortedPrices.length % 2 === 1
    ? sortedPrices[mid]
    : (sortedPrices[mid - 1] + sortedPrices[mid]) / 2;
  const lo = 0.42 * median;
  const hi = 2.1 * median;
  const cleaned = variants.filter((v) => v.priceNative >= lo && v.priceNative <= hi);
  return cleaned.length > 0 ? cleaned : variants;
}

export function formatVariantSpec(dim1, dim2, dim3) {
  return [dim1, dim2, dim3].filter(Boolean).join(' · ');
}

function scoreStandardVariant(v, category) {
  let score = 0;
  if (category === 'padel-shoes') {
    const mEu = v.dim1?.match(/^EU\s+(\d+(?:\.\d+)?)/);
    const mUs = v.dim1?.match(/^US\s+(\d+(?:\.\d+)?)/);
    const mUk = v.dim1?.match(/^UK\s+(\d+(?:\.\d+)?)/);
    if (mEu) {
      const n = parseFloat(mEu[1]);
      if (n >= 40 && n <= 45) score += 6;
      else if (n >= 37.5 && n <= 46) score += 3;
    } else if (mUs) {
      const n = parseFloat(mUs[1]);
      if (n >= 8 && n <= 11.5) score += 6;
    } else if (mUk) {
      const n = parseFloat(mUk[1]);
      if (n >= 7 && n <= 10.5) score += 6;
    }
  } else if (v.dim1) {
    const wm = v.dim1.match(/(\d{3})/);
    if (wm) {
      const g = Number(wm[1]);
      if (g >= 355 && g <= 370) score += 5;
    }
  }
  return score;
}

export function sortShoeSizes(list) {
  const rank = (s) => {
    if (s.startsWith('EU ')) return parseFloat(s.slice(3).replace(' 1/3', '.33').replace(' 2/3', '.67')) || 0;
    if (s.startsWith('US ')) return 100 + (parseFloat(s.slice(3)) || 0);
    if (s.startsWith('UK ')) return 200 + (parseFloat(s.slice(3)) || 0);
    return 900;
  };
  return [...list].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

function extractVariantDims(v, raw, category, store) {
  const opts = [v.option1, v.option2, v.option3];
  const optDefs = Array.isArray(raw.options) ? raw.options : [];
  const fullVarText = [v.title, v.option1, v.option2, v.option3].filter(Boolean).join(' / ');

  if (category === 'padel-shoes') {
    let shoeSize = '';
    let color = '';
    for (const def of optDefs) {
      const idx = Number(def.position || 1) - 1;
      const val = opts[idx];
      if (!val) continue;
      const n = foldAccents(def.name || '').toLowerCase();
      if (!shoeSize && /\b(size|talla|pointure|maat|grosse|storlek|taglia|numero)\b/.test(n)) {
        shoeSize = parsePadelShoeSize(val, store.country, true);
      } else if (!color && /\b(colou?r|couleur|kleur|farbe|farg)\b/.test(n)) {
        color = parseShoeColor(val, true);
      }
    }
    if (!shoeSize) shoeSize = parsePadelShoeSize(fullVarText, store.country, false);
    if (!color) color = parseShoeColor(raw.title || '', false);
    return [shoeSize, color, ''];
  }

  let weight = '';
  for (const def of optDefs) {
    const idx = Number(def.position || 1) - 1;
    const val = opts[idx];
    if (!val) continue;
    const n = foldAccents(def.name || '').toLowerCase();
    if (!weight && /\b(weight|peso|poids|gewicht|vikt)\b/.test(n)) {
      weight = parseRacketVariantWeight(val);
    }
  }
  if (!weight) weight = parseRacketVariantWeight(fullVarText);
  return [weight, '', ''];
}

/**
 * Normalizes all store payloads into merged PalaScout catalog products.
 */
export function normalizeCatalog({ storePayloads, stores, ratesData }) {
  const storeMap = new Map((stores || []).map((s) => [s.id, s]));
  const normalizedListings = [];
  const storeGearCounts = new Map();

  for (const payload of storePayloads || []) {
    const store = storeMap.get(payload.storeId);
    if (!store || store.enabled === false) continue;
    const isSkippedHandle = compileSkipMatcher(store.skipHandles);

    let storeGearTotal = 0;
    let storeInStockTotal = 0;

    for (const rawInput of payload.products || []) {
      if (!rawInput || !rawInput.handle || isSkippedHandle(rawInput.handle)) continue;
      const reconciledTitle = reconcileHandleAndTitle(rawInput.title, rawInput.handle);
      if (!reconciledTitle) continue;
      const raw = reconciledTitle !== rawInput.title ? { ...rawInput, title: reconciledTitle } : rawInput;

      const excl = checkPadelExclusion(raw);
      if (excl.excluded) continue;

      const brand = detectBrand(raw, store);
      const category = detectCategory(raw, brand, store);
      if (!category) continue;

      const categoryFloorUsd = CATEGORY_FLOORS_USD[category] || 38;
      const modelTokens = extractModelSignature(raw.title, brand, category, raw.handle, raw.tags);
      const primaryImage = raw.images?.[0]?.src || null;

      const imageByVariantId = new Map();
      for (const img of raw.images || []) {
        for (const vid of img.variant_ids || []) {
          if (img.src) imageByVariantId.set(vid, img.src);
        }
      }

      const rawVariants = [];
      for (const v of raw.variants || []) {
        if (isExcludedVariantTitle(v.title)) continue;
        const priceNative = Number(v.price);
        if (!Number.isFinite(priceNative) || priceNative <= 0) continue;

        let priceUsd;
        try {
          priceUsd = convertCurrency(priceNative, store.currency, 'USD', ratesData);
        } catch {
          continue;
        }
        if (isPlaceholderPrice(priceNative, priceUsd)) continue;
        if (priceUsd < categoryFloorUsd || priceUsd > MAX_VARIANT_PRICE_USD) continue;

        const compareNativeRaw = v.compare_at_price != null ? Number(v.compare_at_price) : null;
        const compareNative = Number.isFinite(compareNativeRaw) && compareNativeRaw > priceNative && !isPlaceholderPrice(compareNativeRaw, priceUsd)
          ? compareNativeRaw
          : null;

        const [dim1, dim2, dim3] = extractVariantDims(v, raw, category, store);
        const varImage = v.image_src || (v.id != null ? imageByVariantId.get(v.id) : null) || primaryImage;
        const varUrl = buildStoreVariantUrl(store, raw.handle, v.id != null ? v.id : null);

        rawVariants.push({
          id: v.id != null ? String(v.id) : '',
          available: Boolean(v.available),
          priceNative: Math.round(priceNative * 100) / 100,
          priceUsd: roundUsd(priceUsd),
          compareNative: compareNative ? Math.round(compareNative * 100) / 100 : null,
          dim1,
          dim2,
          dim3,
          specLabel: formatVariantSpec(dim1, dim2, dim3),
          url: varUrl,
          image: varImage
        });
      }

      const validVariants = filterCorruptedIntraListingVariants(rawVariants);
      if (validVariants.length === 0) continue;

      storeGearTotal++;
      if (validVariants.some((vv) => vv.available)) storeInStockTotal++;

      normalizedListings.push({
        store,
        handle: raw.handle,
        rawTitle: raw.title,
        bodyText: raw.body_text || '',
        brand,
        category,
        modelTokens,
        primaryImage,
        variants: validVariants
      });
    }

    storeGearCounts.set(store.id, {
      gearProductCount: storeGearTotal,
      inStockGearCount: storeInStockTotal
    });
  }

  // Group identical models strictly by: brand | itemKind ('shoe' vs 'racket') | sorted modelTokens
  // Eliminates 100% of cross-category `-2` / `-3` duplicate `<h1>` splits on identical rackets!
  const RACKET_CATEGORY_TIE_ORDER = ['light-rackets', 'control-rackets', 'power-rackets', 'hybrid-rackets'];
  const groups = new Map();
  for (const item of normalizedListings) {
    const itemKind = item.category === 'padel-shoes' ? 'shoe' : 'racket';
    const mergeKey = `${item.brand.slug}|${itemKind}|${item.modelTokens.join('-')}`;
    if (!groups.has(mergeKey)) {
      groups.set(mergeKey, {
        mergeKey,
        itemKind,
        brandDef: item.brand,
        modelTokens: item.modelTokens,
        naturalTokens: item.modelTokens._natural || item.modelTokens,
        listings: [],
        rawTitles: []
      });
    }
    const g = groups.get(mergeKey);
    g.listings.push(item);
    g.rawTitles.push(item.rawTitle);
  }

  const catalogProducts = [];
  const usedSlugs = new Set();
  const usedTitles = new Set();

  for (const group of groups.values()) {
    const { itemKind, brandDef, modelTokens } = group;

    // Determine final category: 'padel-shoes' for shoes, majority vote (preferring in-stock offers, deterministic tie-breaker) for rackets
    let category = 'padel-shoes';
    if (itemKind === 'racket') {
      const inStockListings = group.listings.filter((l) => l.variants.some((v) => v.available));
      const votePool = inStockListings.length > 0 ? inStockListings : group.listings;
      const catVotes = new Map();
      for (const l of votePool) {
        catVotes.set(l.category, (catVotes.get(l.category) || 0) + 1);
      }
      category = [...catVotes.entries()].sort((a, b) => (
        b[1] - a[1] ||
        RACKET_CATEGORY_TIE_ORDER.indexOf(a[0]) - RACKET_CATEGORY_TIE_ORDER.indexOf(b[0])
      ))[0][0];
    }

    const byStoreHandle = new Map();
    let mainImage = null;

    const inStockSizesSet = new Set();
    const inStockColorsSet = new Set();
    const inStockWeightsSet = new Set();
    const inStockZonesSet = new Set();

    for (const listing of group.listings) {
      if (!mainImage && listing.primaryImage) mainImage = listing.primaryImage;
      const offerKey = `${listing.store.id}|${listing.handle}`;
      const defaultBrandName = listing.store.brand || STORE_DEFAULT_BRAND[listing.store.id];
      const merchantGroup = listing.store.merchantGroup
        || (listing.store.type === 'brand' && defaultBrandName ? `${slugify(defaultBrandName)}-official` : listing.store.id);
      const zone = listing.store.zone
        || (listing.store.country === 'CA' ? 'ca'
          : listing.store.country === 'US' ? 'us'
            : listing.store.country === 'GB' ? 'uk'
              : listing.store.country === 'AU' ? 'au'
                : 'eu');

      if (!byStoreHandle.has(offerKey)) {
        byStoreHandle.set(offerKey, {
          storeId: listing.store.id,
          handle: listing.handle,
          merchantGroup,
          storeName: listing.store.name,
          storeType: listing.store.type || 'retailer',
          domain: listing.store.domain,
          country: listing.store.country,
          zone,
          currency: listing.store.currency,
          variants: []
        });
      }
      const acc = byStoreHandle.get(offerKey);
      for (const v of listing.variants) {
        acc.variants.push(v);
        if (!mainImage && v.image) mainImage = v.image;
        if (v.available) {
          inStockZonesSet.add(zone);
          if (category === 'padel-shoes') {
            if (v.dim1) inStockSizesSet.add(v.dim1);
            if (v.dim2) inStockColorsSet.add(v.dim2);
          } else if (v.dim1) {
            inStockWeightsSet.add(v.dim1);
          }
        }
      }
    }

    if (byStoreHandle.size === 0) continue;

    const offers = [];
    for (const acc of byStoreHandle.values()) {
      const inStockVars = acc.variants.filter((v) => v.available);
      const activePool = inStockVars.length > 0 ? [...inStockVars] : [...acc.variants];

      activePool.sort((a, b) => (
        a.priceUsd - b.priceUsd ||
        a.priceNative - b.priceNative ||
        scoreStandardVariant(b, category) - scoreStandardVariant(a, category)
      ));

      const bestVar = activePool[0];
      const minPriceNative = Math.round(bestVar.priceNative * 100) / 100;
      const maxPriceNative = Math.round(Math.max(...activePool.map((v) => v.priceNative)) * 100) / 100;
      const minOfferUsd = roundUsd(bestVar.priceUsd);
      const maxOfferUsd = roundUsd(Math.max(...activePool.map((v) => v.priceUsd)));

      let bestCompareNative = null;
      let retailSalePct = 0;
      if (bestVar.compareNative && bestVar.compareNative > bestVar.priceNative) {
        bestCompareNative = bestVar.compareNative;
        const pct = Math.round(((bestVar.compareNative - bestVar.priceNative) / bestVar.compareNative) * 100);
        if (pct >= 5 && pct <= 80) retailSalePct = pct;
      }

      const bestPriceSpecs = [];
      const otherSpecs = [];
      if (inStockVars.length > 0) {
        const sortedInStock = [...inStockVars].sort((a, b) => (
          a.priceUsd - b.priceUsd ||
          scoreStandardVariant(b, category) - scoreStandardVariant(a, category)
        ));
        for (const v of sortedInStock) {
          const lbl = v.specLabel || 'In stock';
          if (Math.abs(v.priceNative - minPriceNative) <= 0.02) {
            if (!bestPriceSpecs.includes(lbl)) bestPriceSpecs.push(lbl);
          } else if (!bestPriceSpecs.includes(lbl) && !otherSpecs.includes(lbl)) {
            otherSpecs.push(lbl);
          }
        }
      }

      const compactVariants = [];
      const seenSpecIdx = new Map();
      const sortedForTuples = [...inStockVars].sort((a, b) => (
        a.priceUsd - b.priceUsd ||
        scoreStandardVariant(b, category) - scoreStandardVariant(a, category)
      ));
      for (const v of sortedForTuples) {
        const sk = `${v.dim1}|${v.dim2}|${v.dim3}`;
        if (!seenSpecIdx.has(sk)) {
          seenSpecIdx.set(sk, compactVariants.length);
          compactVariants.push([
            v.dim1 || '',
            v.dim2 || '',
            v.dim3 || '',
            v.priceNative,
            v.priceUsd,
            v.id,
            v.url
          ]);
        }
      }

      const hasOfferSpread = inStockVars.length > 0 && maxPriceNative > minPriceNative + 0.02;
      const offerOneSizeDeal = category === 'padel-shoes' && inStockVars.length > 0 && bestPriceSpecs.length === 1 && bestPriceSpecs[0] !== 'In stock' && (hasOfferSpread || compactVariants.length === 1);

      offers.push({
        storeId: acc.storeId,
        handle: acc.handle,
        merchantGroup: acc.merchantGroup,
        storeName: acc.storeName,
        storeType: acc.storeType,
        domain: acc.domain,
        country: acc.country,
        zone: acc.zone,
        currency: acc.currency,
        inStock: inStockVars.length > 0,
        minPriceNative,
        maxPriceNative,
        minPriceUsd: minOfferUsd,
        maxPriceUsd: maxOfferUsd,
        compareNative: bestCompareNative,
        retailSalePct,
        bestVariantId: bestVar.id,
        url: bestVar.url,
        bestPriceSpecs,
        otherSpecs,
        oneSizeDeal: offerOneSizeDeal,
        variants: compactVariants
      });
    }

    // Sort offers strictly to the exact cent AFTER final rounding of minPriceUsd
    offers.sort((a, b) => (
      Number(b.inStock) - Number(a.inStock) ||
      a.minPriceUsd - b.minPriceUsd ||
      a.storeName.localeCompare(b.storeName)
    ));

    const inStockOffers = offers.filter((o) => o.inStock);
    const inStockStoreCount = new Set(inStockOffers.map((o) => o.storeId)).size;
    const inStockMerchantGroupCount = new Set(inStockOffers.map((o) => o.merchantGroup || o.storeId)).size;
    const totalStoreCount = new Set(offers.map((o) => o.storeId)).size;
    const isCompared = inStockMerchantGroupCount >= 2;

    const pricePool = inStockOffers.length > 0 ? inStockOffers : offers;
    const minPriceUsd = Math.min(...pricePool.map((o) => o.minPriceUsd));
    const maxPriceUsd = Math.max(...pricePool.map((o) => o.maxPriceUsd ?? o.minPriceUsd));
    const bestOffer = pricePool[0];

    let maxSameSpecSavingPct = 0;
    let sameSpecSavingDetail = null;
    const specBuckets = new Map();
    for (const o of inStockOffers) {
      for (const tup of o.variants) {
        const specKey = tup[0] || '';
        if (!specKey) continue;
        if (!specBuckets.has(specKey)) specBuckets.set(specKey, []);
        specBuckets.get(specKey).push({
          storeId: o.storeId,
          merchantGroup: o.merchantGroup || o.storeId,
          usd: tup[4]
        });
      }
    }
    for (const [specKey, entries] of specBuckets.entries()) {
      const mGroups = new Set(entries.map((e) => e.merchantGroup)).size;
      if (mGroups >= 2) {
        const low = Math.min(...entries.map((e) => e.usd));
        const high = Math.max(...entries.map((e) => e.usd));
        if (high > low && low > 0) {
          const pct = Math.round(((high - low) / high) * 100);
          if (pct >= 4 && pct <= 80 && pct > maxSameSpecSavingPct) {
            maxSameSpecSavingPct = pct;
            sameSpecSavingDetail = { specLabel: specKey, lowUsd: low, highUsd: high };
          }
        }
      }
    }
    if (maxSameSpecSavingPct === 0 && isCompared && !bestOffer.oneSizeDeal) {
      const low = Math.min(...inStockOffers.map((o) => o.minPriceUsd));
      const high = Math.max(...inStockOffers.map((o) => o.minPriceUsd));
      if (high > low && low > 0) {
        const pct = Math.round(((high - low) / high) * 100);
        if (pct >= 4 && pct <= 80) {
          maxSameSpecSavingPct = pct;
          sameSpecSavingDetail = { specLabel: 'Same Model', lowUsd: low, highUsd: high };
        }
      }
    }

    const maxRetailSalePct = inStockOffers.reduce((acc, o) => Math.max(acc, o.retailSalePct || 0), 0);

    const bestBodyText = group.listings
      .map((l) => l.bodyText)
      .filter((t) => t && t.length > 40)
      .sort((a, b) => b.length - a.length)[0] || '';

    let title = buildDisplayModelName(brandDef, modelTokens, category, group.rawTitles);
    if (usedTitles.has(title.toLowerCase())) {
      // Fallback to explicit canonical token sequence so two distinct mergeKeys NEVER share an identical <h1>
      title = buildDisplayModelName(brandDef, modelTokens, category, []);
    }
    usedTitles.add(title.toLowerCase());
    const combinedTitlesNorm = foldAccents(group.rawTitles.join(' | ')).toLowerCase();
    const bodyNorm = foldAccents(bestBodyText).toLowerCase();

    const attrs = extractPadelAttributes(category, modelTokens, combinedTitlesNorm, bodyNorm);
    const isJunior = modelTokens.includes('junior') || detectIsJunior(combinedTitlesNorm);
    const proPlayer = detectProPlayer(group.rawTitles.join(' | '), bestBodyText);
    const weightObj = category !== 'padel-shoes' ? detectWeightInfo(combinedTitlesNorm, bodyNorm) : null;
    const weightGrams = weightObj ? weightObj.label : (category === 'light-rackets' && !isJunior ? '< 355g' : null);

    const catSlugSuffix = category === 'padel-shoes' ? 'padel-shoes' : 'padel-racket';
    const slugTokens = group.naturalTokens || modelTokens;
    let baseSlug = slugify(
      `${brandDef.slug !== 'other' ? brandDef.name : ''}-${slugTokens.join('-')}-${catSlugSuffix}`
    );
    if (!baseSlug) baseSlug = slugify(title);
    let slug = baseSlug;
    let suffix = 2;
    while (usedSlugs.has(slug)) {
      slug = `${baseSlug}-${suffix++}`;
    }
    usedSlugs.add(slug);

    const inStockSizes = sortShoeSizes(Array.from(inStockSizesSet));
    const inStockColors = Array.from(inStockColorsSet).sort();
    const inStockWeights = Array.from(inStockWeightsSet).sort();
    const inStockZones = ['us', 'ca', 'uk', 'eu', 'au'].filter((z) => inStockZonesSet.has(z));

    const specOffers = {};
    const recordSpecOffer = (specKey, predFn) => {
      const hits = [];
      for (const o of inStockOffers) {
        const matchingTuples = o.variants.filter(predFn);
        if (matchingTuples.length > 0) {
          const cheapest = matchingTuples[0];
          hits.push({
            storeId: o.storeId,
            storeName: o.storeName,
            merchantGroup: o.merchantGroup || o.storeId,
            currency: o.currency,
            minPriceNative: cheapest[3],
            minPriceUsd: cheapest[4],
            url: cheapest[6]
          });
        }
      }
      if (hits.length > 0) {
        hits.sort((a, b) => a.minPriceUsd - b.minPriceUsd || a.storeName.localeCompare(b.storeName));
        specOffers[specKey] = {
          minPriceUsd: hits[0].minPriceUsd,
          minPriceNative: hits[0].minPriceNative,
          currency: hits[0].currency,
          storeId: hits[0].storeId,
          storeName: hits[0].storeName,
          url: hits[0].url,
          inStockStoreCount: new Set(hits.map((h) => h.storeId)).size,
          inStockMerchantGroupCount: new Set(hits.map((h) => h.merchantGroup)).size
        };
      }
    };

    for (const sz of inStockSizes) recordSpecOffer(`size:${sz}`, (v) => v[0] === sz);
    for (const col of inStockColors) recordSpecOffer(`color:${col}`, (v) => v[1] === col);
    for (const wt of inStockWeights) recordSpecOffer(`weight:${wt}`, (v) => v[0] === wt);

    const totalDistinctInStockSpecs = new Set(
      inStockOffers.flatMap((o) => o.variants.map((v) => `${v[0]}|${v[1]}`))
    ).size;
    const bestPriceSpecs = inStockOffers.length > 0 ? bestOffer.bestPriceSpecs : [];
    const oneSizeDeal = category === 'padel-shoes' && inStockOffers.length > 0 && bestPriceSpecs.length === 1 && bestPriceSpecs[0] !== 'In stock' && (
      bestOffer.oneSizeDeal || totalDistinctInStockSpecs > 1
    );

    catalogProducts.push({
      slug,
      mergeKey: group.mergeKey,
      title,
      brand: brandDef.name,
      brandSlug: brandDef.slug,
      category,
      isJunior,
      proPlayer,
      racketShape: attrs.racketShape,
      carbonFace: attrs.carbonFace,
      coreFeel: attrs.coreFeel,
      seasonYear: attrs.seasonYear,
      weightGrams,
      soleType: attrs.soleType,
      shoeGender: attrs.shoeGender,
      image: mainImage,
      inStockSizes,
      inStockColors,
      inStockWeights,
      inStockZones,
      bestPriceSpecs,
      oneSizeDeal,
      specOffers,
      inStock: inStockStoreCount > 0,
      isCompared,
      inStockStoreCount,
      inStockMerchantGroupCount,
      totalStoreCount,
      minPriceUsd,
      maxPriceUsd,
      bestOffer: {
        storeId: bestOffer.storeId,
        handle: bestOffer.handle,
        storeName: bestOffer.storeName,
        zone: bestOffer.zone,
        country: bestOffer.country,
        currency: bestOffer.currency,
        priceNative: bestOffer.minPriceNative,
        maxPriceNative: bestOffer.maxPriceNative ?? bestOffer.minPriceNative,
        priceUsd: bestOffer.minPriceUsd,
        variantId: bestOffer.bestVariantId,
        url: bestOffer.url
      },
      maxSameSpecSavingPct,
      sameSpecSavingDetail,
      maxRetailSalePct,
      descriptionSnippet: bestBodyText.replace(/\u2014/g, '-').slice(0, 360),
      offers,
      distinctRawTitles: Array.from(new Set(group.rawTitles))
    });
  }

  catalogProducts.sort((a, b) => {
    if (a.isCompared !== b.isCompared) return a.isCompared ? -1 : 1;
    if (b.inStockMerchantGroupCount !== a.inStockMerchantGroupCount) return b.inStockMerchantGroupCount - a.inStockMerchantGroupCount;
    if (b.inStockStoreCount !== a.inStockStoreCount) return b.inStockStoreCount - a.inStockStoreCount;
    if (b.maxSameSpecSavingPct !== a.maxSameSpecSavingPct) return b.maxSameSpecSavingPct - a.maxSameSpecSavingPct;
    return a.title.localeCompare(b.title);
  });

  const overlapReport = buildStoreOverlapReport(stores, catalogProducts, storeGearCounts);
  const mergeAudit = buildMergeAudit(catalogProducts);
  const cleanProducts = catalogProducts.map(({ distinctRawTitles, mergeKey, ...rest }) => rest);

  const totalOffers = cleanProducts.reduce((sum, p) => sum + p.offers.length, 0);
  const comparedProducts = cleanProducts.filter((p) => p.isCompared).length;
  const inStockProducts = cleanProducts.filter((p) => p.inStock).length;
  const activeStores = overlapReport.stores.filter((s) => s.inStockGear > 0).length;

  return {
    catalog: {
      generatedAt: new Date().toISOString(),
      ratesDate: ratesData?.date || null,
      stats: {
        totalProducts: cleanProducts.length,
        comparedProducts,
        inStockProducts,
        totalOffers,
        activeStores,
        totalStores: (stores || []).filter((s) => s.enabled !== false).length
      },
      products: cleanProducts
    },
    overlapReport,
    mergeAudit,
    storeGearCounts
  };
}

function buildStoreOverlapReport(stores, catalogProducts, storeGearCounts) {
  const perStore = new Map();
  for (const s of stores || []) {
    if (s.enabled === false) continue;
    const counts = storeGearCounts.get(s.id) || { gearProductCount: 0, inStockGearCount: 0 };
    perStore.set(s.id, {
      storeId: s.id,
      name: s.name,
      domain: s.domain,
      country: s.country,
      zone: s.zone || '',
      currency: s.currency,
      type: s.type,
      merchantGroup: s.merchantGroup || s.id,
      totalGear: counts.gearProductCount,
      inStockGear: counts.inStockGearCount,
      participatesInComparisons: 0,
      uniqueComparisonsEnabled: 0,
      bestPriceCount: 0
    });
  }

  let totalComparedProducts = 0;
  for (const p of catalogProducts) {
    if (!p.isCompared) continue;
    totalComparedProducts++;
    const inStockOffers = p.offers.filter((o) => o.inStock);
    const lowestUsd = inStockOffers[0].minPriceUsd;

    const seenStoresOnProd = new Set();
    const bestStoresOnProd = new Set();
    for (const offer of inStockOffers) {
      seenStoresOnProd.add(offer.storeId);
      if (Math.abs(offer.minPriceUsd - lowestUsd) < 0.015) {
        bestStoresOnProd.add(offer.storeId);
      }
    }

    for (const storeId of seenStoresOnProd) {
      const entry = perStore.get(storeId);
      if (!entry) continue;
      entry.participatesInComparisons++;
      if (p.inStockMerchantGroupCount === 2) {
        entry.uniqueComparisonsEnabled++;
      }
      if (bestStoresOnProd.has(storeId)) {
        entry.bestPriceCount++;
      }
    }
  }

  const list = Array.from(perStore.values()).sort((a, b) => (
    b.participatesInComparisons - a.participatesInComparisons || b.bestPriceCount - a.bestPriceCount
  ));

  return {
    generatedAt: new Date().toISOString(),
    totalComparedProducts,
    stores: list
  };
}

function buildMergeAudit(catalogProducts) {
  const multiTitleMerges = catalogProducts
    .filter((p) => p.distinctRawTitles && p.distinctRawTitles.length >= 2)
    .slice(0, 200)
    .map((p) => ({
      slug: p.slug,
      title: p.title,
      brand: p.brand,
      category: p.category,
      seasonYear: p.seasonYear,
      inStockStoreCount: p.inStockStoreCount,
      priceRangeUsd: [p.minPriceUsd, p.maxPriceUsd],
      distinctRawTitles: p.distinctRawTitles
    }));

  const byBucket = new Map();
  for (const p of catalogProducts) {
    const key = `${p.brandSlug}|${p.category}`;
    if (!byBucket.has(key)) byBucket.set(key, []);
    byBucket.get(key).push(p);
  }

  const nearDuplicates = [];
  for (const items of byBucket.values()) {
    if (items.length < 2 || items.length > 150) continue;
    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      const tokA = new Set(slugify(a.title).split('-').filter((t) => t.length > 1));
      for (let j = i + 1; j < items.length; j++) {
        const b = items[j];
        const tokB = new Set(slugify(b.title).split('-').filter((t) => t.length > 1));
        let inter = 0;
        for (const t of tokA) {
          if (tokB.has(t)) inter++;
        }
        const union = tokA.size + tokB.size - inter;
        const jaccard = union > 0 ? inter / union : 0;
        if (jaccard >= 0.72) {
          nearDuplicates.push({
            slugA: a.slug,
            titleA: a.title,
            slugB: b.slug,
            titleB: b.title,
            similarity: Math.round(jaccard * 100) / 100
          });
        }
      }
    }
  }

  nearDuplicates.sort((a, b) => b.similarity - a.similarity);

  return {
    generatedAt: new Date().toISOString(),
    multiTitleMerges,
    nearDuplicates: nearDuplicates.slice(0, 200)
  };
}
