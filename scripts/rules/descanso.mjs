/**
 * Recuperação no interlúdio (Livro de Regras, pp. 92–93).
 * Dormir recupera PV e PE iguais ao limite de PE, conforme a condição de descanso:
 * precária ×½, normal ×1, confortável ×2, luxuosa ×3. Prato nutritivo (PV) e energético (PE) sobem um
 * degrau ("dobrada se torna triplicada"). Relaxar funciona igual, mas recupera Sanidade; prato favorito
 * dá +2 e cada personagem que relaxa no mesmo interlúdio dá +1 a todos os que relaxaram.
 * Sem dependência do Foundry, para poder ser testado com Node.
 */
export const CONDICOES = {
	precaria: { nome: 'Precária', dica: 'carro, barraca' },
	normal: { nome: 'Normal', dica: 'quarto simples' },
	confortavel: { nome: 'Confortável', dica: 'hotel três estrelas' },
	luxuosa: { nome: 'Luxuosa', dica: 'hotel de luxo' }
};
export const PRATOS = {
	'': { nome: 'Sem refeição especial' },
	favorito: { nome: 'Prato favorito', dica: '+2 de Sanidade ao relaxar' },
	nutritivo: { nome: 'Prato nutritivo', dica: 'PV de dormir sobe um degrau' },
	energetico: { nome: 'Prato energético', dica: 'PE de dormir sobe um degrau' }
};

const ESCADA = [0.5, 1, 2, 3, 4];
const ORDEM = Object.keys(CONDICOES);

/** Multiplicador da condição, subindo `degraus` na escada (o último degrau é ×4). */
export function multiplicador(condicao = 'normal', degraus = 0) {
	const i = Math.max(ORDEM.indexOf(condicao), 0) + degraus;
	return ESCADA[Math.min(Math.max(i, 0), ESCADA.length - 1)];
}

const qtd = (limite, mult) => Math.floor(Math.max(Number(limite) || 0, 0) * mult);

/** Dormir: { pv, pe }. */
export function recuperacaoDormir({ limite, condicao = 'normal', prato = '' } = {}) {
	return {
		pv: qtd(limite, multiplicador(condicao, prato === 'nutritivo' ? 1 : 0)),
		pe: qtd(limite, multiplicador(condicao, prato === 'energetico' ? 1 : 0))
	};
}

/** Relaxar: Sanidade recuperada, sem o bônus de grupo (ele depende de quantos relaxaram). */
export function recuperacaoRelaxar({ limite, condicao = 'normal', prato = '' } = {}) {
	return qtd(limite, multiplicador(condicao)) + (prato === 'favorito' ? 2 : 0);
}
