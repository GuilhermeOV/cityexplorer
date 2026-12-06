// "Procurar na web" — quando o banco não sabe responder (ex.: "bar com chopp
// de vinho"), a IA pesquisa na web lugares REAIS de Uberaba que atendam ao
// pedido. Cada lugar volta com a fonte (link). Lugares que já estão no banco
// ganham as novas informações; os novos são localizados no mapa pelo
// Nominatim (geocodificador do OpenStreetMap) e gravados com fonte 'web'.
//
// Controle de gasto (o crédito da API é limitado):
//  - cache: o mesmo pedido nos últimos 7 dias reaproveita o resultado salvo;
//  - limite diário de pesquisas na web (WEB_BUSCAS_POR_DIA, padrão 15);
//  - uma única pesquisa por pedido (max_uses 1), com o modelo mais barato.
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { pool, query } from '../db.js';
import { cliente, MODELO } from './llm.js';

const POR_DIA = Number(process.env.WEB_BUSCAS_POR_DIA ?? 15);
const PRECO = { entrada: 0.10 / 1e6, saida: 0.50 / 1e6, pesquisa: 10 / 1000 };
const UBERABA = { lat: -19.7472, lon: -47.9318 };
export const normalizar = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const custo = (u) => (u.input_tokens ?? 0) * PRECO.entrada + (u.output_tokens ?? 0) * PRECO.saida +
  (u.server_tool_use?.web_search_requests ?? 0) * PRECO.pesquisa;

function esquema(categorias) {
  return z.object({
    lugares: z.array(z.object({
      nome: z.string(),
      categoria: z.enum(categorias).describe('A categoria mais próxima do lugar.'),
      endereco: z.string().nullable().describe('Rua e número, se a fonte informar.'),
      bairro: z.string().nullable(),
      motivo: z.string().describe('Uma frase: por que o lugar atende ao pedido, segundo a fonte.'),
      tags: z.array(z.string()).describe('O que o lugar serve/oferece, termos curtos minúsculos sem acento.'),
      instagram: z.string().nullable(),
      site: z.string().nullable(),
      fonte_url: z.string().describe('Link da página onde a informação foi encontrada.'),
    })).describe('Até 6 lugares em Uberaba-MG. Só lugares que as anotações mostram com clareza.'),
  });
}

export async function gastoHoje() {
  const { rows } = await query("SELECT count(*)::int AS n FROM buscas_web WHERE criado_em > now() - interval '1 day' AND custo_usd > 0");
  return { usadas: rows[0].n, limite: POR_DIA };
}

