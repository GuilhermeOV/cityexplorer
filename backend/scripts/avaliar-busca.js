// Avaliação da busca em linguagem natural (Etapa 4 / Etapa 8).
//
// 20 pedidos escritos como pessoas falam, cada um com o "gabarito" dos
// filtros corretos. O script roda o interpretador por regras e, se houver
// ANTHROPIC_API_KEY no .env, também o LLM, e mede:
//   - acerto exato: todos os filtros do pedido corretos, sem nenhum a mais;
//   - acerto por filtro: proporção de filtros corretos no total.
// Rodar com:  npm run avaliar        (gasta poucos centavos de dólar com o LLM)
import 'dotenv/config';
import { interpretarPorRegras } from '../src/ia/regras.js';
import { interpretarComLLM, llmDisponivel, MODELO } from '../src/ia/llm.js';

const CATS = ['Bar', 'Cafeteria', 'Lanchonete', 'Pizzaria', 'Restaurante', 'Sorveteria'];
// Momento fixo de referência: domingo, 29/11/2026, 15h em Uberaba.
const AGORA = new Date('2026-11-29T15:00:00-03:00');

const CASOS = [
  ['bar aberto agora', { categoria: 'Bar', aberto: 'agora' }],
  ['bar pet friendly perto de praça aberto agora', { categoria: 'Bar', pet_friendly: true, perto_de: 'praca', aberto: 'agora' }],
  ['cafeteria com wifi', { categoria: 'Cafeteria', wifi: true }],
  ['quero tomar um sorvete', { categoria: 'Sorveteria' }],
  ['pizzaria a até 1 km', { categoria: 'Pizzaria', raio: 1000 }],
  ['restaurante acessível para cadeirante', { categoria: 'Restaurante', acessivel: true }],
  ['lugar com mesas ao ar livre pra levar meu cachorro', { area_externa: true, pet_friendly: true }],
  ['um boteco baratinho', { categoria: 'Bar', preco_max: 2 }],
  ['onde posso trabalhar com notebook amanhã de manhã', { wifi: true, aberto: '2026-11-30T09:00:00-03:00' }],
  ['bar perto do parque no sábado às 21h', { categoria: 'Bar', perto_de: 'parque', aberto: '2026-12-05T21:00:00-03:00' }],
  ['preciso almoçar agora, algo perto', { categoria: 'Restaurante', aberto: 'agora' }],
  ['lanche rápido que esteja funcionando', { categoria: 'Lanchonete', aberto: 'agora' }],
  ['tô a fim de uma cerveja gelada hoje à noite com a minha cadela', { categoria: 'Bar', pet_friendly: true, aberto: '2026-11-29T20:00:00-03:00' }],
  ['um lugar tranquilo pra ler e tomar um capuccino', { categoria: 'Cafeteria' }],
  ['comer uma pizza em conta com área externa', { categoria: 'Pizzaria', preco_max: 2, area_externa: true }],
  ['algum lugar perto do museu', { perto_de: 'museu' }],
  ['happy hour depois do trabalho, umas 18h', { categoria: 'Bar', aberto: '2026-11-29T18:00:00-03:00' }],
  ['sorveteria que aceite pet pertinho daqui', { categoria: 'Sorveteria', pet_friendly: true, raio: 1000 }],
  ['jantar romântico a até 3 km', { categoria: 'Restaurante', raio: 3000 }],
  ['onde dá pra levar minha avó que usa cadeira de rodas pra tomar café', { categoria: 'Cafeteria', acessivel: true }],
];

