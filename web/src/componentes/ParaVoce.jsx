import { CartaoLugar } from './CartaoLugar.jsx';
import { Icone } from './Icones.jsx';

// Aba "Para você": recomendações + "o que o sistema aprendeu" com as suas
// buscas e curtidas. Curtir recalcula a lista na hora.
const NOMES = { conteudo: 'Seu gosto', colaborativo: 'Pessoas parecidas', qualidade: 'Avaliações', contexto: 'Perto e aberto' };
const ATRIB = { pet: 'aceita pet', externa: 'área externa', wifi: 'Wi-Fi', acessivel: 'acessível' };

export function ParaVoce({ dados, carregando, erro, selecionar, curtir, categorias, buscar }) {
  const nomeInteresse = (chave) => {
    if (chave.startsWith('tag:')) return chave.slice(4);
    if (chave.startsWith('cat:')) return categorias.find((c) => String(c.id) === chave.slice(4))?.nome ?? chave;
    return ATRIB[chave] ?? chave;
  };
  return (
    <div className="paravoce">
      {erro && <p className="aviso erro" role="alert">{erro}</p>}
      {dados && (
        <div className="aprendi">
          <h3>O que eu aprendi sobre você</h3>
          <p className="nota">
            {dados.preferencias.length ? `No cadastro você marcou: ${dados.preferencias.join(', ')}. ` : ''}
            {dados.buscas_consideradas
              ? `Considerei suas ${dados.buscas_consideradas} buscas recentes e ${dados.historico} lugares com que você interagiu.`
              : 'Ainda não considerei buscas suas: pesquise na aba Explorar e volte aqui.'}
          </p>
          {dados.interesses?.length > 0 && (
            <div className="sugestoes">
              {dados.interesses.filter((i, n, todos) => todos.findIndex((x) => nomeInteresse(x.chave).toLowerCase() === nomeInteresse(i.chave).toLowerCase()) === n).map((i) => (
                <button key={i.chave} type="button" className="chip" title="Buscar de novo"
                        onClick={() => buscar(nomeInteresse(i.chave))}>{nomeInteresse(i.chave)}</button>
              ))}
            </div>
          )}
        </div>
      )}
      {carregando && !dados && <div className="esqueleto" aria-hidden="true"><i /><i /><i /></div>}
      <div className="cartoes">
        {dados?.resultados.map((r) => (
          <CartaoLugar key={r.id} lugar={r} motivo={r.motivo} aoAbrir={selecionar}
            acao={(
              <div className="cartao-rodape">
                <span className="barras" aria-label="Por que este lugar">
                  {Object.entries(r.componentes).map(([k, v]) => (
                    <span key={k} title={`${NOMES[k]}: ${Math.round(v * 100)}%`}><i style={{ width: `${Math.round(v * 100)}%` }} />{NOMES[k]}</span>
                  ))}
                </span>
                <button type="button" className="curtir" aria-label={`Curtir ${r.nome}`} onClick={() => curtir(r.id)} disabled={carregando}>
                  <Icone nome="coracao" tamanho={16} /> Curtir
                </button>
              </div>
            )} />
        ))}
      </div>
    </div>
  );
}