async function geocodificar(l) {
  const q = [l.endereco, l.bairro, 'Uberaba', 'MG', 'Brasil'].filter(Boolean).join(', ');
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(q)}`;
  const r = await fetch(url, { headers: { 'User-Agent': 'cityexplorer-tcc/1.0 (projeto academico)' } });
  if (!r.ok) return null;
  const [p] = await r.json();
  await new Promise((ok) => setTimeout(ok, 1100));          // política do Nominatim: 1 pedido por segundo
  if (!p) return null;
  const lat = Number(p.lat), lon = Number(p.lon);
  // só aceita pontos a até ~25 km do centro de Uberaba
  if (Math.hypot((lat - UBERABA.lat) * 111, (lon - UBERABA.lon) * 105) > 25) return null;
  return { lat, lon };
}

/**
 * @returns {Promise<{origem:'cache'|'web', lugares:object[], custo_usd:number}>}
 */
export async function procurarNaWeb(texto, usuarioId) {
  const norm = normalizar(texto);
  const cache = await query(
    "SELECT resultado FROM buscas_web WHERE texto_norm = $1 AND criado_em > now() - interval '7 days' ORDER BY criado_em DESC LIMIT 1", [norm]);
  if (cache.rows.length) return { origem: 'cache', ...cache.rows[0].resultado, custo_usd: 0 };

  if (!cliente) throw Object.assign(new Error('A pesquisa na web precisa da chave da API (ANTHROPIC_API_KEY).'), { status: 503 });
  const { usadas, limite } = await gastoHoje();
  if (usadas >= limite) throw Object.assign(new Error(`Limite diário de pesquisas na web atingido (${limite}). Tente amanhã.`), { status: 429 });

  // 1) pesquisa na web (uma busca)
  const r1 = await cliente.messages.create({
    model: MODELO, max_tokens: 2500,
    tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 1,
      user_location: { type: 'approximate', city: 'Uberaba', region: 'Minas Gerais', country: 'BR', timezone: 'America/Sao_Paulo' } }],
    messages: [{ role: 'user', content:
      `Faça UMA busca na web por lugares em Uberaba-MG que atendam a este pedido: "${texto}".\n` +
      'Anote até 6 lugares reais, com nome, endereço ou bairro, por que atendem ao pedido, Instagram/site se houver e o link da fonte de cada um. ' +
      'Não invente lugares nem detalhes; se não achar, diga que não achou.' }],
  });
  const notas = r1.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
  const citadas = new Map();
  for (const b of r1.content) for (const c of b.citations ?? []) if (c.url) citadas.set(c.url, c.title ?? c.url);

  // 2) anotações -> formato fixo
  const { rows: cats } = await query("SELECT nome, id FROM categorias WHERE tipo = 'estabelecimento'");
  const r2 = await cliente.messages.parse({
    model: MODELO, max_tokens: 2500,
    system: 'Converta anotações de pesquisa em uma lista de lugares. Use SOMENTE o que está nas anotações.',
    messages: [{ role: 'user', content: `Pedido: ${texto}\nAnotações:\n${notas}\nLinks citados: ${[...citadas.keys()].join(' ')}` }],
    output_config: { effort: 'low', format: zodOutputFormat(esquema(cats.map((c) => c.nome))) },
  });
  const gasto = custo(r1.usage) + custo(r2.usage);
  const achados = r2.parsed_output?.lugares ?? [];

  // 3) junta com o banco: lugar conhecido ganha tags e fonte; novo é localizado e gravado
  const lugares = [];
  for (const l of achados.slice(0, 6)) {
    const tags = [...new Set(l.tags.map(normalizar).filter((t) => t.length >= 2 && t.length <= 40))].slice(0, 15);
    const fonte = { url: l.fonte_url, titulo: citadas.get(l.fonte_url) ?? l.fonte_url };
    const igual = await query(
      `SELECT id::int, nome FROM estabelecimentos
       WHERE ativo AND similarity(f_norm(nome), f_norm($1)) > 0.55
         AND ST_DWithin(localizacao, ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography, 25000)
       ORDER BY similarity(f_norm(nome), f_norm($1)) DESC LIMIT 1`, [l.nome, UBERABA.lon, UBERABA.lat]);
    let id;
    if (igual.rows.length) {
      id = igual.rows[0].id;
      await query(
        `UPDATE estabelecimentos SET tags = (SELECT array_agg(DISTINCT t) FROM unnest(tags || $2::text[]) t),
           fontes_info = fontes_info || $3::jsonb, instagram = COALESCE(instagram, $4), site = COALESCE(site, $5),
           atualizado_em = now() WHERE id = $1`,
        [id, tags, JSON.stringify([fonte]), l.instagram, l.site]);
    } else {
      const ponto = await geocodificar(l);
      if (!ponto) continue;                                 // sem endereço confiável, não entra no mapa
      const cat = cats.find((c) => c.nome === l.categoria)?.id ?? cats[0].id;
      const { rows } = await query(
        `INSERT INTO estabelecimentos (nome, descricao, categoria_id, endereco, localizacao, tags, especialidades,
                                       instagram, site, fontes_info, fonte, enriquecido_em)
         VALUES ($1, $2, $3, $4, ST_SetSRID(ST_MakePoint($5, $6), 4326)::geography, $7, $8, $9, $10, $11, 'web', now())
         RETURNING id::int`,
        [l.nome, 'Lugar real de Uberaba encontrado numa pesquisa na web.', cat,
         [l.endereco, l.bairro].filter(Boolean).join(' - ') || null, ponto.lon, ponto.lat, tags, l.motivo,
         l.instagram, l.site, JSON.stringify([fonte])]);
      id = rows[0].id;
    }
    lugares.push({ id, nome: l.nome, motivo: l.motivo, fonte, novo: !igual.rows.length });
  }
  const resultado = { lugares };
  await query('INSERT INTO buscas_web (texto_norm, usuario_id, resultado, custo_usd) VALUES ($1, $2, $3, $4)',
    [norm, usuarioId ?? null, JSON.stringify(resultado), gasto]);
  return { origem: 'web', ...resultado, custo_usd: Number(gasto.toFixed(4)) };
}
