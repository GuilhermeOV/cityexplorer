import { useEffect, useState } from 'react';
import {
  buscarCategorias, buscarLugares, buscarPontos, buscaNatural, buscarRecomendacoes, registrarInteracao,
  gerarRoteiro, guardarToken, quemSouEu, temToken, procurarNaWeb, geocodificar, sugerirEnderecos,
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
import { DetalhesPonto } from './componentes/DetalhesPonto.jsx';
import { Icone, COR_CATEGORIA } from './componentes/Icones.jsx';

// Ponto de partida padrão: centro de Uberaba.
const CENTRO = { lat: -19.748, lon: -47.932, rotulo: 'Centro de Uberaba' };

const FILTROS_INICIAIS = {
  categoria: '', raio: 2000, pet_friendly: false, area_externa: false, wifi: false,
  acessivel: false, perto_de: '', preco_max: 0, aberto: false, momento: '', aberto_hoje: false, termos: [],
};

// ISO -> valor do campo <input type="datetime-local"> (hora local do navegador)
function paraCampoDataHora(iso) {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

const ABAS = [
  ['buscar', 'Explorar', 'lupa'], ['paravoce', 'Para você', 'estrela'], ['roteiro', 'Roteiro', 'rota'],
];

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
  const [pontoId, setPontoId] = useState(null);           // praça/parque/museu aberto no painel
  const [modo, setModo] = useState('buscar');              // 'buscar' | 'paravoce' | 'roteiro' | 'painel'

  const categorias = todasCategorias.filter((x) => x.tipo === 'estabelecimento').map((x) => x.nome);

  useEffect(() => {
    buscarCategorias().then((c) => setTodasCategorias(c.categorias)).catch((e) => setErro(e.message));
  }, []);

  // ----- Sessão -----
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

  // Refaz a busca sempre que um filtro ou o ponto de partida muda.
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

  // ----- Para você (recomendação + o que aprendeu) -----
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
  useEffect(() => { if (usuario) carregarRecs(); }, [usuario, origem]); // eslint-disable-line
  useEffect(() => { if (modo === 'paravoce') carregarRecs(); }, [modo]); // eslint-disable-line
  const curtir = async (id) => { await registrarInteracao(id, 'curtiu').catch(() => {}); carregarRecs(); };
  const abrirLugar = (id) => { setPontoId(null); setSelecionadoId(id); if (usuario) registrarInteracao(id, 'visualizou').catch(() => {}); };

  // sugestões de busca vindas do que o sistema aprendeu
  const nomeInteresse = (chave) => (chave.startsWith('tag:') ? chave.slice(4)
    : chave.startsWith('cat:') ? todasCategorias.find((c) => String(c.id) === chave.slice(4))?.nome?.toLowerCase() : null);
  const sugestoes = [...new Set((recs?.interesses ?? []).map((i) => nomeInteresse(i.chave)).filter(Boolean))].slice(0, 5);

  // ----- Roteiro -----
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

  // ----- Painel -----
  const [locaisPainel, setLocaisPainel] = useState([]);
  const [cliqueMapa, setCliqueMapa] = useState(null);

  // ----- Busca em linguagem natural + pesquisa na web -----
  const [natural, setNatural] = useState(null);
  const [interpretando, setInterpretando] = useState(false);
  const [web, setWeb] = useState(null);

  const mudar = (parcial) => { setFiltros((f) => ({ ...f, ...parcial })); setSelecionadoId(null); setNatural(null); setWeb(null); };

  const interpretarTexto = async (texto) => {
    setModo('buscar');
    setInterpretando(true); setWeb(null);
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
        aberto_hoje: !!f.aberto_hoje, termos: f.termos ?? [],
      });
      setSelecionadoId(null);
      setNatural(r);
      if (usuario) carregarRecs();             // a busca entra no perfil: atualiza o "aprendi"
    } catch (e) {
      setNatural({ erro: e.message });
    } finally { setInterpretando(false); }
  };

  const pesquisarWeb = async (texto) => {
    setWeb({ carregando: true });
    try { setWeb({ dados: await procurarNaWeb(texto, origem) }); } catch (e) { setWeb({ erro: e.message }); }
  };

  // ----- Ponto de partida -----
  // O navegador do computador não tem GPS: estima a posição pelo IP e pelas
  // redes Wi-Fi, e pode errar por quilômetros. Por isso mostramos a margem de
  // erro e damos duas alternativas: clicar no mapa ou digitar um endereço.
  const [menuLocal, setMenuLocal] = useState(false);
  const [escolhendoNoMapa, setEscolhendoNoMapa] = useState(false);
  const [endereco, setEndereco] = useState('');
  const [buscandoEndereco, setBuscandoEndereco] = useState(false);
  const [sugEndereco, setSugEndereco] = useState([]);       // autocompletar: ruas, bairros, lugares
  const [sugAtiva, setSugAtiva] = useState(-1);
  useEffect(() => {
    const q = endereco.trim();
    if (q.length < 3) { setSugEndereco([]); return undefined; }
    const t = setTimeout(() => sugerirEnderecos(q).then((r) => { setSugEndereco(r.sugestoes); setSugAtiva(-1); }).catch(() => setSugEndereco([])), 250);
    return () => clearTimeout(t);
  }, [endereco]);
  const escolherSugestao = (s) => {
    // rua escolhida com número digitado ("Mario Vinicius, 713"): procura o número nessa rua
    const numero = endereco.match(/\b\d{1,5}\b/)?.[0];
    if (numero && s.tipo === 'rua') {
      setSugEndereco([]); setBuscandoEndereco(true);
      geocodificar(`${s.nome}, ${numero}`)
        .then((r) => { setOrigem({ lat: r.lat, lon: r.lon, rotulo: r.aproximado ? s.nome : `${s.nome}, ${numero}` }); setAvisoLocal(r.aviso ?? ''); setMenuLocal(false); setEndereco(''); })
        .catch((err) => setAvisoLocal(err.message)).finally(() => setBuscandoEndereco(false));
      return;
    }
    setOrigem({ lat: s.lat, lon: s.lon, rotulo: s.nome });
    setAvisoLocal(''); setMenuLocal(false); setEndereco(''); setSugEndereco([]);
  };
  const teclaEndereco = (e) => {
    if (!sugEndereco.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setSugAtiva((i) => (i + 1) % sugEndereco.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSugAtiva((i) => (i <= 0 ? sugEndereco.length - 1 : i - 1)); }
    else if (e.key === 'Enter' && sugAtiva >= 0) { e.preventDefault(); escolherSugestao(sugEndereco[sugAtiva]); }
    else if (e.key === 'Escape') setSugEndereco([]);
  };
  const formatarPrecisao = (m) => (m >= 1000 ? `~${(m / 1000).toFixed(1).replace('.', ',')} km` : `~${Math.round(m)} m`);

  const usarMinhaLocalizacao = () => {
    if (!navigator.geolocation) { setAvisoLocal('Este navegador não informa a localização.'); return; }
    setAvisoLocal('Obtendo sua localização…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const precisao = pos.coords.accuracy;
        setOrigem({ lat: pos.coords.latitude, lon: pos.coords.longitude, precisao, rotulo: `Sua localização (precisão ${formatarPrecisao(precisao)})` });
        setAvisoLocal(precisao > 300
          ? 'Sem GPS, o navegador estima a posição pela internet e pode errar bastante. Se não for aqui, escolha no mapa ou digite o endereço.'
          : '');
        setMenuLocal(precisao > 300);
      },
      () => setAvisoLocal('Localização não autorizada. Escolha no mapa ou digite um endereço.'),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  };
  const escolherNoMapa = () => { setEscolhendoNoMapa(true); setMenuLocal(false); setAvisoLocal('Clique no mapa no ponto de onde você vai sair.'); };
  const usarEndereco = async (e) => {
    e.preventDefault();
    setBuscandoEndereco(true);
    try {
      const r = await geocodificar(endereco);
      setOrigem({ lat: r.lat, lon: r.lon, rotulo: r.rotulo });
      setAvisoLocal(r.aviso ?? ''); setMenuLocal(false); setEndereco(''); setSugEndereco([]);
    } catch (err) { setAvisoLocal(err.message); } finally { setBuscandoEndereco(false); }
  };

  const trocarModo = (m) => { setModo(m); setSelecionadoId(null); setPontoId(null); setCliqueMapa(null); };
  const pedirLogin = (
    <div className="pedir-login">
      <Icone nome="estrela" tamanho={28} />
      <p>Entre para ver sugestões feitas para você, que melhoram a cada busca, e montar roteiros com o seu gosto.</p>
      <button type="button" className="botao" onClick={() => setMostrarEntrar(true)}>Entrar ou criar conta</button>
    </div>
  );

  let conteudo;
  if (pontoId && modo !== 'painel') conteudo = <DetalhesPonto id={pontoId} voltar={() => setPontoId(null)} selecionarLugar={abrirLugar} />;
  else if (selecionadoId && modo !== 'painel') conteudo = <Detalhes id={selecionadoId} voltar={() => setSelecionadoId(null)} usuario={usuario} pedirLogin={() => setMostrarEntrar(true)} />;
  else if (modo === 'buscar') {
    conteudo = (
      <>
        <BuscaNatural aoInterpretar={interpretarTexto} carregando={interpretando} retorno={natural} sugestoes={sugestoes}
          web={web} aoProcurarWeb={pesquisarWeb} logado={!!usuario} pedirLogin={() => setMostrarEntrar(true)} selecionar={abrirLugar} />
        <details className="ajustes">
          <summary><Icone nome="ajustes" tamanho={16} /> Ajustar filtros</summary>
          <FraseBusca filtros={filtros} categorias={categorias} mudar={mudar} />
        </details>
        <Lista resultados={resultados} carregando={carregando} erro={erro} selecionar={abrirLugar} termos={filtros.termos} selecionadoId={selecionadoId} />
      </>
    );
  } else if (modo === 'painel') {
    conteudo = ehEquipe
      ? <Painel usuario={usuario} categorias={todasCategorias} cliqueMapa={cliqueMapa} mostrarNoMapa={setLocaisPainel} />
      : pedirLogin;
  } else if (!usuario) conteudo = pedirLogin;
  else if (modo === 'roteiro') {
    conteudo = <Roteiro gerar={montarRoteiro} roteiro={roteiro} carregando={carregandoRoteiro} erro={erroRoteiro} selecionar={setSelecionadoId} />;
  } else {
    conteudo = <ParaVoce dados={recs} carregando={carregandoRecs} erro={erroRecs} selecionar={abrirLugar} curtir={curtir}
                         categorias={todasCategorias} buscar={interpretarTexto} />;
  }

  const webNoMapa = modo === 'buscar' && web?.dados ? web.dados.resultados : [];
  const noMapa = modo === 'buscar' ? [...(resultados ?? []), ...webNoMapa.filter((w) => !resultados?.some((r) => r.id === w.id))]
    : modo === 'roteiro' ? roteiro?.paradas.map((p) => ({ ...p, aberto: true }))
    : modo === 'painel' ? locaisPainel.map((l) => ({ ...l, aberto: l.aberto_agora, horario_informado: l.horarios.length > 0 }))
    : recs?.resultados.map((r) => ({ ...r, aberto: r.aberto_agora }));

  return (
    <div className="app">
      <aside className="painel">
        <header className="topo">
          <div className="topo-linha">
            <h1 className="marca"><span className="marca-ponto" aria-hidden="true" />CityExplorer</h1>
            {usuario
              ? <span className="sessao"><span className="avatar" aria-hidden="true">{usuario.nome[0]}</span> {usuario.nome.split(' ')[0]} · <button type="button" className="link" onClick={sair}>Sair</button></span>
              : <button type="button" className="botao pequeno claro" onClick={() => setMostrarEntrar(true)}>Entrar</button>}
          </div>
          <div className="partida">
            <Icone nome="local" tamanho={16} /> <span className="partida-rotulo">{origem.rotulo}</span>
            <button type="button" className="link" onClick={() => setMenuLocal((m) => !m)} aria-expanded={menuLocal}>mudar</button>
          </div>
          {menuLocal && (
            <div className="local-opcoes">
              <button type="button" className="chip" onClick={usarMinhaLocalizacao}>Usar minha localização</button>
              <button type="button" className="chip" onClick={escolherNoMapa}>Escolher no mapa</button>
              {origem !== CENTRO && <button type="button" className="chip" onClick={() => { setOrigem(CENTRO); setMenuLocal(false); setAvisoLocal(''); }}>Centro de Uberaba</button>}
              <form className="local-endereco" onSubmit={usarEndereco}>
                <input value={endereco} onChange={(e) => setEndereco(e.target.value)} onKeyDown={teclaEndereco}
                  placeholder="digite uma rua, bairro ou lugar em Uberaba" aria-label="Endereço de partida" minLength={3}
                  role="combobox" aria-expanded={sugEndereco.length > 0} aria-controls="sugestoes-endereco" aria-autocomplete="list"
                  aria-activedescendant={sugAtiva >= 0 ? `sug-${sugAtiva}` : undefined} autoComplete="off" />
                <button type="submit" disabled={buscandoEndereco || endereco.trim().length < 3} title="Procurar o endereço exato (com número)">{buscandoEndereco ? '…' : 'OK'}</button>
                {sugEndereco.length > 0 && (
                  <ul className="sug-endereco" id="sugestoes-endereco" role="listbox">
                    {sugEndereco.map((s, i) => (
                      <li key={`${s.tipo}-${s.nome}-${i}`} id={`sug-${i}`} role="option" aria-selected={i === sugAtiva}
                        className={i === sugAtiva ? 'ativa' : ''} onMouseDown={(e) => { e.preventDefault(); escolherSugestao(s); }}>
                        <span>{s.nome}</span><small>{{ rua: 'rua', bairro: 'bairro', lugar: 'estabelecimento', ponto: 'praça/parque' }[s.tipo] ?? s.tipo}</small>
                      </li>
                    ))}
                  </ul>
                )}
              </form>
            </div>
          )}
          {avisoLocal && <p className="aviso">{avisoLocal}</p>}
          <nav className="abas" aria-label="Seções">
            {[...ABAS, ...(ehEquipe ? [['painel', 'Painel', 'painel']] : [])].map(([id, rotulo, icone]) => (
              <button key={id} type="button" aria-pressed={modo === id} onClick={() => trocarModo(id)}>
                <Icone nome={icone} tamanho={17} /> {rotulo}
              </button>
            ))}
          </nav>
        </header>

        <div className="resultados">{conteudo}</div>

        <footer className="rodape">
          Lugares reais de Uberaba: © colaboradores do OpenStreetMap (ODbL) e pesquisas na web com fonte. <span className="selo-ficticio">fictício</span> = dado de teste.
        </footer>
      </aside>

      <main className="area-mapa">
        <Mapa origem={origem} raio={modo === 'buscar' ? filtros.raio : modo === 'roteiro' ? 3000 : RAIO_RECS}
              resultados={noMapa}
              rota={modo === 'roteiro' ? roteiro?.paradas : null}
              pontos={pontos}
              aoClicar={modo === 'painel' ? (lat, lon) => setCliqueMapa({ lat, lon, t: Date.now() })
                : escolhendoNoMapa ? (lat, lon) => { setOrigem({ lat, lon, rotulo: 'Ponto escolhido no mapa' }); setEscolhendoNoMapa(false); setAvisoLocal(''); }
                : null}
              marcador={modo === 'painel' ? cliqueMapa : null}
              selecionadoId={selecionadoId} selecionar={modo === 'painel' ? () => {} : abrirLugar}
              selecionarPonto={modo === 'painel' || escolhendoNoMapa ? null : (id) => { setSelecionadoId(null); setPontoId(id); }} />
        <div className="legenda" aria-hidden="true">
          {Object.entries(COR_CATEGORIA).map(([c, cor]) => <span key={c}><i style={{ background: cor }} /> {c}</span>)}
          <span className="legenda-sep"><i className="l-cheio" /> aberto</span>
          <span><i className="l-claro" /> fechado</span>
          <span><i className="l-sem" /> sem horário</span>
        </div>
      </main>

      {mostrarEntrar && (
        <Entrar categorias={todasCategorias.filter((c) => c.tipo === 'estabelecimento')} aoEntrar={aoEntrar} fechar={() => setMostrarEntrar(false)} />
      )}
    </div>
  );
}
