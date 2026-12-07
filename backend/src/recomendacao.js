// Motor de recomendação HÍBRIDO PONDERADO (Etapa 5).
//
// Para cada estabelecimento perto do usuário, calcula quatro notas de 0 a 1
// e soma com pesos:
//
//   C  conteúdo       o lugar se parece com o que o usuário gosta?
//                     (categoria, pet, área externa, Wi-Fi, acessível, preço)
//   K  colaborativo   pessoas com gosto parecido curtiram este lugar?
//   Q  qualidade      nota média (com "média bayesiana") e popularidade
//   D  contexto       distância e se está aberto agora
//
// Cold start: os pesos mudam conforme o histórico do usuário. Sem histórico,
// o colaborativo pesa 0 e o conteúdo vem só das preferências do cadastro
// (como em Chalkiadakis et al., 2023). Com 10 ou mais interações, o
// colaborativo atinge seu peso máximo (abordagem híbrida de Ricci et al.).
// A ideia de dar importância diferente a cada item (qualidade Q) vem de
// Alshamlan et al. (2023).
import { query } from './db.js';

// Quanto cada ação "vale" como sinal de interesse.
export const PESO_ACAO = { visualizou: 0.5, salvou: 2, curtiu: 2, visitou: 3 };
const NOTA_NEUTRA = 2.5;          // nota 5 vira +2,5; nota 1 vira -1,5
const HISTORICO_COMPLETO = 10;    // interações para o colaborativo pesar o máximo

export function pesos(nInteracoes) {
  const a = Math.min(nInteracoes / HISTORICO_COMPLETO, 1);   // 0 = usuário novo, 1 = experiente
  return { C: 0.55 - 0.15 * a, K: 0.25 * a, Q: 0.15, D: 0.30 - 0.10 * a };
}

// ---------- vetores e similaridade ----------
function vetorDoItem(e) {
  // A categoria pesa o dobro dos atributos: um café com Wi-Fi não deve
  // parecer "igual" a um bar com Wi-Fi para quem gosta de cafés.
  const v = { [`cat:${e.categoria_id}`]: 2 };
  if (e.pet_friendly) v.pet = 1;
  if (e.area_externa) v.externa = 1;
  if (e.wifi) v.wifi = 1;
  if (e.acessivel) v.acessivel = 1;
  if (e.faixa_preco) v[`preco:${e.faixa_preco}`] = 1;
  // especialidades (ex.: "chopp", "musica ao vivo"): cada uma é uma dimensão
  for (const t of (e.tags ?? []).slice(0, 12)) v[`tag:${t}`] = 1;
  return v;
}

const semAcento = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const DECAIMENTO_DIAS = 30;       // peso = exp(-dias/30): 30 dias atrás pesa ~37%; metade em ~21 dias

// Aprendizado pelas buscas: o que o usuário pesquisou nos últimos 90 dias
// vira interesse no perfil (categoria, termos e atributos), com peso que
// cai com o tempo (decaimento exponencial).
async function interessesPelasBuscas(usuarioId) {
  const { rows } = await query(
    `SELECT b.filtros, EXTRACT(EPOCH FROM (now() - b.criado_em)) / 86400 AS dias, c.id AS categoria_id
     FROM buscas b LEFT JOIN categorias c ON c.tipo = 'estabelecimento' AND c.nome = b.filtros->>'categoria'
     WHERE b.usuario_id = $1 AND b.criado_em > now() - interval '90 days'`, [usuarioId]);
  // termo que é o nome de uma categoria ("balada") conta como a categoria, não como tag
  const cats = await query("SELECT id, nome FROM categorias WHERE tipo = 'estabelecimento'");
  const catPorNome = new Map(cats.rows.map((c) => [semAcento(c.nome), c.id]));
  const v = {};
  const soma = (k, x) => { v[k] = (v[k] ?? 0) + x; };
  for (const b of rows) {
    const peso = Math.exp(-b.dias / DECAIMENTO_DIAS);
    const vistas = new Set();
    const somaCat = (id) => { if (!vistas.has(id)) { vistas.add(id); soma(`cat:${id}`, 1.5 * peso); } };
    if (b.categoria_id) somaCat(b.categoria_id);
    for (const t of b.filtros.termos ?? []) {
      const n = semAcento(t);
      if (catPorNome.has(n)) somaCat(catPorNome.get(n)); else soma(`tag:${n}`, 1.5 * peso);
    }
    if (b.filtros.pet_friendly) soma('pet', peso);
    if (b.filtros.area_externa) soma('externa', peso);
    if (b.filtros.wifi) soma('wifi', peso);
    if (b.filtros.acessivel) soma('acessivel', peso);
  }
  return { vetor: v, nBuscas: rows.length };
}

