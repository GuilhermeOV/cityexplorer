import { useEffect, useState } from 'react';
import { detalhesPonto } from '../api.js';
import { Icone } from './Icones.jsx';
import { CartaoLugar } from './CartaoLugar.jsx';

// Detalhe de um ponto de interesse (praça, parque, museu, igreja...):
// mesmo que a fonte traga pouco, mostra o nome, o tipo, de onde veio o dado,
// como chegar e o que há perto dali.
const TIPO = { praca: 'Praça', parque: 'Parque', museu: 'Museu', igreja: 'Igreja', monumento: 'Monumento', outro: 'Ponto de interesse' };
const ORIGEM = { ficticio: 'dados de teste (fictício)', openstreetmap: 'OpenStreetMap (© colaboradores, ODbL)', painel: 'cadastrado no CityExplorer' };

export function DetalhesPonto({ id, voltar, selecionarLugar }) {
  const [p, setP] = useState(null);
  const [erro, setErro] = useState('');
  useEffect(() => { setP(null); detalhesPonto(id).then(setP).catch((e) => setErro(e.message)); }, [id]);

  if (erro) return <p className="aviso erro" role="alert">{erro}</p>;
  if (!p) return <div className="esqueleto" aria-hidden="true"><i /></div>;
  const mapa = `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lon}#map=18/${p.lat}/${p.lon}`;

  return (
    <article className="detalhes" style={{ '--cor-cat': '#6b8f71' }}>
      <button type="button" className="voltar" onClick={voltar}><Icone nome="voltar" tamanho={16} /> Voltar</button>
      <header className="det-topo">
        <span className="selo-cat" style={{ width: 56, height: 56, background: '#6b8f7120', color: '#4f7356' }}><Icone nome="local" tamanho={28} /></span>
        <div>
          <h2>{p.nome}{p.fonte === 'ficticio' && <> <span className="selo-ficticio">fictício</span></>}</h2>
          <p className="det-sub">{TIPO[p.tipo] ?? 'Ponto de interesse'}{['praca', 'parque'].includes(p.tipo) ? ' · espaço público' : ''}</p>
        </div>
      </header>
      {p.descricao && !p.descricao.startsWith('Lugar real de Uberaba') && <p>{p.descricao}</p>}
      <div className="det-contato">
        <span><Icone nome="local" tamanho={16} /> {p.lat.toFixed(5)}, {p.lon.toFixed(5)}</span>
        <a href={mapa} target="_blank" rel="noreferrer"><Icone nome="link" tamanho={15} /> ver no OpenStreetMap</a>
      </div>

      <h3>Perto daqui (até 400 m)</h3>
      {p.estabelecimentos_perto.length === 0
        ? <p className="nota">Nenhum estabelecimento cadastrado perto deste ponto.</p>
        : <div className="cartoes">
            {p.estabelecimentos_perto.map((l) => <CartaoLugar key={l.id} lugar={l} aoAbrir={selecionarLugar} />)}
          </div>}

      <h3>De onde vêm estas informações</h3>
      <p className="nota">Origem: {ORIGEM[p.fonte] ?? p.fonte}. Pontos de interesse não têm horário de funcionamento cadastrado.</p>
    </article>
  );
}
