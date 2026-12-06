import { distancia } from '../formatar.js';
import { SeloCategoria, Icone } from './Icones.jsx';
import { SeloFicticio, Situacao } from './Selos.jsx';

// Cartão de um lugar, usado na busca, no "Para você" e nos resultados da web.
// termos: o que foi pedido (destaca as especialidades que batem com o pedido)
export const dominio = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
const semAcento = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export function CartaoLugar({ lugar: l, termos = [], motivo, fonteWeb, aoAbrir, acao, selecionado }) {
  const pedidos = termos.map(semAcento);
  const tags = [...(l.tags ?? [])]
    .sort((a, b) => Number(pedidos.some((p) => semAcento(b).includes(p))) - Number(pedidos.some((p) => semAcento(a).includes(p))))
    .slice(0, 4);
  return (
    <article className={`cartao${selecionado ? ' selecionado' : ''}`}>
      <button type="button" className="cartao-corpo" onClick={() => aoAbrir(l.id)}>
        <SeloCategoria categoria={l.categoria} />
        <span className="cartao-texto">
          <span className="cartao-nome">{l.nome} <SeloFicticio fonte={l.fonte} /></span>
          <span className="cartao-meta">
            {l.categoria}
            {l.distancia_m != null && <> · {distancia(l.distancia_m)}</>}
            {' · '}<Situacao aberto={l.aberto ?? l.aberto_agora} informado={l.horario_informado} />
          </span>
          {motivo && <span className="cartao-motivo"><Icone nome="estrela" tamanho={14} /> {motivo}</span>}
          {tags.length > 0 && (
            <span className="cartao-tags">
              {tags.map((t) => <span key={t} className={pedidos.some((p) => semAcento(t).includes(p)) ? 'tag bate' : 'tag'}>{t}</span>)}
            </span>
          )}
          {fonteWeb && <span className="cartao-fonte">Fonte: {dominio(fonteWeb.url)}</span>}
        </span>
      </button>
      {acao}
    </article>
  );
}
