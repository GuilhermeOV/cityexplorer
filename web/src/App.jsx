import { useEffect, useState } from 'react';
import {
  buscarCategorias, buscarLugares, buscarPontos, buscaNatural, buscarRecomendacoes, registrarInteracao,
  gerarRoteiro, guardarToken, quemSouEu, temToken,
} from './api.js';
import { Roteiro } from './componentes/Roteiro.jsx';
import { ParaVoce } from './componentes/ParaVoce.jsx';
import { BuscaNatural } from './componentes/BuscaNatural.jsx';
import { FraseBusca } from './componentes/FraseBusca.jsx';
import { Lista } from './componentes/Lista.jsx';
import { Detalhes } from './componentes/Detalhes.jsx';
import { Mapa } from './componentes/Mapa.jsx';
import { Entrar } from './componentes/Entrar.jsx';
import { Painel } from './componentes/Painel.jsx';

// Ponto de partida padrão: centro de Uberaba, onde estão os dados de teste.
const CENTRO = { lat: -19.748, lon: -47.932, rotulo: 'Centro de Uberaba' };

const FILTROS_INICIAIS = {
  categoria: '', raio: 2000, pet_friendly: false, area_externa: false, wifi: false,
  acessivel: false, perto_de: '', preco_max: 0, aberto: false, momento: '',
};

