/**
 * Conteúdo do mestre: os compêndios do sistema são refeitos a cada versão, então ficam trancados.
 * O que o mestre cria ou corrige mora num compêndio do mundo; quando um item de lá tem a mesma
 * chave de um do sistema (a mesma classe, origem ou trilha), vale o do mundo.
 */
import { SYSTEM_ID } from '../config.mjs';

const TIPO_DO_PACOTE = { classes: 'classe', origens: 'origem', trilhas: 'trilha', poderes: 'poder', rituais: 'ritual' };

/**
 * Junta itens do sistema e do mundo; com a mesma chave, o do mundo substitui o do sistema.
 * Sem dependência do Foundry, para poder ser testado com Node.
 * @param {object[]} doSistema
 * @param {object[]} doMundo
 * @param {(item: object) => string} chaveDe  itens sem chave entram todos
 */
export function juntarComOMundo(doSistema = [], doMundo = [], chaveDe = (i) => i?.system?.chave) {
	const porChave = new Map();
	const soltos = [];
	for (const item of [...doSistema, ...doMundo]) {
		const chave = chaveDe(item);
		if (chave) porChave.set(chave, item); else soltos.push(item);
	}
	return [...porChave.values(), ...soltos];
}

/**
 * Itens de um compêndio do sistema ("classes", "origens", "trilhas", "poderes", "rituais") somados
 * aos do mesmo tipo nos compêndios do mundo.
 * @param {string} nome
 * @param {(item: object) => string} [chaveDe]
 */
export async function itensDosCompendios(nome, chaveDe) {
	const tipo = TIPO_DO_PACOTE[nome];
	const doSistema = (await game.packs.get(`${SYSTEM_ID}.${nome}`)?.getDocuments()) ?? [];
	const doMundo = [];
	for (const pack of game.packs) {
		if (pack.metadata.packageType !== 'world' || pack.documentName !== 'Item') continue;
		try {
			const index = await pack.getIndex();
			if (!index.some(i => i.type === tipo)) continue;
			doMundo.push(...(await pack.getDocuments()).filter(d => d.type === tipo));
		} catch (err) { console.error(`${SYSTEM_ID} | compêndio ${pack.collection}`, err); }
	}
	return juntarComOMundo(doSistema, doMundo, chaveDe);
}

/** Tranca os compêndios que o sistema refaz, para ninguém editar o que será apagado. Só o mestre ativo. */
export async function trancarCompendios(nomes) {
	if (!game.user.isActiveGM) return;
	for (const nome of nomes) {
		const pack = game.packs.get(`${SYSTEM_ID}.${nome}`);
		if (pack && !pack.locked) await pack.configure({ locked: true });
	}
}
