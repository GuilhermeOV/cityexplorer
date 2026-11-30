import { useEffect, useState } from 'react';
import { buscarDetalhes } from '../api.js';
import { DIAS, dataHora } from '../formatar.js';
import { SeloFicticio, Situacao } from './Selos.jsx';

const ATRIBUTOS = [['pet_friendly', 'Aceita pet'], ['area_externa', 'Área externa'], ['wifi', 'Wi-Fi'], ['acessivel', 'Acessível']];

export function Detalhes({ id, voltar }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    setD(null);
    buscarDetalhes(id).then(setD).catch((e) => setErro(e.message));
  }, [id]);

  if (erro) return <p className="aviso erro" role="alert">{erro}</p>;
  if (!d) return <p className="contagem">Carregando…</p>;

  return (
    <article className="detalhes">
      <button type="button" className="voltar" onClick={voltar}>Voltar para a lista</button>
      <h2>{d.nome} <SeloFicticio fonte={d.fonte} /></h2>
      {d.fonte === 'ficticio' && <p className="aviso-ficticio">Local fictício, criado para os testes do sistema. Não existe em Uberaba.</p>}
      {d.fonte === 'openstreetmap' && <p className="natural-nota">Lugar real de Uberaba. Dados: © colaboradores do OpenStreetMap (ODbL).</p>}
      <p className="det-sub">
        {d.categoria}{d.faixa_preco ? `, ${'$'.repeat(d.faixa_preco)}` : ''}
        <Situacao aberto={d.aberto_agora} informado={d.horario_informado} agora />
      </p>
      {d.descricao && <p>{d.descricao}</p>}
      {d.endereco && <p className="det-end">{d.endereco}</p>}

      <ul className="atributos">
        {ATRIBUTOS.filter(([k]) => d[k]).map(([k, t]) => <li key={k}>{t}</li>)}
      </ul>

      <p className="nota">
        {d.total_avaliacoes
          ? <>Nota <strong>{String(d.nota_media).replace('.', ',')}</strong> de 5, em {d.total_avaliacoes} {d.total_avaliacoes === 1 ? 'avaliação' : 'avaliações'}</>
          : 'Ainda sem avaliações'}
      </p>

      <h3>Horários</h3>
      {d.horario_informado === false ? <p className="natural-nota">A fonte não informa o horário de funcionamento deste lugar.</p> : (
      <table className="horarios">
        <tbody>
          {DIAS.map((dia, i) => {
            const h = d.horarios.filter((x) => x.dia_semana === i);
            return (
              <tr key={dia}>
                <th scope="row">{dia}</th>
                <td>{h.length ? h.map((x) => `${x.abre}–${x.fecha}`).join(', ') : 'Fechado'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>)}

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
    </article>
  );
}
