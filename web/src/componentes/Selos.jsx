// Selos de origem e situação.
// - "fictício": lugar criado para testes (não existe em Uberaba);
// - "da web": lugar real encontrado numa pesquisa na web, com fonte;
// - situação: aberto, fechado ou "horário não informado".
export function SeloFicticio({ fonte }) {
  if (fonte === 'ficticio') return <span className="selo-ficticio" title="Local fictício, criado para os testes do sistema (não existe em Uberaba)">fictício</span>;
  if (fonte === 'web') return <span className="selo-web" title="Lugar real encontrado numa pesquisa na web">da web</span>;
  return null;
}

export function Situacao({ aberto, informado, agora = false }) {
  if (informado === false) return <span className="situacao sem-horario">Horário não informado</span>;
  return <span className={`situacao ${aberto ? 'aberto' : 'fechado'}`}>{aberto ? (agora ? 'Aberto agora' : 'Aberto') : (agora ? 'Fechado agora' : 'Fechado')}</span>;
}
