/**
 * Pedido de um jogador para o mestre aplicar o dano (ou a cura) de um cartão em alvos que o jogador
 * não controla. Sem dependência do Foundry: é a conferência que o computador do mestre faz antes de aplicar.
 */
const MULT_DANO = [0.5, 1, 2];

/**
 * @param {object} pedido  { mult, alvos }  o que o jogador pediu
 * @param {object} cartao  { existe, controlaFalante, cura, alvos, aplicados }  o que o cartão diz
 *   (`aplicados`: alvos em que este dano já foi aplicado; um pedido não repete o dano neles)
 * @returns {{ ok: boolean, motivo?: string, alvos?: string[] }}  `alvos`: em quem aplicar
 */
export function conferirPedidoDeDano(pedido, cartao) {
	if (!cartao?.existe) return { ok: false, motivo: 'o cartão não tem esse dano' };
	if (!cartao.controlaFalante) return { ok: false, motivo: 'quem pediu não controla quem rolou' };
	const mult = Number(pedido?.mult);
	if (cartao.cura ? mult !== -1 : !MULT_DANO.includes(mult)) return { ok: false, motivo: 'multiplicador inválido' };
	const alvos = pedido?.alvos ?? [];
	if (!alvos.length) return { ok: false, motivo: 'pedido sem alvo' };
	const doCartao = new Set(cartao.alvos ?? []);
	if (!alvos.every(u => doCartao.has(u))) return { ok: false, motivo: 'alvo que não está no cartão' };
	const feitos = new Set(cartao.aplicados ?? []);
	const faltam = alvos.filter(u => !feitos.has(u));
	if (!faltam.length) return { ok: false, motivo: 'já aplicado em todos os alvos' };
	return { ok: true, alvos: faltam };
}
