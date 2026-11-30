import { distancia } from '../formatar.js';
import { SeloFicticio, Situacao } from './Selos.jsx';

export function Lista({ resultados, carregando, erro, selecionar }) {
  if (erro) return <p className="aviso erro" role="alert">Não foi possível buscar: {erro}. Confira se a API está rodando (npm start na pasta backend).</p>;
  if (!resultados) return null;
  if (!resultados.length) {
    return <p className="aviso">Nenhum lugar atende a todas essas condições. Aumente a distância ou desligue uma das condições.</p>;
  }
  return (
    <>
      <p className="contagem" aria-live="polite">
        {carregando ? 'Atualizando…' : `${resultados.length} ${resultados.length === 1 ? 'lugar encontrado' : 'lugares encontrados'}, do mais perto ao mais longe`}
      </p>
      <ol className="lista">
        {resultados.map((r) => (
          <li key={r.id}>
            <button type="button" className="item" onClick={() => selecionar(r.id)}>
              <span className="item-nome">{r.nome} <SeloFicticio fonte={r.fonte} /></span>
              <span className="item-dist">{distancia(r.distancia_m)}</span>
              <span className="item-meta">
                {r.categoria}
                <Situacao aberto={r.aberto} informado={r.horario_informado} />
              </span>
              {r.ponto_proximo && <span className="item-ponto">Perto da {r.ponto_proximo}</span>}
            </button>
          </li>
        ))}
      </ol>
    </>
  );
}
