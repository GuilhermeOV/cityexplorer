// Selos usados nas listas e nos detalhes desde a junção com dados reais:
// - "fictício": lugar criado para testes (não existe em Uberaba);
// - situação: aberto, fechado ou "horário não informado" (a fonte real
//   — OpenStreetMap — muitas vezes não traz o horário; aí não afirmamos nada).
export function SeloFicticio({ fonte }) {
  if (fonte !== 'ficticio') return null;
  return <span className="selo-ficticio" title="Local fictício, criado para os testes do sistema (não existe em Uberaba)">fictício</span>;
}

export function Situacao({ aberto, informado, agora = false }) {
  if (informado === false) return <span className="estado sem-horario">Horário não informado</span>;
  return <span className={aberto ? 'estado aberto' : 'estado'}>{aberto ? (agora ? 'Aberto agora' : 'Aberto') : (agora ? 'Fechado agora' : 'Fechado')}</span>;
}
