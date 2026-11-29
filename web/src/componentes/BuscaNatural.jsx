import { useState } from 'react';

// Caixa de busca em linguagem natural (Etapa 4).
// O texto vai para a API, que devolve os filtros entendidos. A tela então
// preenche as lacunas da frase com esses filtros: o usuário VÊ o que a IA
// entendeu e pode corrigir com um clique.
const EXEMPLOS = [
  'bar que aceite meu cachorro perto de praça, aberto agora',
  'café com wi-fi pra trabalhar amanhã de manhã',
  'pizza em conta com área externa a até 3 km',
];

export function BuscaNatural({ aoInterpretar, carregando, retorno }) {
  const [texto, setTexto] = useState('');

  const enviar = (e) => { e.preventDefault(); if (texto.trim().length >= 2) aoInterpretar(texto.trim()); };
  const usarExemplo = (ex) => { setTexto(ex); aoInterpretar(ex); };

  return (
    <section className="natural" aria-label="Busca em linguagem natural">
      <form onSubmit={enviar} className="natural-form">
        <label htmlFor="pedido" className="natural-rotulo">Peça com suas palavras</label>
        <div className="natural-linha">
          <input id="pedido" type="text" maxLength={300} value={texto} onChange={(e) => setTexto(e.target.value)}
                 placeholder="ex.: barzinho com mesa na calçada aberto agora" autoComplete="off" />
          <button type="submit" disabled={carregando || texto.trim().length < 2}>
            {carregando ? 'Entendendo…' : 'Buscar'}
          </button>
        </div>
      </form>

      {!retorno && (
        <p className="natural-exemplos">
          Experimente:{' '}
          {EXEMPLOS.map((ex, i) => (
            <span key={ex}>{i > 0 && ' · '}<button type="button" className="link" onClick={() => usarExemplo(ex)}>{ex}</button></span>
          ))}
        </p>
      )}

      {retorno?.erro && <p className="aviso erro">{retorno.erro}</p>}
      {retorno && !retorno.erro && (
        <div className="natural-retorno">
          <p>{retorno.resposta}</p>
          {retorno.interpretacao.nao_atendido?.length > 0 && (
            <p className="natural-nota">Ainda não sei filtrar por: {retorno.interpretacao.nao_atendido.join(', ')}.</p>
          )}
          <p className="natural-nota">
            {retorno.interpretacao.origem === 'llm'
              ? 'Interpretado pela IA. Confira abaixo as lacunas que ela preencheu.'
              : 'Interpretado por palavras-chave (IA indisponível). Confira as lacunas abaixo.'}
          </p>
        </div>
      )}
    </section>
  );
}