// Pedidos AMPLOS (pós-entrega): o que o lugar deve servir/oferecer e "aberto hoje".
const AMPLOS = [
  ['barzinho aberto hoje com chopp de vinho', { categoria: 'Bar', aberto_hoje: true, termos: ['chopp de vinho'] }],
  ['quero ver música ao vivo hoje, onde tem aberto?', { aberto_hoje: true, termos: ['musica ao vivo'] }],
  ['onde tem sinuca por aqui', { termos: ['sinuca'] }],
  ['pizzaria com rodízio de pizza aberta hoje', { categoria: 'Pizzaria', aberto_hoje: true, termos: ['rodizio'] }],
  ['cafeteria com pão de queijo aberta hoje', { categoria: 'Cafeteria', aberto_hoje: true, termos: ['pao de queijo'] }],
  ['bar com happy hour e espetinho', { categoria: 'Bar', termos: ['happy hour', 'espetinho'] }],
  ['sorveteria com açaí e área externa', { categoria: 'Sorveteria', area_externa: true, termos: ['acai'] }],
  ['bar de cerveja artesanal com música ao vivo', { categoria: 'Bar', termos: ['cerveja artesanal', 'musica ao vivo'] }],
  ['lanchonete com hambúrguer artesanal', { categoria: 'Lanchonete', termos: ['hamburguer artesanal'] }],
  ['restaurante com rodízio de carnes aberto hoje', { categoria: 'Restaurante', aberto_hoje: true, termos: ['rodizio de carnes'] }],
];
if (process.argv.includes('--amplos')) CASOS.splice(0, CASOS.length, ...AMPLOS);
else if (process.argv.includes('--todos')) CASOS.push(...AMPLOS);

const CAMPOS = ['categoria', 'raio', 'pet_friendly', 'area_externa', 'wifi', 'acessivel', 'perto_de', 'preco_max', 'aberto', 'aberto_hoje', 'termos'];
const sem = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// termos: cada termo esperado precisa aparecer (um contém o outro) entre os obtidos.
// Nos pedidos antigos (sem termos no gabarito) os termos não são avaliados.
function termosOk(obtidos = [], esperados) {
  const o = obtidos.map(sem);
  return esperados.every((e) => o.some((x) => x.includes(sem(e)) || sem(e).includes(x)));
}

function comparar(obtido, esperado) {
  let certos = 0, avaliados = 0;
  const erros = [];
  for (const c of CAMPOS) {
    if (c === 'termos' && esperado.termos === undefined) continue;
    avaliados++;
    const ok = c === 'termos' ? termosOk(obtido.termos, esperado.termos)
      : c === 'aberto_hoje' ? !!obtido.aberto_hoje === !!esperado.aberto_hoje
      : obtido[c] === esperado[c];
    const mostra = (v) => (Array.isArray(v) ? v.join(' + ') : v ?? '—');
    if (ok) certos++; else erros.push(`${c}: esperado ${mostra(esperado[c])}, veio ${mostra(obtido[c])}`);
  }
  return { exato: erros.length === 0, certos, avaliados, erros };
}

async function avaliar(nome, fn) {
  let exatos = 0, certos = 0, avaliados = 0, entrada = 0, saida = 0;
  const inicio = Date.now();
  console.log(`\n=== ${nome} ===`);
  for (const [i, [texto, esperado]] of CASOS.entries()) {
    let obtido;
    try {
      const r = await fn(texto);
      obtido = r.filtros ?? r;
      entrada += r.uso?.tokens_entrada ?? 0; saida += r.uso?.tokens_saida ?? 0;
    } catch (e) { obtido = {}; console.log(`  (erro: ${e.message})`); }
    const c = comparar(obtido, esperado);
    if (c.exato) exatos++;
    certos += c.certos; avaliados += c.avaliados;
    console.log(`${c.exato ? 'OK  ' : 'ERRO'} ${String(i + 1).padStart(2)}. ${texto}${c.exato ? '' : `\n        ${c.erros.join('; ')}`}`);
  }
  const total = avaliados;
  const seg = ((Date.now() - inicio) / 1000 / CASOS.length).toFixed(2);
  console.log(`Acerto exato: ${exatos}/${CASOS.length} (${Math.round(100 * exatos / CASOS.length)}%)`);
  console.log(`Acerto por filtro: ${certos}/${total} (${(100 * certos / total).toFixed(1)}%)`);
  console.log(`Tempo médio por pedido: ${seg} s`);
  if (entrada) console.log(`Tokens: ${entrada} de entrada, ${saida} de saída`);
}

await avaliar('Interpretador por regras', async (t) => interpretarPorRegras(t, CATS, AGORA));
if (llmDisponivel()) await avaliar(`LLM (${MODELO})`, (t) => interpretarComLLM(t, CATS, AGORA));
else console.log('\n(LLM não avaliado: configure ANTHROPIC_API_KEY no backend/.env)');
