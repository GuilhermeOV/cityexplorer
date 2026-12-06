// Enriquece os lugares REAIS (OpenStreetMap) com informações da web.
//
// Para cada lugar, o modelo de linguagem pesquisa na web (ferramenta
// web_search da API da Anthropic) e anota o que encontrou: horários, o que
// serve (tags como "chopp", "chopp de vinho", "musica ao vivo"), pet, Wi-Fi,
// área externa, preço, Instagram e site. Num segundo passo, sem internet,
// o modelo converte essas anotações num formato fixo (saída estruturada).
//
// Regras de segurança dos dados:
//  - toda informação guardada leva as fontes (URLs) e a data da pesquisa;
//  - só gravamos se o lugar foi encontrado com confiança média ou alta;
//  - horário só é gravado se vier por dia da semana nas fontes;
//  - o custo é somado a cada lugar e o script PARA ao atingir o orçamento.
//
//   node scripts/enriquecer.js --limite 5            (piloto)
//   node scripts/enriquecer.js --orcamento 2.5       (todos, até US$ 2,50)
//   node scripts/enriquecer.js --id 123 --refazer    (um lugar específico)
import 'dotenv/config';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { pool, query } from '../src/db.js';
import { cliente, MODELO } from '../src/ia/llm.js';

const arg = (nome, padrao) => { const i = process.argv.indexOf(`--${nome}`); return i > 0 ? process.argv[i + 1] : padrao; };
const LIMITE = Number(arg('limite', 1000));
const ORCAMENTO = Number(arg('orcamento', 2.5));             // dólares
const SO_ID = arg('id', null);
const REFAZER = process.argv.includes('--refazer');
// preços do Claude Haiku 5.5 e da pesquisa na web (por unidade)
const PRECO = { entrada: 0.10 / 1e6, saida: 0.50 / 1e6, pesquisa: 10 / 1000 };

if (!cliente) { console.error('Configure ANTHROPIC_API_KEY no backend/.env'); process.exit(1); }

const DIA = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };
const ESQUEMA = z.object({
  encontrado: z.boolean().describe('true se as anotações mostram que este lugar existe em Uberaba-MG.'),
  confianca: z.enum(['alta', 'media', 'baixa']).describe('Confiança de que as anotações falam DESTE lugar: alta = nome e endereço/bairro batem; media = nome bate e é em Uberaba; baixa = não achou ou parece outro lugar.'),
  fechado_definitivamente: z.boolean().describe('true só se as fontes disserem que o lugar fechou de vez.'),
  horarios: z.array(z.object({
    dia: z.enum(['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado']),
    abre: z.string().describe('HH:MM'), fecha: z.string().describe('HH:MM; se passar da meia-noite, ex.: 02:00'),
  })).describe('Horário por dia, só se as fontes informarem. Se disserem um horário sem dias (ex.: 11:00-20:00), não preencha. Lista vazia se não houver.'),
  aceita_pet: z.boolean().nullable(), wifi: z.boolean().nullable(), area_externa: z.boolean().nullable(), acessivel: z.boolean().nullable(),
  faixa_preco: z.number().int().nullable().describe('1 barato a 4 caro, se as fontes indicarem.'),
  tags: z.array(z.string()).describe('O que o lugar serve ou oferece, em termos curtos e minúsculos, sem acento: ex.: "chopp", "chopp de vinho", "cerveja artesanal", "musica ao vivo", "happy hour", "sinuca", "rodizio de pizza", "acai", "hamburguer artesanal", "drinks". Até 15.'),
  especialidades: z.string().describe('Uma ou duas frases dizendo o que o lugar tem de destaque, só com base nas fontes.'),
  instagram: z.string().nullable().describe('@perfil, se houver.'),
  site: z.string().nullable(),
  telefone: z.string().nullable(),
});

async function pesquisar(e) {
  const pedido = `Pesquise na web o estabelecimento "${e.nome}" (${e.categoria.toLowerCase()}) em Uberaba, Minas Gerais, Brasil` +
    `${e.endereco ? `, endereço ${e.endereco}` : ''} (coordenadas ${e.lat.toFixed(5)}, ${e.lon.toFixed(5)}).\n` +
    'Faça UMA busca só, com o nome e a cidade. Anote, citando de onde veio cada informação: se ele existe e ainda funciona; horários de funcionamento por dia da semana; ' +
    'o que serve ou oferece (bebidas como chopp, chopp de vinho, drinks; pratos; música ao vivo; jogos; ambiente); se aceita pet, tem Wi-Fi, ' +
    'área externa, acessibilidade; faixa de preço; Instagram, site e telefone. Não invente: se não achar algo, diga que não achou.';
  const r = await cliente.messages.create({
    model: MODELO, max_tokens: 2500,
    tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 1,
      user_location: { type: 'approximate', city: 'Uberaba', region: 'Minas Gerais', country: 'BR', timezone: 'America/Sao_Paulo' } }],
    messages: [{ role: 'user', content: pedido }],
  });
  const notas = r.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
  // fontes: páginas citadas no texto; se não houver citação, os primeiros resultados da pesquisa
  const fontes = new Map();
  for (const b of r.content) {
    for (const c of b.citations ?? []) if (c.url) fontes.set(c.url, c.title ?? c.url);
  }
  if (!fontes.size) {
    for (const b of r.content) if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) {
      for (const x of b.content.slice(0, 3)) if (x.url) fontes.set(x.url, x.title ?? x.url);
    }
  }
  return { notas, fontes: [...fontes].slice(0, 6).map(([url, titulo]) => ({ url, titulo })), uso: r.usage };
}

