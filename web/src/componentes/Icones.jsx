// Ícones simples em SVG (traço), um por categoria, e cores por categoria.
// Desenhados aqui para não depender de biblioteca externa.
export const COR_CATEGORIA = {
  Bar: '#e0661b', Cafeteria: '#7a5230', Restaurante: '#0f7c8c',
  Pizzaria: '#c0322b', Sorveteria: '#c0368f', Lanchonete: '#b88207', Balada: '#6b3fd0',
};
export const corDe = (cat) => COR_CATEGORIA[cat] ?? '#4b5d61';

const P = {
  Bar: 'M6 7h9v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V7Zm9 3h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-2M6 7c0-2 1.5-3 3-3 .8-1 2-1.4 3.2-1 1.3-.6 2.8.2 2.8 2V7M9 11v5M12 11v5',
  Cafeteria: 'M5 10h11v4a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5v-4Zm11 1h1.5a2.5 2.5 0 0 1 0 5H16M8 3c0 1.5 1 1.5 1 3M12 3c0 1.5 1 1.5 1 3',
  Restaurante: 'M7 3v8a2 2 0 0 0 2 2v8M5 3v5a2 2 0 0 0 2 2M9 3v5a2 2 0 0 1-2 2M17 21V3c-2 0-3.5 2.5-3.5 6S15 13 17 13',
  Pizzaria: 'M12 3 3 19c5.5 2.7 12.5 2.7 18 0L12 3Zm0 0M8.5 13h.01M13 15h.01M11.5 10h.01M5.5 16c4 1.8 9 1.8 13 0',
  Sorveteria: 'M8 11a4 4 0 1 1 8 0H8Zm0 0 4 10 4-10M9 7.5A3 3 0 0 1 12 5a3 3 0 0 1 3 2.5',
  Lanchonete: 'M4 11a8 6 0 0 1 16 0H4Zm-1 3h18M4 17h16a1 1 0 0 1-1 2H5a1 1 0 0 1-1-2ZM9 8h.01M13 7h.01',
  Balada: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm11-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM9 9l11-2',
  lupa: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm9 3-4.5-4.5',
  local: 'M12 21s-7-6.2-7-11a7 7 0 1 1 14 0c0 4.8-7 11-7 11Zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  web: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3.6 9h16.8M3.6 15h16.8M12 3c2.3 2.5 3.5 5.5 3.5 9s-1.2 6.5-3.5 9c-2.3-2.5-3.5-5.5-3.5-9S9.7 5.5 12 3Z',
  coracao: 'M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.6 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z',
  estrela: 'm12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z',
  rota: 'M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm12-10a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM6 15V9a4 4 0 0 1 4-4h2M18 9v6a4 4 0 0 1-4 4h-2',
  painel: 'M4 4h7v7H4V4Zm9 0h7v4h-7V4Zm0 6h7v10h-7V10ZM4 13h7v7H4v-7Z',
  ajustes: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4',
  relogio: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v4.5l3 2',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  voltar: 'M15 18 9 12l6-6',
  fechar: 'M6 6l12 12M18 6 6 18',
};

export function Icone({ nome, tamanho = 20, cor = 'currentColor', titulo }) {
  const d = P[nome] ?? P.Restaurante;
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="none" stroke={cor} strokeWidth="1.8"
         strokeLinecap="round" strokeLinejoin="round" aria-hidden={titulo ? undefined : true} role={titulo ? 'img' : undefined}>
      {titulo && <title>{titulo}</title>}
      <path d={d} />
    </svg>
  );
}

// Selo redondo colorido com o ícone da categoria (usado nos cartões)
export function SeloCategoria({ categoria, tamanho = 44 }) {
  const cor = corDe(categoria);
  return (
    <span className="selo-cat" style={{ width: tamanho, height: tamanho, background: `${cor}18`, color: cor }}>
      <Icone nome={categoria} tamanho={tamanho * 0.52} />
    </span>
  );
}
