import { useEffect, useState } from 'react';
import { excluirEvento, excluirLocal, meusEventos, meusLocais, salvarEvento, salvarHorarios, salvarLocal, listarReivindicacoes, decidirReivindicacao } from '../api.js';
import { DIAS, dataHora } from '../formatar.js';
import { SeloFicticio } from './Selos.jsx';

// Painel administrativo (Etapa 7): o responsável cadastra e atualiza os seus
// locais, horários e eventos. O administrador vê e edita todos.
const LOCAL_VAZIO = { nome: '', categoria_id: '', descricao: '', endereco: '', telefone: '', faixa_preco: 2,
  pet_friendly: false, area_externa: false, wifi: false, acessivel: false, lat: null, lon: null };
const ATRIBUTOS = [['pet_friendly', 'Aceita pet'], ['area_externa', 'Área externa'], ['wifi', 'Wi-Fi'], ['acessivel', 'Acessível']];

// ISO -> valor de <input type="datetime-local"> no horário do navegador
const paraCampo = (iso) => {
  const d = new Date(iso); const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

function gradeDeHorarios(lista = []) {
  return DIAS.map((_, dia) => {
    const h = lista.find((x) => x.dia_semana === dia);
    return { dia_semana: dia, aberto: !!h, abre: h?.abre ?? '18:00', fecha: h?.fecha ?? '23:00' };
  });
}

export function Painel({ usuario, categorias, cliqueMapa, mostrarNoMapa }) {
  const [locais, setLocais] = useState([]);
  const [eventos, setEventos] = useState([]);
  const [local, setLocal] = useState(null);         // em edição (objeto) ou null
  const [horarios, setHorarios] = useState(null);
  const [evento, setEvento] = useState(null);
  const [pedidos, setPedidos] = useState([]);       // "Este lugar é meu"
  const [msg, setMsg] = useState('');
  const [erro, setErro] = useState('');

  const catsLocal = categorias.filter((c) => c.tipo === 'estabelecimento');
  const catsEvento = categorias.filter((c) => c.tipo === 'evento');

  const recarregar = () => Promise.all([meusLocais(), meusEventos(), listarReivindicacoes()])
    .then(([l, e, r]) => { setLocais(l.estabelecimentos); setEventos(e.eventos); setPedidos(r.reivindicacoes); mostrarNoMapa(l.estabelecimentos); })
    .catch((e) => setErro(e.message));
  useEffect(() => { recarregar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Clique no mapa posiciona o local em edição.
  useEffect(() => {
    if (cliqueMapa && local) setLocal((l) => ({ ...l, lat: cliqueMapa.lat, lon: cliqueMapa.lon }));
  }, [cliqueMapa]); // eslint-disable-line react-hooks/exhaustive-deps

  const aviso = (m) => { setMsg(m); setErro(''); setTimeout(() => setMsg(''), 3000); };
  const falha = (e) => { setErro(e.message); setMsg(''); };

  const abrirLocal = (l) => {
    setEvento(null);
    setLocal(l ? { ...LOCAL_VAZIO, ...l, descricao: l.descricao ?? '', endereco: l.endereco ?? '', telefone: l.telefone ?? '' } : { ...LOCAL_VAZIO });
    setHorarios(l ? gradeDeHorarios(l.horarios) : null);
  };

  const gravarLocal = async (e) => {
    e.preventDefault();
    if (local.lat == null) { setErro('Clique no mapa para marcar onde fica o local.'); return; }
    const { id, nome, descricao, endereco, telefone, faixa_preco, lat, lon } = local;
    const dados = { nome, descricao: descricao || null, categoria_id: Number(local.categoria_id), endereco: endereco || null,
      telefone: telefone || null, faixa_preco: Number(faixa_preco), lat, lon };
    for (const [k] of ATRIBUTOS) dados[k] = local[k];
    try {
      const r = await salvarLocal(id, dados);
      aviso(id ? 'Local atualizado.' : 'Local cadastrado. Agora defina os horários.');
      await recarregar();
      if (!id) { setLocal((l) => ({ ...l, id: r.id })); setHorarios(gradeDeHorarios()); }
    } catch (err) { falha(err); }
  };

  const gravarHorarios = async () => {
    try {
      await salvarHorarios(local.id, horarios.filter((h) => h.aberto).map(({ dia_semana, abre, fecha }) => ({ dia_semana, abre, fecha })));
      aviso('Horários salvos.'); recarregar();
    } catch (err) { falha(err); }
  };

  const apagarLocal = async (l) => {
    if (!window.confirm(`Remover "${l.nome}" do CityExplorer? Ele deixa de aparecer nas buscas.`)) return;
    try { await excluirLocal(l.id); aviso('Local removido.'); setLocal(null); recarregar(); } catch (err) { falha(err); }
  };

  const abrirEvento = (ev) => {
    setLocal(null);
    setEvento(ev
      ? { ...ev, descricao: ev.descricao ?? '', inicio: paraCampo(ev.inicio), fim: paraCampo(ev.fim), estabelecimento_id: ev.estabelecimento_id ?? '' }
      : { nome: '', descricao: '', categoria_id: catsEvento[0]?.id ?? '', estabelecimento_id: locais[0]?.id ?? '', inicio: '', fim: '', preco: 0 });
  };

  const gravarEvento = async (e) => {
    e.preventDefault();
    const est = locais.find((l) => l.id === Number(evento.estabelecimento_id));
    if (!est) { setErro('Escolha em qual dos seus locais o evento acontece.'); return; }
    const dados = { nome: evento.nome, descricao: evento.descricao || null, categoria_id: Number(evento.categoria_id),
      estabelecimento_id: est.id, inicio: new Date(evento.inicio).toISOString(), fim: new Date(evento.fim).toISOString(),
      preco: Number(evento.preco) || 0 };
    try { await salvarEvento(evento.id, dados); aviso(evento.id ? 'Evento atualizado.' : 'Evento cadastrado.'); setEvento(null); recarregar(); }
    catch (err) { falha(err); }
  };

  const decidir = async (p, status) => {
    if (status === 'aprovada' && !window.confirm(`Passar "${p.estabelecimento}" para ${p.usuario}? Essa pessoa poderá editar o lugar.`)) return;
    try { await decidirReivindicacao(p.id, status); aviso(status === 'aprovada' ? 'Pedido aprovado: o lugar agora é do responsável.' : 'Pedido recusado.'); recarregar(); }
    catch (err) { falha(err); }
  };

  const apagarEvento = async (ev) => {
    if (!window.confirm(`Excluir o evento "${ev.nome}"?`)) return;
    try { await excluirEvento(ev.id); aviso('Evento excluído.'); recarregar(); } catch (err) { falha(err); }
  };

  return (
    <div className="painel-admin">
      <p className="contagem">{usuario.papel === 'admin' ? 'Administrador: você vê e edita todos os cadastros.' : 'Seus locais e eventos no CityExplorer.'}</p>
      {msg && <p className="aviso ok" role="status">{msg}</p>}
      {erro && <p className="aviso erro" role="alert">{erro}</p>}

      {local ? (
        <form className="form-admin" onSubmit={gravarLocal}>
          <h3>{local.id ? `Editar ${local.nome}` : 'Novo local'}</h3>
          <label>Nome<input value={local.nome} onChange={(e) => setLocal({ ...local, nome: e.target.value })} required minLength={2} /></label>
          <label>Categoria
            <select value={local.categoria_id} onChange={(e) => setLocal({ ...local, categoria_id: e.target.value })} required>
              <option value="">escolha…</option>
              {catsLocal.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </label>
          <label>Descrição<textarea rows={2} value={local.descricao} onChange={(e) => setLocal({ ...local, descricao: e.target.value })} /></label>
          <label>Endereço<input value={local.endereco} onChange={(e) => setLocal({ ...local, endereco: e.target.value })} /></label>
          <div className="dupla">
            <label>Telefone<input value={local.telefone} onChange={(e) => setLocal({ ...local, telefone: e.target.value })} /></label>
            <label>Preço
              <select value={local.faixa_preco} onChange={(e) => setLocal({ ...local, faixa_preco: e.target.value })}>
                {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{'$'.repeat(n)}</option>)}
              </select>
            </label>
          </div>
          <div className="condicoes">
            {ATRIBUTOS.map(([k, t]) => (
              <button key={k} type="button" className="condicao" aria-pressed={local[k]} onClick={() => setLocal({ ...local, [k]: !local[k] })}>{t}</button>
            ))}
          </div>
          <p className={local.lat == null ? 'aviso erro' : 'natural-nota'}>
            {local.lat == null ? 'Clique no mapa para marcar onde fica o local.'
              : `Posição: ${local.lat.toFixed(5)}, ${local.lon.toFixed(5)} (clique no mapa para mudar)`}
          </p>
          <div className="acoes">
            <button type="submit" className="botao">Salvar local</button>
            <button type="button" className="link" onClick={() => setLocal(null)}>Voltar</button>
          </div>

          {local.id && horarios && (
            <fieldset className="horarios-edit">
              <legend>Horário de funcionamento</legend>
              {horarios.map((h, i) => (
                <div key={h.dia_semana} className="linha-hora">
                  <label className="opcao"><input type="checkbox" checked={h.aberto}
                    onChange={(e) => setHorarios(horarios.map((x, j) => (j === i ? { ...x, aberto: e.target.checked } : x)))} /> {DIAS[h.dia_semana]}</label>
                  <input type="time" aria-label={`Abre (${DIAS[h.dia_semana]})`} value={h.abre} disabled={!h.aberto}
                    onChange={(e) => setHorarios(horarios.map((x, j) => (j === i ? { ...x, abre: e.target.value } : x)))} />
                  <input type="time" aria-label={`Fecha (${DIAS[h.dia_semana]})`} value={h.fecha} disabled={!h.aberto}
                    onChange={(e) => setHorarios(horarios.map((x, j) => (j === i ? { ...x, fecha: e.target.value } : x)))} />
                </div>
              ))}
              <small>Se fecha depois da meia-noite (ex.: 18:00 às 02:00), basta informar assim.</small>
              <button type="button" className="botao" onClick={gravarHorarios}>Salvar horários</button>
            </fieldset>
          )}
        </form>
      ) : evento ? (
        <form className="form-admin" onSubmit={gravarEvento}>
          <h3>{evento.id ? `Editar ${evento.nome}` : 'Novo evento'}</h3>
          <label>Nome<input value={evento.nome} onChange={(e) => setEvento({ ...evento, nome: e.target.value })} required minLength={2} /></label>
          <div className="dupla">
            <label>Tipo
              <select value={evento.categoria_id} onChange={(e) => setEvento({ ...evento, categoria_id: e.target.value })}>
                {catsEvento.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </label>
            <label>Onde
              <select value={evento.estabelecimento_id} onChange={(e) => setEvento({ ...evento, estabelecimento_id: e.target.value })} required>
                {locais.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
              </select>
            </label>
          </div>
          <div className="dupla">
            <label>Início<input type="datetime-local" value={evento.inicio} onChange={(e) => setEvento({ ...evento, inicio: e.target.value })} required /></label>
            <label>Fim<input type="datetime-local" value={evento.fim} onChange={(e) => setEvento({ ...evento, fim: e.target.value })} required /></label>
          </div>
          <label>Preço (R$)<input type="number" min="0" step="0.01" value={evento.preco} onChange={(e) => setEvento({ ...evento, preco: e.target.value })} /></label>
          <label>Descrição<textarea rows={2} value={evento.descricao} onChange={(e) => setEvento({ ...evento, descricao: e.target.value })} /></label>
          <div className="acoes">
            <button type="submit" className="botao">Salvar evento</button>
            <button type="button" className="link" onClick={() => setEvento(null)}>Voltar</button>
          </div>
        </form>
      ) : (
        <>
          {pedidos.length > 0 && (
            <>
              <div className="cab-secao"><h3>{usuario.papel === 'admin' ? 'Pedidos "este lugar é meu"' : 'Seus pedidos de posse'}</h3></div>
              <ul className="lista-admin">
                {pedidos.map((p) => (
                  <li key={p.id}>
                    <span><strong>{p.estabelecimento}</strong>
                      <small>{usuario.papel === 'admin' ? `${p.usuario} (${p.email}) · ` : ''}{new Date(p.criado_em).toLocaleDateString('pt-BR')} · <span className={`status-pedido ${p.status}`}>{p.status}</span></small>
                      {usuario.papel === 'admin' && p.mensagem && <small className="mensagem-pedido">“{p.mensagem}”</small>}</span>
                    {usuario.papel === 'admin' && p.status === 'pendente' && <>
                      <button type="button" className="link" onClick={() => decidir(p, 'aprovada')}>Aprovar</button>
                      <button type="button" className="link perigo" onClick={() => decidir(p, 'recusada')}>Recusar</button>
                    </>}
                  </li>
                ))}
              </ul>
            </>
          )}

          <div className="cab-secao"><h3>Locais</h3><button type="button" className="botao pequeno" onClick={() => abrirLocal(null)}>+ Novo local</button></div>
          <ul className="lista-admin">
            {locais.map((l) => (
              <li key={l.id}>
                <span><strong>{l.nome} <SeloFicticio fonte={l.fonte} /></strong><small>{l.categoria}{l.responsavel && usuario.papel === 'admin' ? ` · ${l.responsavel}` : ''} · {l.horarios.length ? `${l.horarios.length} horários` : 'sem horários'}</small></span>
                <button type="button" className="link" onClick={() => abrirLocal(l)}>Editar</button>
                <button type="button" className="link perigo" onClick={() => apagarLocal(l)}>Remover</button>
              </li>
            ))}
            {!locais.length && <li className="vazio">Nenhum local ainda. Cadastre o primeiro.</li>}
          </ul>

          <div className="cab-secao"><h3>Eventos</h3>
            <button type="button" className="botao pequeno" onClick={() => abrirEvento(null)} disabled={!locais.length}>+ Novo evento</button></div>
          <ul className="lista-admin">
            {eventos.map((ev) => (
              <li key={ev.id}>
                <span><strong>{ev.nome}</strong><small>{ev.categoria} · {dataHora(ev.inicio)}{ev.estabelecimento ? ` · ${ev.estabelecimento}` : ''}</small></span>
                <button type="button" className="link" onClick={() => abrirEvento(ev)}>Editar</button>
                <button type="button" className="link perigo" onClick={() => apagarEvento(ev)}>Excluir</button>
              </li>
            ))}
            {!eventos.length && <li className="vazio">Nenhum evento cadastrado.</li>}
          </ul>
        </>
      )}
    </div>
  );
}
