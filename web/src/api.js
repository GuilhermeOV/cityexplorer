// Comunicação com a API (Etapa 2). Em desenvolvimento, o Vite repassa /api
// para http://localhost:3000.
const BASE = import.meta.env.VITE_API_URL ?? '/api';

async function pedir(caminho, opcoes) {
  const r = await fetch(BASE + caminho, opcoes);
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = corpo.detalhes?.join('; ') || corpo.erro || `Erro ${r.status}`;
    throw new Error(msg);
  }
  return corpo;
}

// Converte o estado da tela nos parâmetros que a API entende.
export function montarParametros(origem, f) {
  const p = new URLSearchParams({ lat: origem.lat, lon: origem.lon, raio: f.raio, limite: 50 });
  if (f.categoria) p.set('categoria', f.categoria);
  for (const b of ['pet_friendly', 'area_externa', 'wifi', 'acessivel']) if (f[b]) p.set(b, 'true');
  if (f.perto_de) p.set('perto_de', f.perto_de);
  if (f.preco_max) p.set('preco_max', f.preco_max);
  if (f.aberto) p.set('aberto', f.momento ? new Date(f.momento).toISOString() : 'agora');
  return p;
}

export const buscarLugares = (origem, filtros) => pedir(`/estabelecimentos/busca?${montarParametros(origem, filtros)}`);
export const buscarDetalhes = (id) => pedir(`/estabelecimentos/${id}`);
export const buscarCategorias = () => pedir('/categorias');
export const buscarPontos = (o, raio) => pedir(`/pontos-interesse?lat=${o.lat}&lon=${o.lon}&raio=${raio}`);
export const buscaNatural = (texto, origem, raio) => pedir('/busca-natural', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ texto, lat: origem.lat, lon: origem.lon, raio }),
});

// Recomendação (Etapa 5)
export const listarUsuarios = () => pedir('/usuarios');
export const buscarRecomendacoes = (usuarioId, origem, raio = 5000) =>
  pedir(`/recomendacoes?usuario_id=${usuarioId}&lat=${origem.lat}&lon=${origem.lon}&raio=${raio}&limite=10`);
export const registrarInteracao = (usuarioId, estabelecimentoId, tipo) => pedir('/interacoes', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ usuario_id: usuarioId, estabelecimento_id: estabelecimentoId, tipo }),
});

// Roteiros (Etapa 6)
export const gerarRoteiro = (usuarioId, origem, opcoes) => pedir('/roteiros', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ usuario_id: usuarioId, lat: origem.lat, lon: origem.lon, ...opcoes }),
});