// ISO -> valor do campo <input type="datetime-local"> (hora local do navegador)
function paraCampoDataHora(iso) {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export default function App() {
  const [origem, setOrigem] = useState(CENTRO);
  const [filtros, setFiltros] = useState(FILTROS_INICIAIS);
  const [todasCategorias, setTodasCategorias] = useState([]);
  const [resultados, setResultados] = useState(null);
  const [pontos, setPontos] = useState([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [selecionadoId, setSelecionadoId] = useState(null);
  const [avisoLocal, setAvisoLocal] = useState('');
  const [modo, setModo] = useState('buscar');              // 'buscar' | 'paravoce' | 'roteiro' | 'painel'

  const categorias = todasCategorias.filter((x) => x.tipo === 'estabelecimento').map((x) => x.nome);

  useEffect(() => {
    buscarCategorias().then((c) => setTodasCategorias(c.categorias)).catch((e) => setErro(e.message));
  }, []);

  // ----- Sessão (Etapa 7) -----
  const [usuario, setUsuario] = useState(null);
  const [mostrarEntrar, setMostrarEntrar] = useState(false);
  useEffect(() => {
    if (temToken()) quemSouEu().then((r) => setUsuario(r.usuario)).catch(() => setUsuario(null));
    const expirou = () => { setUsuario(null); setModo('buscar'); };
    window.addEventListener('sessao-expirada', expirou);
    return () => window.removeEventListener('sessao-expirada', expirou);
  }, []);
  const aoEntrar = ({ token, usuario: u }) => {
    guardarToken(token); setUsuario(u); setMostrarEntrar(false);
    setRecs(null); setRoteiro(null);
    if (u.papel !== 'usuario') setModo('painel');
  };
  const sair = () => { guardarToken(null); setUsuario(null); setRecs(null); setRoteiro(null); setModo('buscar'); setSelecionadoId(null); };
  const ehEquipe = usuario && usuario.papel !== 'usuario';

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

  // ----- Aba "Para você" (Etapa 5) -----
  const [recs, setRecs] = useState(null);
  const [carregandoRecs, setCarregandoRecs] = useState(false);
  const [erroRecs, setErroRecs] = useState('');
  const RAIO_RECS = 5000;

  const carregarRecs = () => {
    if (!usuario) return;
    setCarregandoRecs(true);
    buscarRecomendacoes(origem, RAIO_RECS)
      .then((r) => { setRecs(r); setErroRecs(''); })
      .catch((e) => setErroRecs(e.message))
      .finally(() => setCarregandoRecs(false));
  };
  useEffect(() => { if (modo === 'paravoce') carregarRecs(); }, [modo, usuario, origem]); // eslint-disable-line

  const curtir = async (id) => { await registrarInteracao(id, 'curtiu').catch(() => {}); carregarRecs(); };
  // Abrir os detalhes de uma recomendação conta como "visualizou" (sinal fraco).
  const abrirRecomendacao = (id) => { setSelecionadoId(id); registrarInteracao(id, 'visualizou').catch(() => {}); };

  // ----- Aba "Roteiro" (Etapa 6) -----
  const [roteiro, setRoteiro] = useState(null);
  const [carregandoRoteiro, setCarregandoRoteiro] = useState(false);
  const [erroRoteiro, setErroRoteiro] = useState('');
  const montarRoteiro = (opcoes) => {
    setCarregandoRoteiro(true); setSelecionadoId(null);
    gerarRoteiro(origem, opcoes)
      .then((r) => { setRoteiro(r); setErroRoteiro(''); })
      .catch((e) => setErroRoteiro(e.message))
      .finally(() => setCarregandoRoteiro(false));
  };

  // ----- Painel (Etapa 7) -----
  const [locaisPainel, setLocaisPainel] = useState([]);
  const [cliqueMapa, setCliqueMapa] = useState(null);

  // ----- Busca em linguagem natural (Etapa 4) -----
  const [natural, setNatural] = useState(null);
  const [interpretando, setInterpretando] = useState(false);

  const mudar = (parcial) => { setFiltros((f) => ({ ...f, ...parcial })); setSelecionadoId(null); setNatural(null); };

  // A API devolve os filtros entendidos e a tela preenche a frase com eles.
  const interpretarTexto = async (texto) => {
    setInterpretando(true);
    try {
      const r = await buscaNatural(texto, origem, filtros.raio);
      const f = r.filtros_aplicados;
      const agora = r.interpretacao.filtros.aberto === 'agora';
      setFiltros({
        ...FILTROS_INICIAIS,
        categoria: f.categoria ?? '', raio: f.raio,
        pet_friendly: !!f.pet_friendly, area_externa: !!f.area_externa, wifi: !!f.wifi, acessivel: !!f.acessivel,
        perto_de: f.perto_de ?? '', preco_max: f.preco_max ?? 0,
        aberto: !!f.aberto, momento: f.aberto && !agora ? paraCampoDataHora(f.aberto) : '',
      });
      setSelecionadoId(null);
      setNatural(r);
    } catch (e) {
      setNatural({ erro: e.message });
    } finally { setInterpretando(false); }
  };

  const usarMinhaLocalizacao = () => {
    if (!navigator.geolocation) { setAvisoLocal('Este navegador não informa a localização.'); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => { setOrigem({ lat: pos.coords.latitude, lon: pos.coords.longitude, rotulo: 'Sua localização' }); setAvisoLocal(''); },
      () => setAvisoLocal('Localização não autorizada. Continuando no centro de Uberaba.'),
    );
  };

  const trocarModo = (m) => { setModo(m); setSelecionadoId(null); setCliqueMapa(null); };
  const pedirLogin = (
    <div className="pedir-login">
      <p>Entre na sua conta para ver sugestões feitas para você e montar roteiros com o seu gosto.</p>
      <button type="button" className="botao" onClick={() => setMostrarEntrar(true)}>Entrar ou criar conta</button>
    </div>
  );

  let conteudo;
  if (selecionadoId && modo !== 'painel') conteudo = <Detalhes id={selecionadoId} voltar={() => setSelecionadoId(null)} />;
  else if (modo === 'buscar') conteudo = <Lista resultados={resultados} carregando={carregando} erro={erro} selecionar={setSelecionadoId} />;
  else if (modo === 'painel') {
    conteudo = ehEquipe
      ? <Painel usuario={usuario} categorias={todasCategorias} cliqueMapa={cliqueMapa} mostrarNoMapa={setLocaisPainel} />
      : pedirLogin;
  } else if (!usuario) conteudo = pedirLogin;
  else if (modo === 'roteiro') {
    conteudo = <Roteiro gerar={montarRoteiro} roteiro={roteiro} carregando={carregandoRoteiro} erro={erroRoteiro} selecionar={setSelecionadoId} />;
  } else {
    conteudo = <ParaVoce dados={recs} carregando={carregandoRecs} erro={erroRecs} selecionar={abrirRecomendacao} curtir={curtir} />;
  }

  const noMapa = modo === 'buscar' ? resultados
    : modo === 'roteiro' ? roteiro?.paradas.map((p) => ({ ...p, aberto: true }))
    : modo === 'painel' ? locaisPainel.map((l) => ({ ...l, aberto: l.aberto_agora, horario_informado: l.horarios.length > 0 }))
    : recs?.resultados.map((r) => ({ ...r, aberto: r.aberto_agora }));

  return (
    <div className="app">
      <aside className="painel">
        <header className="topo">
          <div className="topo-linha">
            <h1 className="marca">CityExplorer</h1>
            {usuario
              ? <span className="sessao">Olá, {usuario.nome.split(' ')[0]} · <button type="button" className="link" onClick={sair}>Sair</button></span>
              : <button type="button" className="link" onClick={() => setMostrarEntrar(true)}>Entrar</button>}
          </div>
          <p className="partida">
            Partindo de: {origem.rotulo}{' '}
            {origem === CENTRO
              ? <button type="button" className="link" onClick={usarMinhaLocalizacao}>usar minha localização</button>
              : <button type="button" className="link" onClick={() => setOrigem(CENTRO)}>voltar ao centro</button>}
          </p>
          {avisoLocal && <p className="aviso">{avisoLocal}</p>}
        </header>

        <nav className="abas" aria-label="Modo">
          <button type="button" aria-pressed={modo === 'buscar'} onClick={() => trocarModo('buscar')}>Buscar</button>
          <button type="button" aria-pressed={modo === 'paravoce'} onClick={() => trocarModo('paravoce')}>Para você</button>
          <button type="button" aria-pressed={modo === 'roteiro'} onClick={() => trocarModo('roteiro')}>Roteiro</button>
          {ehEquipe && <button type="button" aria-pressed={modo === 'painel'} onClick={() => trocarModo('painel')}>Painel</button>}
        </nav>

        {modo === 'buscar' && (
          <>
            <BuscaNatural aoInterpretar={interpretarTexto} carregando={interpretando} retorno={natural} />
            <FraseBusca filtros={filtros} categorias={categorias} mudar={mudar} />
          </>
        )}

        <div className="resultados">{conteudo}</div>

        <footer className="rodape">Lugares reais de Uberaba: © colaboradores do OpenStreetMap (ODbL). Lugares com o selo <span className="selo-ficticio">fictício</span> são dados de teste.</footer>
      </aside>

      <main className="area-mapa">
        <Mapa origem={origem} raio={modo === 'buscar' ? filtros.raio : modo === 'roteiro' ? 3000 : RAIO_RECS}
              resultados={noMapa}
              rota={modo === 'roteiro' ? roteiro?.paradas : null}
              pontos={pontos}
              aoClicar={modo === 'painel' ? (lat, lon) => setCliqueMapa({ lat, lon, t: Date.now() }) : null}
              marcador={modo === 'painel' ? cliqueMapa : null}
              selecionadoId={selecionadoId} selecionar={modo === 'painel' ? () => {} : setSelecionadoId} />
        <div className="legenda" aria-hidden="true">
          <span><i className="l-aberto" /> Aberto</span>
          <span><i className="l-fechado" /> Fechado</span>
          <span><i className="l-sem" /> Horário não informado</span>
          <span><i className="l-ponto" /> Praça ou parque</span>
          <span><i className="l-voce" /> Você</span>
        </div>
      </main>

      {mostrarEntrar && (
        <Entrar categorias={todasCategorias.filter((c) => c.tipo === 'estabelecimento')} aoEntrar={aoEntrar} fechar={() => setMostrarEntrar(false)} />
      )}
    </div>
  );
}