export function cosseno(a, b) {
  let prod = 0, na = 0, nb = 0;
  for (const k in a) { na += a[k] ** 2; if (k in b) prod += a[k] * b[k]; }
  for (const k in b) nb += b[k] ** 2;
  return na && nb ? prod / Math.sqrt(na * nb) : 0;
}

const limitar = (x) => Math.min(Math.max(x, 0), 1);

// r[usuario][item] = soma dos sinais (ações + avaliação) do usuário sobre o item
async function matrizDeSinais() {
  const { rows } = await query(
    `SELECT usuario_id::int AS u, estabelecimento_id::int AS i, tipo, NULL::int AS nota
       FROM interacoes WHERE estabelecimento_id IS NOT NULL
     UNION ALL
     SELECT usuario_id::int, estabelecimento_id::int, NULL, nota
       FROM avaliacoes WHERE estabelecimento_id IS NOT NULL`);
  const r = {};
  for (const x of rows) {
    r[x.u] ??= {};
    r[x.u][x.i] = (r[x.u][x.i] ?? 0) + (x.tipo ? PESO_ACAO[x.tipo] : x.nota - NOTA_NEUTRA);
  }
  return r;
}

/**
 * Recomenda estabelecimentos para um usuário.
 * @returns {Promise<{pesos: object, perfil: object, resultados: object[]}>}
 */
