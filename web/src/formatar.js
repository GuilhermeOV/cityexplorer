export const distancia = (m) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);

// Artigo certo para a frase ("um bar", "uma cafeteria").
const FEMININAS = ['Cafeteria', 'Pizzaria', 'Sorveteria', 'Lanchonete', 'Balada'];
export const comArtigo = (cat) => `${FEMININAS.includes(cat) ? 'uma' : 'um'} ${cat.toLowerCase()}`;

export const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export const dataHora = (iso) =>
  new Date(iso).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
