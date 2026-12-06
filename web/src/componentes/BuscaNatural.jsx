import { useState } from 'react';
import { Icone } from './Icones.jsx';
import { CartaoLugar } from './CartaoLugar.jsx';

// Busca principal: a pessoa escreve o que quer com as próprias palavras.
// - mostra o que a IA entendeu (em etiquetas, que dá para corrigir nos filtros);
// - se o banco não souber responder, oferece "Procurar na web" (pesquisa ao vivo).
const EXEMPLOS = [
  'barzinho aberto hoje com chopp de vinho',
  'café com wi-fi pra trabalhar amanhã de manhã',
  'lugar com música ao vivo perto de uma praça',
  'pizza em conta com área externa',
];
const NOMES_PONTO = { praca: 'praça', parque: 'parque', museu: 'museu', igreja: 'igreja', monumento: 'monumento' };

function entendido(f) {
  if (!f) return [];
  const e = [];
  if (f.categoria) e.push(f.categoria);
  if (f.raio) e.push(f.raio >= 1000 ? `até ${f.raio / 1000} km` : `até ${f.raio} m`);
  if (f.aberto_hoje) e.push('aberto hoje');
  if (f.aberto) e.push(`aberto ${new Date(f.aberto).toLocaleString('pt-BR', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`);
  if (f.pet_friendly) e.push('aceita pet');
  if (f.area_externa) e.push('área externa');
  if (f.wifi) e.push('Wi-Fi');
  if (f.acessivel) e.push('acessível');
  if (f.preco_max) e.push('em conta');
  if (f.perto_de) e.push(`perto de ${NOMES_PONTO[f.perto_de] ?? f.perto_de}`);
  for (const t of f.termos ?? []) e.push(`“${t}”`);
  return e;
}

export function BuscaNatural({ aoInterpretar, carregando, retorno, sugestoes, web, aoProcurarWeb, logado, pedirLogin, selecionar }) {
  const [texto, setTexto] = useState('');
  const enviar = (e) => { e.preventDefault(); if (texto.trim().length >= 2) aoInterpretar(texto.trim()); };
  const usar = (t) => { setTexto(t); aoInterpretar(t); };
  const f = retorno?.filtros_aplicados;
  const oferecerWeb = retorno && !retorno.erro && (retorno.total < 3 || f?.termos?.length);

  return (
    <section className="busca" aria-label="Busca">
      <form onSubmit={enviar} className="busca-caixa">
        <Icone nome="lupa" tamanho={20} />
        <label htmlFor="pedido" className="sr">O que você quer fazer?</label>
        <input id="pedido" type="text" maxLength={300} value={texto} onChange={(e) => setTexto(e.target.value)}
               placeholder="O que você quer fazer hoje?" autoComplete="off" />
        <button type="submit" disabled={carregando || texto.trim().length < 2}>{carregando ? 'Pensando…' : 'Buscar'}</button>
      </form>

      {!retorno && (
        <div className="sugestoes">
          <span className="sugestoes-rotulo">{sugestoes?.length ? 'Seus interesses' : 'Experimente'}</span>
          {(sugestoes?.length ? sugestoes : EXEMPLOS).map((ex) => (
            <button key={ex} type="button" className="chip" onClick={() => usar(ex)}>{ex}</button>
          ))}
        </div>
      )}

      {retorno?.erro && <p className="aviso erro">{retorno.erro}</p>}
      {retorno && !retorno.erro && (
        <div className="resposta">
          <p className="resposta-texto">{retorno.resposta}</p>
          <div className="entendido">
            <span className="entendido-rotulo">{retorno.interpretacao.origem === 'llm' ? 'A IA entendeu' : 'Entendi (palavras-chave)'}</span>
            {entendido(f).map((x) => <span key={x} className="etiqueta">{x}</span>)}
          </div>
          {retorno.interpretacao.nao_atendido?.length > 0 && (
            <p className="nota">Ainda não sei filtrar por: {retorno.interpretacao.nao_atendido.join(', ')}.</p>
          )}
        </div>
      )}

      {oferecerWeb && !web?.dados && (
        <div className="cta-web">
          <Icone nome="web" tamanho={22} />
          <div>
            <strong>Não achou o que queria?</strong>
            <span>Eu pesquiso na web lugares reais de Uberaba para “{retorno.texto}”, com a fonte de cada um.</span>
          </div>
          {logado
            ? <button type="button" className="botao" onClick={() => aoProcurarWeb(retorno.texto)} disabled={web?.carregando}>
                {web?.carregando ? 'Pesquisando…' : 'Procurar na web'}
              </button>
            : <button type="button" className="botao claro" onClick={pedirLogin}>Entrar para pesquisar</button>}
        </div>
      )}
      {web?.carregando && <p className="nota">Pesquisando na web e localizando os endereços no mapa… isso leva de 20 a 40 segundos.</p>}
      {web?.erro && <p className="aviso erro">{web.erro}</p>}
      {web?.dados && (
        <div className="web-resultados">
          <h3><Icone nome="web" tamanho={18} /> Encontrado na web {web.dados.origem === 'cache' && <small>(pesquisa já feita antes, sem custo)</small>}</h3>
          {web.dados.resultados.length === 0
            ? <p className="vazio">A pesquisa não encontrou lugares de Uberaba com endereço confiável para esse pedido.</p>
            : <div className="cartoes">
                {web.dados.resultados.map((l) => (
                  <CartaoLugar key={l.id} lugar={l} termos={f?.termos ?? []} motivo={l.motivo} fonteWeb={l.fonte_web} aoAbrir={selecionar} />
                ))}
              </div>}
          <p className="nota">Lugares guardados no banco: a próxima busca já os encontra sem nova pesquisa. Pesquisas na web hoje: {web.dados.limite.usadas}/{web.dados.limite.limite}.</p>
        </div>
      )}
    </section>
  );
}