export async function recomendar({ usuarioId, lat, lon, raio = 5000, limite = 10 }) {
  const [cand, prefs, r] = await Promise.all([
    query(
      `SELECT e.id::int, e.nome, e.categoria_id, c.nome AS categoria, e.faixa_preco,
              e.pet_friendly, e.area_externa, e.wifi, e.acessivel, e.tags,
              ST_Y(e.localizacao::geometry) AS lat, ST_X(e.localizacao::geometry) AS lon,
              ST_Distance(e.localizacao, o.g)::int AS distancia_m,
              esta_aberto(e.id) AS aberto_agora, e.fonte,
              EXISTS (SELECT 1 FROM horarios_funcionamento h WHERE h.estabelecimento_id = e.id) AS horario_informado,
              (SELECT avg(nota)::float FROM avaliacoes a WHERE a.estabelecimento_id = e.id) AS nota_media,
              (SELECT count(*)::int FROM avaliacoes a WHERE a.estabelecimento_id = e.id) AS n_avaliacoes,
              (SELECT count(*)::int FROM interacoes i WHERE i.estabelecimento_id = e.id) AS n_interacoes
       FROM estabelecimentos e JOIN categorias c ON c.id = e.categoria_id,
            (SELECT ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography AS g) o
       WHERE e.ativo AND ST_DWithin(e.localizacao, o.g, $3)`, [lat, lon, raio]),
    query(`SELECT p.categoria_id, p.peso, c.nome FROM preferencias_usuario p
           JOIN categorias c ON c.id = p.categoria_id WHERE p.usuario_id = $1`, [usuarioId]),
    matrizDeSinais(),
  ]);
  const buscas = await interessesPelasBuscas(usuarioId);
  const itens = cand.rows;
  const meus = r[usuarioId] ?? {};
  const nInteracoes = Object.keys(meus).length;
  const w = pesos(nInteracoes);

  // ----- C: perfil de conteúdo = preferências do cadastro + itens com sinal -----
  const perfil = {};
  for (const p of prefs.rows) perfil[`cat:${p.categoria_id}`] = (perfil[`cat:${p.categoria_id}`] ?? 0) + p.peso;
  const porId = Object.fromEntries(itens.map((e) => [e.id, e]));
  // itens com sinal podem estar fora do raio; busca os atributos que faltarem
  const faltam = Object.keys(meus).map(Number).filter((id) => !porId[id]);
  if (faltam.length) {
    const { rows } = await query(
      `SELECT id::int, categoria_id, faixa_preco, pet_friendly, area_externa, wifi, acessivel, tags
       FROM estabelecimentos WHERE id = ANY($1)`, [faltam]);
    for (const e of rows) porId[e.id] = e;
  }
  for (const [id, sinal] of Object.entries(meus)) {
    const e = porId[id]; if (!e) continue;
    for (const [k, v] of Object.entries(vetorDoItem(e))) perfil[k] = (perfil[k] ?? 0) + sinal * v;
  }
  // ... + o que ele pesquisou (aprendizado pelas buscas)
  for (const [k, v] of Object.entries(buscas.vetor)) perfil[k] = (perfil[k] ?? 0) + v;
  const termosBuscados = Object.entries(buscas.vetor).filter(([k]) => k.startsWith('tag:'))
    .sort((a, b) => b[1] - a[1]).map(([k]) => k.slice(4));

  // ----- K: usuários parecidos (similaridade de cosseno entre os sinais) -----
  const vizinhos = Object.entries(r)
    .filter(([u]) => Number(u) !== usuarioId)
    .map(([u, sinais]) => ({ sinais, sim: cosseno(meus, sinais) }))
    .filter((v) => v.sim > 0);

  // ----- Q: média bayesiana (poucas notas puxam para a média 3,5) -----
  const maxInter = Math.max(1, ...itens.map((e) => e.n_interacoes));

  const resultados = itens.map((e) => {
    const C = limitar(cosseno(vetorDoItem(e), perfil));
    let somaSim = 0, somaSinal = 0;
    for (const v of vizinhos) if (v.sinais[e.id] !== undefined) { somaSim += v.sim; somaSinal += v.sim * v.sinais[e.id]; }
    const K = somaSim ? limitar(somaSinal / somaSim / 5) : 0;
    const bayes = (2 * 3.5 + (e.nota_media ?? 0) * e.n_avaliacoes) / (2 + e.n_avaliacoes);
    const Q = 0.7 * ((bayes - 1) / 4) + 0.3 * (Math.log1p(e.n_interacoes) / Math.log1p(maxInter));
    const D = 0.7 * limitar(1 - e.distancia_m / raio) + 0.3 * (e.aberto_agora ? 1 : 0);

    const parcelas = { C: w.C * C, K: w.K * K, Q: w.Q * Q, D: w.D * D };
    let pontuacao = parcelas.C + parcelas.K + parcelas.Q + parcelas.D;
    // Já conhece (interagiu ou avaliou)? Continua na lista, mas abre espaço para novidades.
    const jaConhece = meus[e.id] !== undefined;
    if (jaConhece) pontuacao *= meus[e.id] < 0 ? 0.2 : 0.6;

    return {
      ...e, pontuacao: Number(pontuacao.toFixed(3)), ja_conhece: jaConhece,
      componentes: { conteudo: +C.toFixed(2), colaborativo: +K.toFixed(2), qualidade: +Q.toFixed(2), contexto: +D.toFixed(2) },
      motivo: motivo(e, parcelas, prefs.rows, jaConhece, termosBuscados),
    };
  });

  resultados.sort((a, b) => b.pontuacao - a.pontuacao);
  return {
    pesos: Object.fromEntries(Object.entries(w).map(([k, v]) => [k, +v.toFixed(2)])),
    historico: nInteracoes,
    buscas_consideradas: buscas.nBuscas,
    // "o que o sistema aprendeu": os interesses mais fortes vindos das buscas
    interesses: Object.entries(buscas.vetor).sort((a, b) => b[1] - a[1]).slice(0, 6)
      .map(([k, v]) => ({ chave: k, peso: +v.toFixed(2) })),
    preferencias: prefs.rows.map((p) => p.nome),
    resultados: resultados.slice(0, limite),
  };
}

// Frase curta explicando a recomendação: a parcela que mais pesou.
function motivo(e, parcelas, prefs, jaConhece, termosBuscados = []) {
  const maior = Object.entries(parcelas).sort((a, b) => b[1] - a[1])[0][0];
  if (jaConhece) return 'Você já conhece este lugar';
  const termo = termosBuscados.find((t) => (e.tags ?? []).some((g) => g.includes(t)));
  if (termo) return `Tem ${termo}, que você andou procurando`;
  // Categoria marcada no cadastro é o motivo mais pessoal: aparece primeiro.
  if (prefs.some((p) => p.categoria_id === e.categoria_id)) return `Combina com seu gosto por ${e.categoria.toLowerCase()}`;
  if (maior === 'C') return 'Parecido com lugares que você curtiu';
  if (maior === 'K') return 'Quem tem gosto parecido com o seu curtiu';
  if (maior === 'Q') return e.n_avaliacoes ? `Bem avaliado (${e.nota_media.toFixed(1).replace('.', ',')} de 5)` : 'Popular por aqui';
  return `Pertinho de você (${e.distancia_m} m)${e.aberto_agora ? ', aberto agora' : ''}`;
}