async function estruturar(e, notas) {
  const r = await cliente.messages.parse({
    model: MODELO, max_tokens: 2000,
    system: 'Você converte anotações de pesquisa sobre um estabelecimento em dados estruturados. Use SOMENTE o que está nas anotações; na dúvida, use null ou lista vazia.',
    messages: [{ role: 'user', content: `Estabelecimento: ${e.nome} (${e.categoria}), Uberaba-MG.\nAnotações:\n${notas}` }],
    output_config: { effort: 'low', format: zodOutputFormat(ESQUEMA) },
  });
  return { dados: r.parsed_output, uso: r.usage };
}

const custo = (u) => (u.input_tokens ?? 0) * PRECO.entrada + (u.output_tokens ?? 0) * PRECO.saida +
  (u.server_tool_use?.web_search_requests ?? 0) * PRECO.pesquisa;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const limparTag = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

const { rows: lugares } = await query(
  `SELECT e.id::int, e.nome, c.nome AS categoria, e.endereco,
          ST_Y(e.localizacao::geometry) AS lat, ST_X(e.localizacao::geometry) AS lon
   FROM estabelecimentos e JOIN categorias c ON c.id = e.categoria_id
   WHERE e.fonte IN ('openstreetmap', 'web') AND e.ativo
     AND ($1::bigint IS NULL OR e.id = $1) AND ($2 OR e.enriquecido_em IS NULL)
   ORDER BY e.id LIMIT $3`, [SO_ID, REFAZER, LIMITE]);
console.log(`${lugares.length} lugar(es) para pesquisar; orçamento US$ ${ORCAMENTO.toFixed(2)}\n`);

let total = 0, nPesquisas = 0, nGravados = 0;
for (const e of lugares) {
  if (total >= ORCAMENTO) { console.log(`\nOrçamento atingido (US$ ${total.toFixed(3)}). Parando.`); break; }
  try {
    const p = await pesquisar(e);
    const s = await estruturar(e, p.notas);
    const gasto = custo(p.uso) + custo(s.uso);
    total += gasto; nPesquisas += p.uso.server_tool_use?.web_search_requests ?? 0;
    const d = s.dados;
    const aceito = d && d.encontrado && d.confianca !== 'baixa';
    if (aceito) {
      const tags = [...new Set(d.tags.map(limparTag).filter((t) => t.length >= 2 && t.length <= 40))].slice(0, 15);
      const cx = await pool.connect();
      try {
        await cx.query('BEGIN');
        await cx.query(
          `UPDATE estabelecimentos SET
             tags = $2, especialidades = $3, instagram = $4, site = $5, telefone = COALESCE(telefone, $6),
             pet_friendly = COALESCE($7, pet_friendly), wifi = COALESCE($8, wifi), area_externa = COALESCE($9, area_externa),
             acessivel = COALESCE($10, acessivel), faixa_preco = COALESCE($11, faixa_preco),
             fontes_info = $12, enriquecido_em = now(), atualizado_em = now(),
             ativo = CASE WHEN $13 THEN FALSE ELSE ativo END
           WHERE id = $1`,
          [e.id, tags, d.especialidades || null, d.instagram, d.site, d.telefone,
           d.aceita_pet, d.wifi, d.area_externa, d.acessivel,
           d.faixa_preco >= 1 && d.faixa_preco <= 4 ? d.faixa_preco : null,
           JSON.stringify(p.fontes), d.fechado_definitivamente && d.confianca === 'alta']);
        const hs = d.horarios.filter((h) => HORA.test(h.abre) && HORA.test(h.fecha) && h.abre !== h.fecha);
        if (hs.length) {
          await cx.query('DELETE FROM horarios_funcionamento WHERE estabelecimento_id = $1', [e.id]);
          for (const h of hs) {
            await cx.query('INSERT INTO horarios_funcionamento (estabelecimento_id, dia_semana, abre, fecha) VALUES ($1, $2, $3, $4)',
              [e.id, DIA[h.dia], h.abre, h.fecha]);
          }
          await cx.query("UPDATE estabelecimentos SET origem_horario = 'web' WHERE id = $1", [e.id]);
        }
        await cx.query('COMMIT');
        nGravados++;
      } catch (err) { await cx.query('ROLLBACK'); throw err; } finally { cx.release(); }
    } else {
      // marca como pesquisado para não gastar de novo; nada é afirmado
      await query("UPDATE estabelecimentos SET enriquecido_em = now(), fontes_info = $2 WHERE id = $1", [e.id, JSON.stringify(p.fontes)]);
    }
    console.log(`${aceito ? 'OK ' : '-- '} ${e.nome} | confiança ${d?.confianca ?? '?'} | ${d?.horarios.length ?? 0} horários | tags: ${(d?.tags ?? []).slice(0, 6).join(', ')} | US$ ${gasto.toFixed(4)}`);
  } catch (err) {
    console.log(`ERRO ${e.nome}: ${err.message}`);
  }
}
console.log(`\nGravados: ${nGravados}/${lugares.length}. Pesquisas na web: ${nPesquisas}. Custo estimado: US$ ${total.toFixed(3)}.`);
await pool.end();
