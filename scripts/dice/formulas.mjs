/**
 * Fórmulas de rolagem, sem dependência do Foundry (testadas com Node em tests/).
 */

/**
 * Teste de Ordem Paranormal: um d20 por dado e fica o maior, mais o bônus.
 * Abaixo de 1 dado: rola 2 (mais um por dado faltando) e fica com o pior (Livro de Regras, p. 15).
 */
export function formulaTeste(dados, bonus = 0) {
	const d = Number(dados) || 0;
	const base = d > 0 ? `${d}d20kh` : `${2 - d}d20kl`;
	const b = Number(bonus) || 0;
	return b ? `${base} ${b > 0 ? '+' : '-'} ${Math.abs(b)}` : base;
}

/** "2d6+1" ×3 → "6d6+1": no crítico, multiplica só os dados. */
export function multiplicarDados(formula, mult) {
	return String(formula).replace(/(\d*)d(\d+)/g, (m, n, f) => `${(Number(n) || 1) * mult}d${f}`);
}
