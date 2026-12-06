import { comArtigo } from '../formatar.js';

// A busca montada como uma frase. Cada lacuna é um filtro da API.
// Na Etapa 4, a busca em linguagem natural vai preencher estas mesmas lacunas.
const RAIOS = [500, 1000, 2000, 5000];
const CONDICOES = [
  ['pet_friendly', 'aceita pet'],
  ['area_externa', 'tem área externa'],
  ['wifi', 'tem Wi-Fi'],
  ['acessivel', 'é acessível'],
  ['preco_max', 'é em conta'],
  ['aberto', 'está aberto'],
];

const NOMES_PONTO = { praca: 'praça', parque: 'parque', museu: 'museu', igreja: 'igreja', monumento: 'monumento', outro: 'ponto turístico' };

export function FraseBusca({ filtros, categorias, mudar }) {
  // preco_max guarda o número da faixa (2 = em conta); os demais são true/false.
  const alternar = (chave) => mudar({ [chave]: chave === 'preco_max' ? (filtros.preco_max ? 0 : 2) : !filtros[chave] });
  // A IA pode pedir uma distância fora da lista (ex.: 3 km); ela entra na lista.
  const raios = RAIOS.includes(filtros.raio) ? RAIOS : [...RAIOS, filtros.raio].sort((a, b) => a - b);
  const ponto = filtros.perto_de || 'praca';

  return (
    <section className="frase" aria-label="O que você procura">
      <p className="frase-texto">
        Quero{' '}
        <label className="lacuna">
          <span className="sr">Tipo de lugar</span>
          <select value={filtros.categoria} onChange={(e) => mudar({ categoria: e.target.value })}>
            <option value="">qualquer lugar</option>
            {categorias.map((c) => <option key={c} value={c}>{comArtigo(c)}</option>)}
          </select>
        </label>{' '}
        a até{' '}
        <label className="lacuna">
          <span className="sr">Distância máxima</span>
          <select value={filtros.raio} onChange={(e) => mudar({ raio: Number(e.target.value) })}>
            {raios.map((r) => <option key={r} value={r}>{r < 1000 ? `${r} m` : `${r / 1000} km`}</option>)}
          </select>
        </label>{' '}
        daqui, que…
      </p>

      <div className="condicoes" role="group" aria-label="Condições">
        {CONDICOES.map(([chave, texto]) => (
          <button key={chave} type="button" className="condicao" aria-pressed={!!filtros[chave]} onClick={() => alternar(chave)}>
            {texto}
          </button>
        ))}
        <button type="button" className="condicao" aria-pressed={!!filtros.perto_de}
                onClick={() => mudar({ perto_de: filtros.perto_de ? '' : 'praca' })}>
          fica perto de {NOMES_PONTO[ponto]}
        </button>
        <button type="button" className="condicao" aria-pressed={!!filtros.aberto_hoje}
                onClick={() => mudar({ aberto_hoje: !filtros.aberto_hoje, aberto: false })}>
          abre hoje
        </button>
      </div>

      {filtros.termos?.length > 0 && (
        <div className="termos" aria-label="O que o lugar deve ter">
          <span className="nota">que tenha:</span>
          {filtros.termos.map((t) => (
            <button key={t} type="button" className="etiqueta removivel" title="Tirar este termo"
                    onClick={() => mudar({ termos: filtros.termos.filter((x) => x !== t) })}>
              {t} ×
            </button>
          ))}
        </div>
      )}

      {filtros.aberto && (
        <div className="quando">
          <label>
            <input type="radio" name="quando" checked={!filtros.momento} onChange={() => mudar({ momento: '' })} /> agora
          </label>
          <label>
            <input type="radio" name="quando" checked={!!filtros.momento}
                   onChange={() => mudar({ momento: '2026-10-10T21:00' })} /> em
          </label>
          <input type="datetime-local" aria-label="Data e hora" value={filtros.momento}
                 disabled={!filtros.momento} onChange={(e) => mudar({ momento: e.target.value })} />
        </div>
      )}
    </section>
  );
}
