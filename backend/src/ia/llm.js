// Interpretação do pedido com um modelo de linguagem (LLM) — Etapa 4.
//
// O modelo NÃO escreve SQL e NÃO inventa lugares. Ele só preenche um
// formulário fechado (o "esquema" abaixo) com os filtros que entendeu do
// texto. A API da Anthropic garante que a resposta segue esse esquema
// (saída estruturada), e mesmo assim o resultado ainda passa por
// validacao.js antes de chegar ao banco.
import 'dotenv/config';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { TIPOS_PONTO } from '../validacao.js';

export const MODELO = process.env.LLM_MODELO || 'claude-haiku-5-5';

// Só cria o cliente se houver chave; sem chave, o sistema usa as regras.
const chave = process.env.ANTHROPIC_API_KEY;
export const cliente = chave ? new Anthropic({ apiKey: chave, timeout: 20_000, maxRetries: 1 }) : null;
export const llmDisponivel = () => cliente !== null;

function esquema(categorias) {
  return z.object({
    categoria: z.enum(categorias).nullable()
      .describe('Tipo de lugar pedido. null se o pedido não indicar um tipo.'),
    raio_m: z.number().int().nullable()
      .describe('Distância máxima em metros, se o usuário indicar (ex.: "até 1 km" = 1000; "pertinho" = 1000). null se não indicar.'),
    pet_friendly: z.boolean().nullable().describe('true se o usuário quer levar animal de estimação.'),
    area_externa: z.boolean().nullable().describe('true se quer área ao ar livre, varanda, mesas na calçada.'),
    wifi: z.boolean().nullable().describe('true se precisa de Wi-Fi ou internet (ex.: para trabalhar).'),
    acessivel: z.boolean().nullable().describe('true se precisa de acessibilidade (cadeirante, rampa).'),
    perto_de: z.enum(TIPOS_PONTO).nullable().describe('Tipo de ponto de interesse que deve estar perto do lugar.'),
    preco_max: z.number().int().nullable().describe('Faixa de preço máxima de 1 (barato) a 4 (caro). Use 2 para "barato" ou "em conta".'),
    aberto_em: z.string().nullable()
      .describe('"agora" se o lugar deve estar aberto agora; data-hora ISO 8601 com fuso -03:00 se o usuário citar um momento (ex.: "sábado às 21h"); null se não falar de horário.'),
    nao_atendido: z.array(z.string())
      .describe('Partes do pedido que não correspondem a nenhum filtro acima (ex.: "música ao vivo"). Lista vazia se tudo foi atendido.'),
  });
}

function agoraEmBrasilia(agora) {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo', weekday: 'long', year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).format(agora);
}

const INSTRUCOES = `Você converte pedidos de usuários de um aplicativo de descoberta de lugares em Uberaba (MG) em filtros de busca.
Regras:
- Preencha apenas o que o pedido realmente diz ou implica com clareza. Na dúvida, use null.
- Nunca invente lugares, nomes ou endereços. Você só devolve filtros; quem busca os lugares é o banco de dados.
- "aberto", "funcionando", "agora" indicam aberto_em = "agora".
- Datas relativas ("hoje à noite", "amanhã de manhã", "sábado") devem ser convertidas usando a data e hora atuais informadas. "À noite" = 20:00, "de manhã" = 09:00, "à tarde" = 15:00.
- Coloque em nao_atendido o que o usuário pediu e não cabe em nenhum filtro.`;

/**
 * Pede ao LLM que converta o texto em filtros.
 * @returns {Promise<{filtros: object, nao_atendido: string[], uso: object}>}
 * Lança erro se o modelo falhar; quem chama decide usar as regras.
 */
export async function interpretarComLLM(texto, categorias, agora = new Date()) {
  if (!cliente) throw new Error('LLM indisponível: ANTHROPIC_API_KEY não configurada');

  const resposta = await cliente.messages.parse({
    model: MODELO,
    max_tokens: 2000,
    system: INSTRUCOES,
    messages: [{
      role: 'user',
      content: `Data e hora atuais em Uberaba: ${agoraEmBrasilia(agora)}.\nPedido do usuário: """${texto}"""`,
    }],
    // effort "low": tarefa simples de extração, pensar pouco = mais rápido e barato
    output_config: { effort: 'low', format: zodOutputFormat(esquema(categorias)) },
  });

  if (resposta.stop_reason === 'refusal') throw new Error('O modelo recusou o pedido');
  const s = resposta.parsed_output;
  if (!s) throw new Error(`Resposta do modelo fora do formato (stop_reason: ${resposta.stop_reason})`);

  // Converte do formato do modelo para o formato da API (o mesmo das regras).
  const f = {};
  if (s.categoria) f.categoria = s.categoria;
  if (s.raio_m) f.raio = Math.min(Math.max(s.raio_m, 100), 20000);
  for (const b of ['pet_friendly', 'area_externa', 'wifi', 'acessivel']) if (s[b] === true) f[b] = true;
  if (s.perto_de) f.perto_de = s.perto_de;
  if (s.preco_max) f.preco_max = s.preco_max;
  if (s.aberto_em) f.aberto = s.aberto_em;

  return {
    filtros: f,
    nao_atendido: s.nao_atendido ?? [],
    uso: { modelo: MODELO, tokens_entrada: resposta.usage.input_tokens, tokens_saida: resposta.usage.output_tokens },
  };
}
