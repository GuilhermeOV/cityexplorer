// Interpretador por REGRAS (plano B da busca em linguagem natural).
//
// Usado quando não há chave da API do modelo de linguagem, quando a internet
// cai ou quando o modelo falha. Procura palavras-chave no texto e preenche a
// mesma lista fechada de filtros que o LLM preencheria. É bem menos esperto
// que o LLM (não entende frases fora do vocabulário abaixo), mas garante que
// o sistema nunca fica sem busca. Também serve de "linha de base" na
// avaliação: comparamos a taxa de acerto do LLM com a deste interpretador.

// Remove acentos e põe em minúsculas: "Cafés" -> "cafes".
export const normalizar = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Palavra (ou começo de palavra) -> categoria. A ordem importa: a primeira que casar vence.
const CATEGORIAS = [
  [/\b(balada|baladas|boate|boates|casa noturna|danceteria|night|festa)/, 'Balada'],
  [/\b(pizza|pizzaria)/, 'Pizzaria'],
  [/\b(sorvete|sorveteria|gelato|acai)/, 'Sorveteria'],
  [/\b(lanche|lanchonete|hamburguer|burger|sanduiche|pastel)/, 'Lanchonete'],
  [/\b(cafe|cafeteria|cafezinho|capuccino|expresso)/, 'Cafeteria'],
  [/\b(restaurante|almoc|jantar|comida|self.?service|prato)/, 'Restaurante'],
  [/\b(bar\b|bares|barzinho|boteco|buteco|choperia|chopp?|cerveja|drink)/, 'Bar'],
];

const ATRIBUTOS = [
  [/\b(pets?\b|cachorro|cao|caes|cachorrinho|animal|animais|bicho)/, 'pet_friendly'],
  [/\b(wi.?fi|internet|trabalhar|notebook|home.?office)/, 'wifi'],
  [/(ao ar livre|area externa|varanda|mesa na calcada|terraco|quintal|aberto ao ar)/, 'area_externa'],
  [/\b(acessivel|acessibilidade|cadeirante|cadeira de rodas|rampa)/, 'acessivel'],
];

const PONTOS = [
  [/\b(praca|pracinha)/, 'praca'],
  [/\b(parque|bosque)/, 'parque'],
  [/\b(museu)/, 'museu'],
  [/\b(igreja|catedral|santuario)/, 'igreja'],
  [/\b(monumento)/, 'monumento'],
];

// Termos livres conhecidos (o que o lugar serve/oferece). O texto do pedido
// é comparado sem acento; o termo guardado é o usado na busca.
const TERMOS = [
  [/chopp? de vinho|chope de vinho/, 'chopp de vinho'], [/\bchopp?\b|\bchope\b/, 'chopp'],
  [/cerveja artesanal/, 'cerveja artesanal'], [/musica ao vivo|som ao vivo|banda/, 'musica ao vivo'],
  [/karaok/, 'karaoke'], [/happy hour/, 'happy hour'], [/sinuca|bilhar/, 'sinuca'],
  [/rodizio/, 'rodizio'], [/sushi|japones/, 'sushi'], [/hamburguer artesanal|burger artesanal/, 'hamburguer artesanal'],
  [/drinks?\b|coquetel/, 'drinks'], [/\bvinhos?\b/, 'vinho'], [/espaco kids|brinquedoteca/, 'espaco kids'],
  [/telao|jogo do|futebol/, 'telao'], [/vegano|vegetariano/, 'vegetariano'], [/self.?service/, 'self-service'],
];

const DIAS = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };

// Data/hora em Brasília (UTC-3, sem horário de verão desde 2019) no formato ISO.
function isoBrasilia(diasAFrente, hora, minuto, agora) {
  const local = new Date(agora.getTime() - 3 * 3600e3);            // "relógio" de Brasília
  local.setUTCDate(local.getUTCDate() + diasAFrente);
  const p = (n) => String(n).padStart(2, '0');
  return `${local.getUTCFullYear()}-${p(local.getUTCMonth() + 1)}-${p(local.getUTCDate())}T${p(hora)}:${p(minuto)}:00-03:00`;
}

