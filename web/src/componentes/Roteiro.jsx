import { useState } from 'react';

// Aba "Roteiro" (Etapa 6): o usuário diz quando começa e quanto tempo tem,
// e o sistema monta o passeio. A ordem e os horários vêm do algoritmo
// (com dados do banco); o texto vem da IA, que só descreve as paradas.
const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

function agoraArredondado() {
  const d = new Date(Date.now() + 15 * 60e3);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function Roteiro({ usuarios, usuarioId, setUsuarioId, gerar, roteiro, carregando, erro, selecionar }) {
  const [inicio, setInicio] = useState(agoraArredondado);
  const [duracao, setDuracao] = useState(180);
  const [paradas, setParadas] = useState(4);

  const enviar = (e) => { e.preventDefault(); gerar({ inicio: new Date(inicio).toISOString(), duracao_min: duracao, max_paradas: paradas }); };
  const t = roteiro?.texto;

  return (
    <div className="roteiro">
      <form className="roteiro-form" onSubmit={enviar}>
        <label>Para
          <select value={usuarioId ?? ''} onChange={(e) => setUsuarioId(Number(e.target.value))}>
            {usuarios.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
          </select>
        </label>
        <label>Começando
          <input type="datetime-local" value={inicio} onChange={(e) => setInicio(e.target.value)} required />
        </label>
        <label>Tempo livre
          <select value={duracao} onChange={(e) => setDuracao(Number(e.target.value))}>
            {[60, 120, 180, 240, 360].map((m) => <option key={m} value={m}>{m / 60} h</option>)}
          </select>
        </label>
        <label>Paradas
          <select value={paradas} onChange={(e) => setParadas(Number(e.target.value))}>
            {[2, 3, 4, 5].map((n) => <option key={n} value={n}>até {n}</option>)}
          </select>
        </label>
        <button type="submit" disabled={carregando || !usuarioId}>{carregando ? 'Montando roteiro…' : 'Montar roteiro'}</button>
      </form>

      {erro && <p className="aviso erro" role="alert">{erro}</p>}
      {t && (
        <article className="roteiro-texto" aria-live="polite">
          <h2>{t.titulo}</h2>
          <p>{t.introducao}</p>
          <ol className="paradas">
            {t.paradas.map((tp, i) => {
              const p = roteiro.paradas[i];
              return (
                <li key={p.id}>
                  <span className="parada-num" aria-hidden="true">{p.ordem}</span>
                  <div>
                    <p className="parada-cab">
                      <strong>{hora(p.chegada)}–{hora(p.saida)}</strong>{' '}
                      <button type="button" className="link" onClick={() => selecionar(p.id)}>{p.nome}</button>
                      <span className="parada-pe"> · {p.caminhada_min} min a pé</span>
                    </p>
                    <p>{tp.texto}</p>
                  </div>
                </li>
              );
            })}
          </ol>
          {t.fechamento && <p>{t.fechamento}</p>}
          <p className="natural-nota">
            {t.origem === 'llm'
              ? 'Ordem e horários calculados pelo sistema com os dados do banco; texto escrito pela IA.'
              : 'Ordem e horários calculados pelo sistema; texto automático (IA indisponível).'}
          </p>
        </article>
      )}
    </div>
  );
}
