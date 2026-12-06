// Comunicação com a API (Etapa 2). Em desenvolvimento, o Vite repassa /api
// para http://localhost:3000.
const BASE = import.meta.env.VITE_API_URL ?? '/api';

// ----- Sessão (Etapa 7) -----
// O token de login fica no navegador para a pessoa não precisar entrar de
// novo ao recarregar a página. Ele vence em 8 horas.
const CHAVE = 'cityexplorer.token';
let token = null;
try { token = localStorage.getItem(CHAVE); } catch { /* navegador sem armazenamento: só não lembra o login */ }
export function guardarToken(t) {
  token = t;
  try { if (t) localStorage.setItem(CHAVE, t); else localStorage.removeItem(CHAVE); } catch { /* idem */ }
}
export const temToken = () => !!token;

async function pedir(caminho, { metodo = 'GET', corpo } = {}) {
  const headers = {};
  if (corpo !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(BASE + caminho, { method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const dados = r.status === 204 ? {} : await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && token) { guardarToken(null); window.dispatchEvent(new Event('sessao-expirada')); }
    throw new Error(dados.detalhes?.join('; ') || dados.erro || `Erro ${r.status}`);
  }
  return dados;
}

// Converte o estado da tela nos parâmetros que a API entende.
export function montarParametros(origem, f) {
  const p = new URLSearchParams({ lat: origem.lat, lon: origem.lon, raio: f.raio, limite: 50 });
  if (f.categoria) p.set('categoria', f.categoria);
  for (const b of ['pet_friendly', 'area_externa', 'wifi', 'acessivel']) if (f[b]) p.set(b, 'true');
  if (f.perto_de) p.set('perto_de', f.perto_de);
  if (f.preco_max) p.set('preco_max', f.preco_max);
  if (f.aberto) p.set('aberto', f.momento ? new Date(f.momento).toISOString() : 'agora');
  else if (f.aberto_hoje) p.set('aberto_hoje', 'true');
  if (f.termos?.length) p.set('termos', f.termos.join(','));
  return p;
}

export const buscarLugares = (origem, filtros) => pedir(`/estabelecimentos/busca?${montarParametros(origem, filtros)}`);
export const buscarDetalhes = (id) => pedir(`/estabelecimentos/${id}`);
export const buscarCategorias = () => pedir('/categorias');
export const buscarPontos = (o, raio) => pedir(`/pontos-interesse?lat=${o.lat}&lon=${o.lon}&raio=${raio}`);
export const buscaNatural = (texto, origem, raio) =>
  pedir('/busca-natural', { metodo: 'POST', corpo: { texto, lat: origem.lat, lon: origem.lon, raio } });

// Login e cadastro (Etapa 7)
export const entrar = (email, senha) => pedir('/auth/login', { metodo: 'POST', corpo: { email, senha } });
export const cadastrar = (dados) => pedir('/auth/cadastro', { metodo: 'POST', corpo: dados });
export const quemSouEu = () => pedir('/auth/eu');

// Recomendação (Etapa 5) — o usuário vem do token
export const buscarRecomendacoes = (origem, raio = 5000) =>
  pedir(`/recomendacoes?lat=${origem.lat}&lon=${origem.lon}&raio=${raio}&limite=10`);
export const registrarInteracao = (estabelecimentoId, tipo) =>
  pedir('/interacoes', { metodo: 'POST', corpo: { estabelecimento_id: estabelecimentoId, tipo } });

// Roteiros (Etapa 6)
export const gerarRoteiro = (origem, opcoes) =>
  pedir('/roteiros', { metodo: 'POST', corpo: { lat: origem.lat, lon: origem.lon, ...opcoes } });

// Painel administrativo (Etapa 7)
export const meusLocais = () => pedir('/estabelecimentos/meus');
export const salvarLocal = (id, dados) => (id
  ? pedir(`/estabelecimentos/${id}`, { metodo: 'PUT', corpo: dados })
  : pedir('/estabelecimentos', { metodo: 'POST', corpo: dados }));
export const excluirLocal = (id) => pedir(`/estabelecimentos/${id}`, { metodo: 'DELETE' });
export const salvarHorarios = (id, horarios) => pedir(`/estabelecimentos/${id}/horarios`, { metodo: 'PUT', corpo: { horarios } });
export const meusEventos = () => pedir('/eventos/meus');
export const salvarEvento = (id, dados) => (id
  ? pedir(`/eventos/${id}`, { metodo: 'PUT', corpo: dados })
  : pedir('/eventos', { metodo: 'POST', corpo: dados }));
export const excluirEvento = (id) => pedir(`/eventos/${id}`, { metodo: 'DELETE' });

// Pesquisa na web ao vivo (pós-entrega): exige login
export const procurarNaWeb = (texto, origem) =>
  pedir('/busca-web', { metodo: 'POST', corpo: { texto, lat: origem.lat, lon: origem.lon } });

// Endereço digitado -> coordenadas (ponto de partida), restrito a Uberaba
export const geocodificar = (q) => pedir(`/geocodificar?q=${encodeURIComponent(q)}`);
export const sugerirEnderecos = (q) => pedir(`/geocodificar/sugestoes?q=${encodeURIComponent(q)}`);
export const detalhesPonto = (id) => pedir(`/pontos-interesse/${id}`);
// "Este lugar é meu"
export const reivindicar = (id, mensagem) => pedir(`/estabelecimentos/${id}/reivindicar`, { metodo: 'POST', corpo: { mensagem } });
export const listarReivindicacoes = () => pedir('/reivindicacoes');
export const decidirReivindicacao = (id, status) => pedir(`/reivindicacoes/${id}`, { metodo: 'PUT', corpo: { status } });
