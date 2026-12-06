// POST /api/busca-natural — busca em linguagem natural (Etapa 4).
//
// Fluxo: texto -> interpretar() (LLM ou regras) -> filtros -> validarBusca()
// (a MESMA lista fechada da Etapa 2) -> buscar_estabelecimentos() no banco.
// Os lugares da resposta vêm sempre do banco: a IA só decide os filtros.
import { Router } from 'express';
import { validarBusca } from '../validacao.js';
import { executarBusca, nomesDeCategorias } from '../busca.js';
import { interpretar } from '../ia/interpretar.js';
import { query } from '../db.js';
import { autenticarOpcional } from '../auth.js';

export const rotasBuscaNatural = Router();

// Frase de resposta montada a partir dos filtros e dos resultados reais.
function resumir(f, resultados) {
  const partes = [];
  if (f.pet_friendly) partes.push('que aceita pet');
  if (f.area_externa) partes.push('com área externa');
  if (f.wifi) partes.push('com Wi-Fi');
  if (f.acessivel) partes.push('acessível');
  if (f.perto_de) partes.push(`perto de ${f.perto_de === 'praca' ? 'praça' : f.perto_de}`);
  if (f.preco_max) partes.push('com preço em conta');
  if (f.aberto) partes.push('aberto no horário pedido');
  if (f.aberto_hoje) partes.push('aberto hoje');
  if (f.termos) partes.push(`com ${f.termos.join(' e ')}`);
  const oque = (f.categoria ? f.categoria.toLowerCase() : 'lugar') + (partes.length ? ` ${partes.join(', ')}` : '');
  const raio = f.raio >= 1000 ? `${f.raio / 1000} km` : `${f.raio} m`;
  if (!resultados.length) return `Não encontrei ${oque} a até ${raio}. Tente aumentar a distância ou tirar uma condição.`;
  const primeiro = resultados[0];
  const n = resultados.length;
  return `Encontrei ${n} ${n === 1 ? 'opção' : 'opções'} de ${oque} a até ${raio}. ` +
         `A mais próxima é ${primeiro.nome}, a ${primeiro.distancia_m} m.`;
}

rotasBuscaNatural.post('/', autenticarOpcional, async (req, res, next) => {
  try {
    const { texto, lat, lon, raio } = req.body ?? {};
    if (typeof texto !== 'string' || texto.trim().length < 2 || texto.length > 300) {
      return res.status(400).json({ erro: 'Envie o pedido em "texto" (de 2 a 300 caracteres).' });
    }

    const categorias = await nomesDeCategorias();
    const interpretacao = await interpretar(texto.trim(), categorias);

    // A localização vem do aparelho, não do texto. O raio do texto vence o da tela.
    const entrada = { ...interpretacao.filtros, lat, lon, limite: 50 };
    if (entrada.raio === undefined && raio !== undefined) entrada.raio = raio;

    const { filtros: f, erros } = validarBusca(entrada, categorias);
    if (erros.length) return res.status(400).json({ erro: 'Filtros inválidos', detalhes: erros, interpretacao });

    const resultados = await executarBusca(f);
    // Aprendizado: guarda o que o usuário logado pesquisou (alimenta o perfil de interesses).
    if (req.usuario) {
      await query('INSERT INTO buscas (usuario_id, texto, filtros, n_resultados) VALUES ($1, $2, $3, $4)',
        [req.usuario.id, texto.trim().slice(0, 300), JSON.stringify(interpretacao.filtros), resultados.length]);
    }
    res.json({
      texto,
      interpretacao,                 // o que a IA (ou as regras) entendeu
      filtros_aplicados: f,          // o que passou pela validação
      resposta: resumir(f, resultados),
      total: resultados.length,
      resultados,
    });
  } catch (e) { next(e); }
});
