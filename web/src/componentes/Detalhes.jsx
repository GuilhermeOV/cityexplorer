import { useEffect, useState } from 'react';
import { buscarDetalhes, reivindicar } from '../api.js';
import { DIAS, dataHora } from '../formatar.js';
import { SeloFicticio, Situacao } from './Selos.jsx';
import { Icone, SeloCategoria, corDe } from './Icones.jsx';
import { dominio } from './CartaoLugar.jsx';

const ATRIBUTOS = [['pet_friendly', 'Aceita pet'], ['area_externa', 'Área externa'], ['wifi', 'Wi-Fi'], ['acessivel', 'Acessível']];
const ORIGEM = { ficticio: 'dados de teste', openstreetmap: 'OpenStreetMap', web: 'pesquisa na web', painel: 'cadastrado pelo responsável' };

export function Detalhes({ id, voltar, usuario, pedirLogin }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState('');
  const [pedido, setPedido] = useState(null);   // null | 'escrevendo' | 'enviado'
  const [mensagem, setMensagem] = useState('');
  const [erroPedido, setErroPedido] = useState('');
  useEffect(() => { setPedido(null); setMensagem(''); setErroPedido(''); }, [id]);
  const enviarPedido = async (e) => {
    e.preventDefault();
    try { await reivindicar(id, mensagem); setPedido('enviado'); setErroPedido(''); }
    catch (err) { setErroPedido(err.message); }
  };
  useEffect(() => { setD(null); buscarDetalhes(id).then(setD).catch((e) => setErro(e.message)); }, [id]);

  if (erro) return <p className="aviso erro" role="alert">{erro}</p>;
  if (!d) return <div className="esqueleto" aria-hidden="true"><i /><i /></div>;
  const fontes = Array.isArray(d.fontes_info) ? d.fontes_info : [];
  const instagram = d.instagram ? d.instagram.replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/\/$/, '') : null;

  return (
    <article className="detalhes" style={{ '--cor-cat': corDe(d.categoria) }}>
      <button type="button" className="voltar" onClick={voltar}><Icone nome="voltar" tamanho={16} /> Voltar</button>
      <header className="det-topo">
        <SeloCategoria categoria={d.categoria} tamanho={56} />
        <div>
          <h2>{d.nome} <SeloFicticio fonte={d.fonte} /></h2>
          <p className="det-sub">
            {d.categoria}{d.faixa_preco ? ` · ${'$'.repeat(d.faixa_preco)}` : ''} · <Situacao aberto={d.aberto_agora} informado={d.horario_informado} agora />
          </p>
        </div>
      </header>

      {d.fonte === 'ficticio' && <p className="aviso-ficticio">Local fictício, criado para os testes do sistema. Não existe em Uberaba.</p>}
      {d.especialidades && <p className="det-especial">{d.especialidades}</p>}
      {!d.especialidades && d.descricao && <p>{d.descricao}</p>}

      {(d.tags?.length > 0 || ATRIBUTOS.some(([k]) => d[k])) && (
        <div className="det-tags">
          {ATRIBUTOS.filter(([k]) => d[k]).map(([k, t]) => <span key={k} className="tag atributo">{t}</span>)}
          {(d.tags ?? []).map((t) => <span key={t} className="tag">{t}</span>)}
        </div>
      )}

      <div className="det-contato">
        {d.endereco && <span><Icone nome="local" tamanho={16} /> {d.endereco}</span>}
        {d.telefone && <span>☎ {d.telefone}</span>}
        {instagram && <a href={`https://instagram.com/${instagram}`} target="_blank" rel="noreferrer">@{instagram}</a>}
        {d.site && <a href={d.site.startsWith('http') ? d.site : `https://${d.site}`} target="_blank" rel="noreferrer"><Icone nome="link" tamanho={15} /> {dominio(d.site.startsWith('http') ? d.site : `https://${d.site}`)}</a>}
      </div>

      <p className="nota">
        {d.total_avaliacoes
          ? <>Nota <strong>{String(d.nota_media).replace('.', ',')}</strong> de 5 em {d.total_avaliacoes} {d.total_avaliacoes === 1 ? 'avaliação' : 'avaliações'} no CityExplorer.</>
          : 'Ainda sem avaliações no CityExplorer.'}
      </p>

      <h3><Icone nome="relogio" tamanho={17} /> Horários</h3>
      {d.horario_informado === false
        ? <p className="nota">A fonte não informa o horário de funcionamento deste lugar.</p>
        : (
          <>
            <table className="horarios">
              <tbody>
                {DIAS.map((dia, i) => {
                  const h = d.horarios.filter((x) => x.dia_semana === i);
                  const hoje = new Date().getDay() === i;
                  return (
                    <tr key={dia} className={hoje ? 'hoje' : ''}>
                      <th scope="row">{dia}{hoje ? ' (hoje)' : ''}</th>
                      <td>{h.length ? h.map((x) => `${x.abre}–${x.fecha}`).join(', ') : 'Fechado'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {d.origem_horario === 'web' && <p className="nota">Horário obtido numa pesquisa na web{d.enriquecido_em ? ` em ${new Date(d.enriquecido_em).toLocaleDateString('pt-BR')}` : ''}. Confirme antes de ir.</p>}
          </>
        )}

      {d.eventos.length > 0 && (
        <>
          <h3>Próximos eventos aqui</h3>
          <ul className="eventos">
            {d.eventos.map((e) => (
              <li key={e.id}><strong>{e.nome}</strong> {dataHora(e.inicio)}{Number(e.preco) > 0 ? `, R$ ${Number(e.preco).toFixed(2).replace('.', ',')}` : ', gratuito'}</li>
            ))}
          </ul>
        </>
      )}

      <h3>De onde vêm estas informações</h3>
      <p className="nota">
        Origem do cadastro: {ORIGEM[d.fonte] ?? d.fonte}
        {d.fonte === 'openstreetmap' && ' (© colaboradores do OpenStreetMap, ODbL)'}.
        {d.enriquecido_em && ` Completado com pesquisa na web em ${new Date(d.enriquecido_em).toLocaleDateString('pt-BR')}.`}
      </p>
      {fontes.length > 0 && (
        <ul className="fontes">
          {fontes.map((f) => <li key={f.url}><a href={f.url} target="_blank" rel="noreferrer">{f.titulo && f.titulo !== f.url ? f.titulo : dominio(f.url)}</a> <small>{dominio(f.url)}</small></li>)}
        </ul>
      )}

      {!d.tem_responsavel && d.fonte !== 'ficticio' && (
        <section className="reivindicar">
          <h3>Este lugar é seu?</h3>
          {pedido === 'enviado'
            ? <p className="aviso ok" role="status">Pedido enviado. Quando o administrador confirmar, o lugar aparece no seu Painel e você pode editar horários, informações e eventos.</p>
            : !usuario
              ? <p className="nota">Se você é o responsável, <button type="button" className="link" onClick={pedirLogin}>entre ou crie uma conta</button> escolhendo "divulgar meu estabelecimento" para pedir a posse do cadastro.</p>
              : usuario.papel === 'usuario'
                ? <p className="nota">Para pedir a posse do cadastro, use uma conta de responsável (opção "divulgar meu estabelecimento" no cadastro).</p>
                : pedido === 'escrevendo'
                  ? (
                    <form className="form-reivindicar" onSubmit={enviarPedido}>
                      <label>Como o administrador pode confirmar que o lugar é seu?
                        <textarea rows={3} value={mensagem} maxLength={500} onChange={(e) => setMensagem(e.target.value)}
                          placeholder="Ex.: sou o dono, telefone (34) 9..., Instagram @..., CNPJ..." required minLength={5} /></label>
                      {erroPedido && <p className="aviso erro" role="alert">{erroPedido}</p>}
                      <div className="acoes">
                        <button type="submit" className="botao">Enviar pedido</button>
                        <button type="button" className="link" onClick={() => setPedido(null)}>Cancelar</button>
                      </div>
                    </form>)
                  : <button type="button" className="botao claro" onClick={() => setPedido('escrevendo')}>Este lugar é meu</button>}
        </section>
      )}
    </article>
  );
}
