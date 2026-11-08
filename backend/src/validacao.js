// Validação dos filtros de busca: a "lista fechada de filtros" no nível da API.
// Só os filtros abaixo são aceitos, cada um com o seu tipo e limite.
// Na Etapa 4, o que o modelo de linguagem devolver passará por AQUI antes
// de chegar ao banco. Se a IA inventar um filtro ou um valor absurdo,
// ele é recusado.

export const TIPOS_PONTO = ['praca', 'parque', 'museu', 'monumento', 'igreja', 'outro'];
const BOOLEANOS = ['pet_friendly', 'area_externa', 'wifi', 'acessivel'];
const ACEITOS = ['lat', 'lon', 'raio', 'categoria', 'perto_de', 'aberto', 'preco_max', 'limite', ...BOOLEANOS];

function numero(valor, nome, min, max, erros) {
  const n = Number(valor);
  if (valor === undefined || valor === '' || Number.isNaN(n)) { erros.push(`${nome} deve ser um número`); return null; }
  if (n < min || n > max) { erros.push(`${nome} deve estar entre ${min} e ${max}`); return null; }
  return n;
}

function booleano(valor, nome, erros) {
  if (valor === 'true' || valor === true) return true;
  if (valor === 'false' || valor === false) return false;
  erros.push(`${nome} deve ser true ou false`);
  return null;
}

/**
 * Converte os parâmetros recebidos em filtros validados.
 * @param {object} entrada  parâmetros da URL (req.query) ou, na Etapa 4, a saída da IA
 * @param {string[]} categoriasValidas  nomes de categoria que existem no banco
 * @returns {{filtros: object, erros: string[]}}
 */
export function validarBusca(entrada, categoriasValidas) {
  const erros = [];
  const f = {};

  const desconhecidos = Object.keys(entrada).filter((k) => !ACEITOS.includes(k));
  if (desconhecidos.length) erros.push(`filtros não reconhecidos: ${desconhecidos.join(', ')}`);

  // Localização é obrigatória: toda busca parte de "onde o usuário está".
  f.lat = numero(entrada.lat, 'lat', -90, 90, erros);
  f.lon = numero(entrada.lon, 'lon', -180, 180, erros);
  f.raio = entrada.raio === undefined ? 2000 : numero(entrada.raio, 'raio', 100, 20000, erros);
  f.limite = entrada.limite === undefined ? 20 : numero(entrada.limite, 'limite', 1, 50, erros);

  if (entrada.categoria !== undefined && entrada.categoria !== '') {
    const achada = categoriasValidas.find((c) => c.toLowerCase() === String(entrada.categoria).toLowerCase());
    if (!achada) erros.push(`categoria inválida; use uma de: ${categoriasValidas.join(', ')}`);
    else f.categoria = achada;
  }

  for (const nome of BOOLEANOS) {
    if (entrada[nome] !== undefined && entrada[nome] !== '') f[nome] = booleano(entrada[nome], nome, erros);
  }

  if (entrada.preco_max !== undefined && entrada.preco_max !== '') {
    f.preco_max = numero(entrada.preco_max, 'preco_max', 1, 4, erros);
  }

  if (entrada.perto_de !== undefined && entrada.perto_de !== '') {
    if (!TIPOS_PONTO.includes(entrada.perto_de)) erros.push(`perto_de inválido; use uma de: ${TIPOS_PONTO.join(', ')}`);
    else f.perto_de = entrada.perto_de;
  }

  // "aberto" aceita a palavra "agora" ou uma data/hora ISO (útil para testes:
  // "aberto no sábado às 21h").
  if (entrada.aberto !== undefined && entrada.aberto !== '') {
    if (entrada.aberto === 'agora') f.aberto = new Date().toISOString();
    else if (!Number.isNaN(Date.parse(entrada.aberto))) f.aberto = new Date(entrada.aberto).toISOString();
    else erros.push('aberto deve ser "agora" ou uma data/hora ISO (ex.: 2026-10-10T21:00:00-03:00)');
  }

  return { filtros: f, erros };
}