function interpretarQuando(t, agora) {
  const diaHoje = new Date(agora.getTime() - 3 * 3600e3).getUTCDay();
  let dias = null;
  if (/\bamanha\b/.test(t)) dias = 1;
  else if (/\b(hoje|hj)\b/.test(t)) dias = 0;
  for (const [nome, n] of Object.entries(DIAS)) {
    if (new RegExp(`\\b${nome}`).test(t)) dias = (n - diaHoje + 7) % 7;
  }

  let hora = null, minuto = 0;
  const h = t.match(/\b(\d{1,2})\s*(?:h|horas?|:)\s*(\d{2})?\b/);
  if (h && Number(h[1]) <= 23) { hora = Number(h[1]); minuto = h[2] ? Number(h[2]) : 0; }
  else if (/\b(de manha|cedo|cafe da manha)\b/.test(t)) hora = 9;
  else if (/\b(almoco|meio.?dia)\b/.test(t)) hora = 12;
  else if (/\b(a tarde|de tarde|tardinha)\b/.test(t)) hora = 15;
  else if (/\b(a noite|de noite|noitinha|hoje a noite)\b/.test(t)) hora = 20;
  else if (/\b(madrugada)\b/.test(t)) hora = 1;

  if (dias === null && hora === null) return /\b(aberto|aberta|abertos|abertas|agora|funcionando)\b/.test(t) ? 'agora' : undefined;
  if (hora === null) hora = 20;                       // "no sábado" sem hora: assume à noite
  if (dias === null) {                                // "às 21h" sem dia: hoje, ou amanhã se já passou
    const horaAgora = new Date(agora.getTime() - 3 * 3600e3).getUTCHours();
    dias = hora < horaAgora ? 1 : 0;
  }
  return isoBrasilia(dias, hora, minuto, agora);
}

function interpretarRaio(t) {
  const km = t.match(/(\d+(?:[.,]\d+)?)\s*(km|quilometro)/);
  if (km) return Math.round(Number(km[1].replace(',', '.')) * 1000);
  const m = t.match(/(\d+)\s*(m|metros)\b/);
  if (m) return Number(m[1]);
  if (/\b(pertinho|bem perto|do lado|a pe)\b/.test(t)) return 1000;
  return undefined;
}

/**
 * @param {string} texto  pedido do usuário
 * @param {string[]} categoriasValidas  categorias que existem no banco
 * @param {Date} agora  momento de referência (permite testar "hoje", "sábado"...)
 * @returns {object} filtros no mesmo formato aceito por validarBusca
 */
export function interpretarPorRegras(texto, categoriasValidas, agora = new Date()) {
  const t = normalizar(texto);
  const f = {};

  for (const [re, cat] of CATEGORIAS) {
    if (re.test(t) && categoriasValidas.includes(cat)) { f.categoria = cat; break; }
  }
  for (const [re, campo] of ATRIBUTOS) if (re.test(t)) f[campo] = true;
  for (const [re, tipo] of PONTOS) if (re.test(t)) { f.perto_de = tipo; break; }

  const raio = interpretarRaio(t);
  if (raio !== undefined) f.raio = Math.min(Math.max(raio, 100), 20000);

  if (/\b(barato|barata|baratinho|em conta|economico|sem gastar muito)\b/.test(t)) f.preco_max = 2;

  const termos = [];
  for (const [re, termo] of TERMOS) if (re.test(t) && !termos.some((x) => x.includes(termo))) termos.push(termo);
  if (termos.length) f.termos = termos.slice(0, 5);

  // "abertos hoje" sem hora: aberto ou ainda abre hoje
  if (/\b(aberto|aberta|abertos|abertas|funcionando|funcione|abre)\b.*\bhoje\b|\bhoje\b.*\b(aberto|aberta|abertos|abertas|funcionando)\b/.test(t)
      && !/\b\d{1,2}\s*(h|:)|a noite|de manha|a tarde/.test(t)) {
    f.aberto_hoje = true;
    return f;
  }
  const quando = interpretarQuando(t, agora);
  if (quando) f.aberto = quando;

  return f;
}
