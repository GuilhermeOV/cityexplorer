// Texto do roteiro escrito pelo modelo de linguagem (Etapa 6) — aqui está o
// RAG do projeto: o modelo recebe SÓ os dados recuperados do banco (as
// paradas já escolhidas, com horários, descrições e distâncias) e redige o
// roteiro em cima deles. Ele não escolhe lugares nem muda a ordem.
//
// Conferência anti-alucinação: a resposta precisa citar exatamente as mesmas
// paradas (pelos ids), na mesma ordem. Se não citar, o texto do modelo é
// descartado e usamos o texto-modelo abaixo.
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { cliente, llmDisponivel, MODELO } from './llm.js';

const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });

const ESQUEMA = z.object({
  titulo: z.string().describe('Título curto e convidativo para o roteiro (até 8 palavras).'),
  introducao: z.string().describe('Uma ou duas frases apresentando o passeio.'),
  paradas: z.array(z.object({
    id: z.number().int().describe('O id da parada, exatamente como informado.'),
    texto: z.string().describe('Duas ou três frases sobre a parada, usando só as informações fornecidas.'),
  })).describe('Uma entrada por parada, na MESMA ordem informada.'),
  fechamento: z.string().describe('Uma frase final de despedida ou dica prática.'),
});

const INSTRUCOES = `Você escreve roteiros de passeio para o aplicativo CityExplorer, em Uberaba (MG), em português do Brasil, num tom amigável e direto.
Regras obrigatórias:
- Use SOMENTE as paradas, horários, distâncias e descrições fornecidos. Não acrescente lugares, pratos, preços, eventos ou fatos que não estejam nos dados.
- Mantenha exatamente a ordem e os ids das paradas.
- Cite o horário de chegada de cada parada e o tempo de caminhada desde o ponto anterior.
- Se uma parada tiver ficticio = true, escreva "(local fictício, de teste)" logo depois do nome dela.`;

export function textoModelo(r) {
  if (!r.paradas.length) {
    return { origem: 'modelo', titulo: 'Nenhum roteiro possível', introducao: 'Não encontrei lugares abertos que caibam nesse horário. Tente outro horário ou mais tempo disponível.', paradas: [], fechamento: '' };
  }
  return {
    origem: 'modelo',
    titulo: `Seu roteiro com ${r.paradas.length} ${r.paradas.length === 1 ? 'parada' : 'paradas'}`,
    introducao: `Das ${hora(r.inicio)} às ${hora(r.paradas.at(-1).saida)}, com ${r.caminhada_total_min} minutos de caminhada no total.`,
    paradas: r.paradas.map((p) => ({
      id: p.id,
      texto: `Às ${hora(p.chegada)}, ${p.nome}${p.fonte === 'ficticio' ? ' (local fictício, de teste)' : ''} (${p.categoria.toLowerCase()}), a ${p.caminhada_min} min a pé. ${p.descricao ?? ''} Fique até as ${hora(p.saida)}.`.trim(),
    })),
    fechamento: 'Bom passeio!',
  };
}

export async function escreverRoteiro(r) {
  if (!r.paradas.length || process.env.IA_MODO === 'regras' || !llmDisponivel()) return textoModelo(r);

  const dados = {
    inicio: hora(r.inicio), caminhada_total_min: r.caminhada_total_min,
    paradas: r.paradas.map((p) => ({
      id: p.id, ordem: p.ordem, nome: p.nome, ficticio: p.fonte === 'ficticio', categoria: p.categoria, descricao: p.descricao, endereco: p.endereco,
      chegada: hora(p.chegada), saida: hora(p.saida),
      caminhada_desde_anterior_min: p.caminhada_min, caminhada_desde_anterior_m: p.caminhada_m,
      // o motivo "Pertinho de você (118 m)" mede a distância do PONTO DE PARTIDA;
      // não é enviado, para o modelo não confundir com a distância entre paradas
      por_que_combina: p.motivo.startsWith('Pertinho') ? undefined : p.motivo,
    })),
  };
  try {
    const resp = await cliente.messages.parse({
      model: MODELO,
      max_tokens: 3000,
      system: INSTRUCOES,
      messages: [{ role: 'user', content: `Escreva o roteiro a partir destes dados:\n${JSON.stringify(dados, null, 2)}` }],
      output_config: { effort: 'low', format: zodOutputFormat(ESQUEMA) },
    });
    const s = resp.parsed_output;
    const mesmos = s && s.paradas.length === r.paradas.length && s.paradas.every((p, i) => p.id === r.paradas[i].id);
    if (resp.stop_reason === 'refusal' || !mesmos) throw new Error('resposta não corresponde às paradas planejadas');
    return { origem: 'llm', ...s, uso: { modelo: MODELO, tokens_entrada: resp.usage.input_tokens, tokens_saida: resp.usage.output_tokens } };
  } catch (e) {
    console.error('[IA] texto do roteiro pelo modelo-padrão:', e.message);
    return { ...textoModelo(r), motivo: 'falha no modelo de linguagem' };
  }
}
