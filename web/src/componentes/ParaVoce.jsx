import { distancia } from '../formatar.js';

// Aba "Para você" (Etapa 5): recomendações personalizadas com o motivo de
// cada sugestão. Curtir um lugar registra uma interação, e a lista é
// recalculada na hora — dá para ver a recomendação "aprendendo".
const NOMES = { conteudo: 'Seu gosto', colaborativo: 'Pessoas parecidas', qualidade: 'Avaliações', contexto: 'Perto e aberto' };

export function ParaVoce({ usuarios, usuarioId, setUsuarioId, dados, carregando, erro, selecionar, curtir }) {
  return (
    <div className="paravoce">
      <label className="quem">
        Usando como{' '}
        <select value={usuarioId ?? ''} onChange={(e) => setUsuarioId(Number(e.target.value))}>
          {usuarios.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
        </select>
        <span className="quem-nota">(até a Etapa 7, a tela escolhe o usuário de teste; depois virá o login)</span>
      </label>

      {erro && <p className="aviso erro" role="alert">{erro}</p>}
      {dados && (
        <p className="contagem">
          {dados.preferencias.length ? `Gosta de: ${dados.preferencias.join(', ')}. ` : 'Sem preferências cadastradas. '}
          {dados.historico === 0 ? 'Ainda sem histórico: o sistema usa só as preferências (cold start).'
            : `${dados.historico} ${dados.historico === 1 ? 'lugar' : 'lugares'} no histórico.`}
        </p>
      )}

      {carregando && !dados && <p className="aviso">Calculando…</p>}
      <ol className="lista">
        {dados?.resultados.map((r) => (
          <li key={r.id} className="rec">
            <button type="button" className="item" onClick={() => selecionar(r.id)}>
              <span className="item-nome">{r.nome}</span>
              <span className="item-dist">{distancia(r.distancia_m)}</span>
              <span className="item-meta">
                {r.categoria}
                <span className={r.aberto_agora ? 'estado aberto' : 'estado'}>{r.aberto_agora ? 'Aberto' : 'Fechado'}</span>
              </span>
              <span className="rec-motivo">{r.motivo}</span>
              <span className="rec-barras" aria-label="Por que este lugar">
                {Object.entries(r.componentes).map(([k, v]) => (
                  <span key={k} title={`${NOMES[k]}: ${Math.round(v * 100)}%`}>
                    <i style={{ width: `${Math.round(v * 100)}%` }} />{NOMES[k]}
                  </span>
                ))}
              </span>
            </button>
            <button type="button" className="curtir" aria-label={`Curtir ${r.nome}`} onClick={() => curtir(r.id)} disabled={carregando}>
              ♥ Curtir
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
