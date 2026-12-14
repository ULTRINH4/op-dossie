/**
 * Rolagens que atualizam o próprio cartão, em vez de mandar uma mensagem nova ao chat.
 * 1. Os dados 3D do Dice So Nice rolam para todos e quem rolou espera parar.
 * 2. O resultado (total, fórmula e faces) vai para flags.op-dossie.resultados do cartão. A rolagem
 *    não é anexada ao cartão: o Dice So Nice animaria de novo as rolagens somadas a uma mensagem.
 * Quem não pode editar o cartão (ex.: o jogador resistindo num cartão do mestre) pede ao mestre
 * conectado pelo socket do sistema. Sem mestre, devolve false e quem chamou faz a mensagem antiga.
 */
import { SYSTEM_ID } from '../config.mjs';

const CANAL = `system.${SYSTEM_ID}`;
/** Caminhos de resultados que um jogador pode pedir ao mestre para gravar (veja registrarSocketCartoes). */
const DO_ALVO = ['resist', 'defesa', 'presenca', 'interludio_dormir', 'interludio_relaxar'];
const DO_FALANTE = ['ataque', 'danos', 'custo', 'dadoUso', 'encerrado'];

/** Chave segura para usar num caminho de flag (sem pontos). */
export const chaveFlag = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_');

/** Mostra os dados 3D para todos (Dice So Nice) e espera parar neste computador. */
export async function mostrarDados(roll) {
	if (!game.dice3d?.showForRoll || !roll) return;
	try { await game.dice3d.showForRoll(roll, game.user, true); } catch (err) { console.warn(`${SYSTEM_ID} | Dice So Nice`, err); }
}

/** Monta a atualização: resultado no caminho dado. */
function dadosDaAtualizacao(card, caminho, valor) {
	return { [`flags.${SYSTEM_ID}.resultados.${caminho}`]: valor };
}

/**
 * Grava o resultado no cartão.
 * @returns {Promise<boolean>} false se ninguém pôde gravar (sem permissão e sem mestre conectado)
 */
export async function gravarNoCartao(card, caminho, valor, roll = null) {
	const data = dadosDaAtualizacao(card, caminho, valor);
	if (card.canUserModify(game.user, 'update')) { await card.update(data); return true; }
	const gm = game.users.activeGM;
	if (!gm) return false;
	game.socket.emit(CANAL, { acao: 'atualizarCartao', id: card.id, data, de: game.user.id });
	return true;
}

/** O mestre conectado faz as atualizações pedidas pelos jogadores. */
export function registrarSocketCartoes() {
	game.socket.on(CANAL, async (msg) => {
		if (msg?.acao !== 'atualizarCartao' || !game.user.isActiveGM) return;
		const card = game.messages.get(msg.id);
		if (!card) return;
		// Pelo socket só passam dois tipos de pedido, cada um conferido contra quem pediu:
		// 1. resistência, reação de defesa ou Presença de um alvo: só de quem controla esse alvo;
		// 2. ataque, dano, Custo do Paranormal e dado de uso do cartão: só de quem controla quem fala nele.
		const user = game.users.get(msg.de);
		const chaves = Object.keys(msg.data ?? {});
		if (!user || !chaves.length) return;
		const base = `flags.${SYSTEM_ID}.resultados.`;
		const falante = ChatMessage.getSpeakerActor(card.speaker);
		const controlaFalante = falante ? falante.testUserPermission(user, 'OWNER') : card.author?.id === user.id;
		for (const k of chaves) {
			if (!k.startsWith(base)) return;
			const caminho = k.slice(base.length);
			if (DO_ALVO.some(p => caminho.startsWith(`${p}.`))) {
				const alvo = msg.data[k]?.uuid && fromUuidSync(msg.data[k].uuid);
				const ator = alvo?.actor ?? alvo;
				if (!ator?.testUserPermission?.(user, 'OWNER')) return;
			} else if (DO_FALANTE.some(p => caminho === p || caminho.startsWith(`${p}.`))) {
				if (!controlaFalante) return;
			} else return;
		}
		await card.update(msg.data);
	});
}

/** Resultados gravados no cartão. */
export const resultados = (card) => card?.getFlag(SYSTEM_ID, 'resultados') ?? {};
