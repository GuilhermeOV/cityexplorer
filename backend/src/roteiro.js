// Gerador de roteiros (Etapa 6).
//
// Montar um roteiro é o "problema de orientação" (orienteering problem):
// escolher quais lugares visitar, e em que ordem, para aproveitar o máximo
// dentro de um tempo limitado. Ele é NP-difícil (Ghobadi et al., 2023), mas
// os nossos roteiros são curtos (uma tarde ou noite, até 5 paradas), então
// uma HEURÍSTICA GULOSA resolve bem e é fácil de explicar:
//
//   1. a recomendação (Etapa 5) dá uma nota a cada lugar para este usuário;
//   2. o PostGIS mede a distância entre todos os lugares (e o ponto de partida);
//   3. a cada passo, entre os lugares que estarão ABERTOS na chegada e
//      continuarão abertos até a saída, e que cabem no tempo restante,
//      escolhe o de melhor "nota ÷ custo da caminhada"; repete até acabar
//      o tempo ou atingir o número de paradas;
//   4. categorias repetidas perdem pontos, para o roteiro ter variedade
//      (e não ter, por exemplo, dois almoços).
//
// Quem decide QUAIS lugares e EM QUE ORDEM é este algoritmo, com dados do
// banco. O modelo de linguagem entra depois, só para escrever o texto
// (roteiroTexto.js) — assim o roteiro nunca cita um lugar inexistente nem
// um horário em que o lugar está fechado.
import { query } from './db.js';
import { recomendar } from './recomendacao.js';

// Tempo médio de permanência por categoria (minutos).
const PERMANENCIA = { Bar: 60, Restaurante: 60, Pizzaria: 60, Cafeteria: 40, Lanchonete: 30, Sorveteria: 25 };
const VELOCIDADE_M_MIN = 75;   // caminhada: 4,5 km/h
const FATOR_RUAS = 1.3;        // ruas não são linha reta
const PENALIDADE_REPETIDA = 0.5;
// Restaurante, pizzaria e lanchonete contam como "refeição": no máximo uma
// por roteiro (ninguém quer almoçar duas vezes no mesmo passeio).
const GRUPO = { Restaurante: 'refeicao', Pizzaria: 'refeicao', Lanchonete: 'refeicao' };
const grupo = (cat) => GRUPO[cat] ?? cat;

export const minutosAPe = (metros) => Math.max(1, Math.round((metros * FATOR_RUAS) / VELOCIDADE_M_MIN));

/**
 * @param {{usuarioId:number, lat:number, lon:number, inicio:Date, duracaoMin:number, maxParadas?:number, raio?:number}} p
 */
export async function planejarRoteiro({ usuarioId, lat, lon, inicio, duracaoMin, maxParadas = 4, raio = 3000 }) {
  const rec = await recomendar({ usuarioId, lat, lon, raio, limite: 20 });
  const cands = rec.resultados.filter((c) => c.pontuacao > 0);
  if (!cands.length) return { paradas: [], candidatos: 0, rec };

  // Matriz de distâncias calculada pelo PostGIS (índice 0 = ponto de partida).
  const ids = cands.map((c) => c.id);
  const { rows } = await query(
    `WITH pts AS (
       SELECT 0 AS ordem, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography AS g
       UNION ALL
       SELECT u.ordem, e.localizacao FROM unnest($3::bigint[]) WITH ORDINALITY u(id, ordem)
       JOIN estabelecimentos e ON e.id = u.id)
     SELECT a.ordem AS de, b.ordem AS para, ST_Distance(a.g, b.g)::int AS m
     FROM pts a, pts b`, [lat, lon, ids]);
  const dist = {};
  for (const r of rows) dist[`${r.de}-${r.para}`] = r.m;

  const fim = new Date(inicio.getTime() + duracaoMin * 60e3);
  const paradas = [];
  const usados = new Set();
  const categorias = {};
  let atual = 0;                       // índice na matriz (0 = partida)
  let relogio = new Date(inicio);

  while (paradas.length < maxParadas) {
    // Para cada candidato ainda não usado: quando chego, quando saio.
    const opcoes = cands.map((c, i) => {
      if (usados.has(c.id)) return null;
      const metros = dist[`${atual}-${i + 1}`];
      const caminhada = minutosAPe(metros);
      const chegada = new Date(relogio.getTime() + caminhada * 60e3);
      const saida = new Date(chegada.getTime() + (PERMANENCIA[c.categoria] ?? 45) * 60e3);
      if (saida > fim) return null;
      return { c, i: i + 1, metros, caminhada, chegada, saida };
    }).filter(Boolean);
    if (!opcoes.length) break;

    // Horário de funcionamento conferido pelo banco (esta_aberto, Etapa 1),
    // na chegada e um minuto antes de sair.
    const { rows: abertos } = await query(
      `SELECT x.id::int, esta_aberto(x.id, x.chegada) AND esta_aberto(x.id, x.saida - interval '1 minute') AS ok
       FROM unnest($1::bigint[], $2::timestamptz[], $3::timestamptz[]) AS x(id, chegada, saida)`,
      [opcoes.map((o) => o.c.id), opcoes.map((o) => o.chegada), opcoes.map((o) => o.saida)]);
    const okIds = new Set(abertos.filter((a) => a.ok).map((a) => a.id));

    let melhor = null;
    for (const o of opcoes) {
      if (!okIds.has(o.c.id)) continue;
      if (grupo(o.c.categoria) === 'refeicao' && categorias.refeicao) continue;   // uma refeição por passeio
      const repetida = categorias[grupo(o.c.categoria)] ? PENALIDADE_REPETIDA ** categorias[grupo(o.c.categoria)] : 1;
      // nota do lugar dividida pelo "custo" da caminhada (15 min de caminhada = custo dobrado)
      o.valor = (o.c.pontuacao * repetida) / (1 + o.caminhada / 15);
      if (!melhor || o.valor > melhor.valor) melhor = o;
    }
    if (!melhor) break;

    paradas.push({
      ordem: paradas.length + 1,
      id: melhor.c.id, nome: melhor.c.nome, categoria: melhor.c.categoria,
      lat: melhor.c.lat, lon: melhor.c.lon, motivo: melhor.c.motivo, fonte: melhor.c.fonte,
      caminhada_min: melhor.caminhada, caminhada_m: melhor.metros,
      chegada: melhor.chegada.toISOString(), saida: melhor.saida.toISOString(),
    });
    usados.add(melhor.c.id);
    categorias[grupo(melhor.c.categoria)] = (categorias[grupo(melhor.c.categoria)] ?? 0) + 1;
    atual = melhor.i;
    relogio = melhor.saida;
  }

  // Descrições e endereços das paradas (para o texto do roteiro).
  if (paradas.length) {
    const { rows: info } = await query(
      'SELECT id::int, descricao, endereco FROM estabelecimentos WHERE id = ANY($1)', [paradas.map((p) => p.id)]);
    const porId = Object.fromEntries(info.map((x) => [x.id, x]));
    for (const p of paradas) Object.assign(p, { descricao: porId[p.id]?.descricao, endereco: porId[p.id]?.endereco });
  }

  return {
    inicio: inicio.toISOString(), fim: fim.toISOString(),
    caminhada_total_min: paradas.reduce((s, p) => s + p.caminhada_min, 0),
    paradas, candidatos: cands.length, preferencias: rec.preferencias,
  };
}
