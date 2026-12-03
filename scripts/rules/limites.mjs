/**
 * Limites de conjuração (Livro de Regras):
 * - gasto por uso: no máximo o limite de PE por turno do personagem (p. 75; Tabela 1.2);
 * - círculo: ocultista lança 2º círculo em NEX 25%, 3º em 55% e 4º em 85% (Escolhido pelo Outro Lado);
 *   as outras classes, pelo poder Aprender Ritual, 2º em 45% e 3º em 75%;
 * - formas Discente e Verdadeiro podem exigir um círculo e afinidade com o elemento do ritual.
 * Sem dependência do Foundry, para poder ser testado com Node.
 */

/** NEX equivalente a um número de passos de progressão (1 passo = 5%). */
export const nexEquivalente = (passos) => Math.min(Math.max(Number(passos) || 0, 0) * 5, 100);

/** Maior círculo de ritual que o personagem pode lançar. */
export function circuloMaximo({ classe = '', passos = 1 } = {}) {
	const nex = nexEquivalente(passos);
	if (classe === 'ocultista') return nex >= 85 ? 4 : nex >= 55 ? 3 : nex >= 25 ? 2 : 1;
	return nex >= 75 ? 3 : nex >= 45 ? 2 : 1;
}

/**
 * Motivos pelos quais uma forma de ritual (ou um poder) não pode ser usada. Lista vazia = pode.
 * @param {{custo?: number, circuloMin?: number|null, afinidade?: boolean, elemento?: string}} forma
 * @param {{limite?: number, circuloMax?: number, afinidade?: string}} personagem  limite 0 = sem limite
 * @returns {string[]}
 */
export function bloqueios(forma = {}, personagem = {}) {
	const motivos = [];
	const limite = Number(personagem.limite) || 0;
	if (limite > 0 && (Number(forma.custo) || 0) > limite) motivos.push(`acima do limite por turno (${limite})`);
	if (forma.circuloMin && forma.circuloMin > (personagem.circuloMax ?? 1)) motivos.push(`requer acesso ao ${forma.circuloMin}º círculo`);
	if (forma.afinidade && (!forma.elemento || personagem.afinidade !== forma.elemento)) motivos.push('requer afinidade com o elemento');
	return motivos;
}
