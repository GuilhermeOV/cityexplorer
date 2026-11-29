// Ponto único de entrada da busca em linguagem natural.
// Tenta o LLM; se não houver chave ou ele falhar, usa as regras.
// A variável IA_MODO=regras força as regras (usada nos testes automáticos,
// para que eles não dependam de internet nem gastem créditos).
import { interpretarComLLM, llmDisponivel } from './llm.js';
import { interpretarPorRegras } from './regras.js';

export async function interpretar(texto, categorias, agora = new Date()) {
  const forcarRegras = process.env.IA_MODO === 'regras';
  if (!forcarRegras && llmDisponivel()) {
    try {
      const r = await interpretarComLLM(texto, categorias, agora);
      return { origem: 'llm', ...r };
    } catch (e) {
      console.error('[IA] falha no LLM, usando regras:', e.message);
      return { origem: 'regras', motivo: 'falha no modelo de linguagem', filtros: interpretarPorRegras(texto, categorias, agora), nao_atendido: [] };
    }
  }
  return { origem: 'regras', filtros: interpretarPorRegras(texto, categorias, agora), nao_atendido: [] };
}
