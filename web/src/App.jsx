import { useEffect, useState } from 'react';
import { buscarCategorias, buscarLugares, buscarPontos } from './api.js';
import { FraseBusca } from './componentes/FraseBusca.jsx';
import { Lista } from './componentes/Lista.jsx';
import { Detalhes } from './componentes/Detalhes.jsx';
import { Mapa } from './componentes/Mapa.jsx';

// Ponto de partida padrão: centro de Uberaba, onde estão os dados de teste.
const CENTRO = { lat: -19.748, lon: -47.932, rotulo: 'Centro de Uberaba' };

const FILTROS_INICIAIS = {
  categoria: '', raio: 2000, pet_friendly: false, area_externa: false, wifi: false,
  acessivel: false, perto_praca: false, aberto: false, momento: '',
};

export default function App() {
  const [origem, setOrigem] = useState(CENTRO);
  const [filtros, setFiltros] = useState(FILTROS_INICIAIS);
  const [categorias, setCategorias] = useState([]);
  const [resultados, setResultados] = useState(null);
  const [pontos, setPontos] = useState([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [selecionadoId, setSelecionadoId] = useState(null);
  const [avisoLocal, setAvisoLocal] = useState('');

  useEffect(() => {
    buscarCategorias()
      .then((c) => setCategorias(c.categorias.filter((x) => x.tipo === 'estabelecimento').map((x) => x.nome)))
      .catch((e) => setErro(e.message));
  }, []);

  // Refaz a busca sempre que um filtro ou o ponto de partida muda
  // (com uma pequena espera para não disparar uma busca a cada clique rápido).
  useEffect(() => {
    setCarregando(true);
    const t = setTimeout(() => {
      Promise.all([buscarLugares(origem, filtros), buscarPontos(origem, filtros.raio)])
        .then(([b, p]) => { setResultados(b.resultados); setPontos(p.resultados); setErro(''); })
        .catch((e) => setErro(e.message))
        .finally(() => setCarregando(false));
    }, 250);
    return () => clearTimeout(t);
  }, [origem, filtros]);

  const mudar = (parcial) => { setFiltros((f) => ({ ...f, ...parcial })); setSelecionadoId(null); };

  const usarMinhaLocalizacao = () => {
    if (!navigator.geolocation) { setAvisoLocal('Este navegador não informa a localização.'); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => { setOrigem({ lat: pos.coords.latitude, lon: pos.coords.longitude, rotulo: 'Sua localização' }); setAvisoLocal(''); },
      () => setAvisoLocal('Localização não autorizada. Continuando no centro de Uberaba.'),
    );
  };

  return (
    <div className="app">
      <aside className="painel">
        <header className="topo">
          <h1 className="marca">CityExplorer</h1>
          <p className="partida">
            Partindo de: {origem.rotulo}{' '}
            {origem === CENTRO
              ? <button type="button" className="link" onClick={usarMinhaLocalizacao}>usar minha localização</button>
              : <button type="button" className="link" onClick={() => setOrigem(CENTRO)}>voltar ao centro</button>}
          </p>
          {avisoLocal && <p className="aviso">{avisoLocal}</p>}
        </header>

        <FraseBusca filtros={filtros} categorias={categorias} mudar={mudar} />

        <div className="resultados">
          {selecionadoId
            ? <Detalhes id={selecionadoId} voltar={() => setSelecionadoId(null)} />
            : <Lista resultados={resultados} carregando={carregando} erro={erro} selecionar={setSelecionadoId} />}
        </div>

        <footer className="rodape">Versão de desenvolvimento com dados fictícios de teste.</footer>
      </aside>

      <main className="area-mapa">
        <Mapa origem={origem} raio={filtros.raio} resultados={resultados} pontos={pontos}
              selecionadoId={selecionadoId} selecionar={setSelecionadoId} />
        <div className="legenda" aria-hidden="true">
          <span><i className="l-aberto" /> Aberto</span>
          <span><i className="l-fechado" /> Fechado</span>
          <span><i className="l-ponto" /> Praça ou parque</span>
          <span><i className="l-voce" /> Você</span>
        </div>
      </main>
    </div>
  );
}
