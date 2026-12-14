/**
 * Ritual ativo: ritual com duração vira um Active Effect.
 * Com alvos, cada alvo recebe "Ritual: <nome>"; sem alvo ou com área, quem conjurou recebe
 * "Sustentando: <nome>" (é esse efeito que mantém a área no mapa). A marca no mapa (fx/efeitos.mjs)
 * é desenhada a partir desses efeitos: apagar o efeito na ficha apaga a marca.
 *
 * O efeito leva as mudanças (changes) e condições dos Active Effects do próprio item do ritual, se houver.
 * Reconjurar o mesmo ritual de quem conjurou no mesmo alvo troca o efeito antigo pelo novo.
 * Duração: cena some no fim do combate e quando o mestre troca de cena; definida com rodadas expira
 * sozinha (luz.mjs apaga efeitos com a flag expiraRodadas que venceram); sustentada e permanente
 * ficam até alguém encerrar.
 *
 * Quem não controla o alvo pede ao mestre conectado pelo socket do sistema.
 */
import { SYSTEM_ID } from '../config.mjs';
import { planoDoRitualAtivo, dentroDaArea, ID_CINERARIA, formulaDeRodadas } from '../fx/rituais-fx.mjs';
import { worldRules } from '../rules/table-rules.mjs';
import { formasDoRitual } from './conjurar.mjs';
import { gravarNoCartao } from '../dice/no-cartao.mjs';

const CANAL = `system.${SYSTEM_ID}`;
const FLAG = 'ritualAtivo';
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ''));

/** Flag de ritual ativo de um efeito (ou undefined). */
export const ritualAtivoDe = (efeito) => efeito?.getFlag?.(SYSTEM_ID, FLAG);

/** Atores do mundo e de tokens não vinculados, sem repetir. */
function todosOsAtores() {
	const atores = new Set(game.actors);
	for (const scene of game.scenes) for (const t of scene.tokens) if (!t.actorLink && t.actor) atores.add(t.actor);
	return [...atores];
}

/** Efeitos de ritual ativo do mundo, opcionalmente só os que passam no filtro (recebe a flag). */
export function efeitosDeRitual(filtro = () => true) {
	const lista = [];
	for (const a of todosOsAtores()) for (const e of a.effects) {
		const ra = ritualAtivoDe(e);
		if (ra && filtro(ra, e)) lista.push(e);
	}
	return lista;
}

/** Id do livro do ritual de um efeito (efeitos antigos não guardam: vem do item de origem). */
function idDoRitual(ra, e) {
	if (ra.ritualId !== undefined) return ra.ritualId;
	try { return fromUuidSync(e.origin)?.system?.fonte?.id ?? ''; } catch { return ''; }
}

/**
 * Formas das Cinerárias ativas que cobrem o centro do token (na cena dele).
 * Quem conjura ali dentro recebe os modificadores da névoa (efeitoDaNevoa em fx/rituais-fx.mjs).
 */
export function nevoasSobre(token) {
	if (!token?.center) return [];
	const cenaId = token.document?.parent?.id ?? canvas?.scene?.id;
	return efeitosDeRitual((ra, e) => !e.disabled && ra.area && (!ra.cenaId || ra.cenaId === cenaId)
		&& idDoRitual(ra, e) === ID_CINERARIA && dentroDaArea(ra.area, token.center))
		.map(e => { const ra = ritualAtivoDe(e); return ra.forma ?? game.messages.get(ra.card)?.getFlag(SYSTEM_ID, 'ritual')?.forma ?? 'normal'; });
}

/** Efeitos ligados a um cartão de ritual. */
export const efeitosDoCartao = (cardId) => efeitosDeRitual(ra => ra.card === cardId);

/** Apaga efeitos agrupando por ator (uma chamada por ator). */
async function apagar(efeitos) {
	const porAtor = new Map();
	for (const e of efeitos) {
		const a = e.parent;
		if (!a) continue;
		if (!porAtor.has(a)) porAtor.set(a, []);
		porAtor.get(a).push(e.id);
	}
	for (const [a, ids] of porAtor) {
		const existem = ids.filter(id => a.effects.has(id));
		if (existem.length) await a.deleteEmbeddedDocuments('ActiveEffect', existem);
	}
}

/** Mudanças e condições dos Active Effects do item do ritual (v14 guarda as mudanças em system.changes). */
function mecanicaDoItem(item) {
	const changes = [], statuses = new Set();
	for (const e of item?.effects ?? []) {
		const o = e.toObject();
		changes.push(...(o.system?.changes ?? o.changes ?? []));
		for (const s of o.statuses ?? []) statuses.add(s);
	}
	return { changes, statuses: [...statuses] };
}

/** Dados do Active Effect de um ritual ativo. */
function dadosDoEfeito({ card, conjurador, item, forma, plano, area, segredo, papel }) {
	const r = card.getFlag(SYSTEM_ID, 'ritual');
	const { changes, statuses } = mecanicaDoItem(item);
	const nomeForma = forma && forma.id !== 'normal' ? ` (${forma.nome})` : '';
	return {
		name: `${papel === 'alvo' ? 'Ritual' : 'Sustentando'}: ${item.name}${nomeForma}`,
		img: item.img,
		origin: item.uuid,
		description: `<p><em>Conjurado por ${esc(conjurador.name)}. ${esc(item.system.duracao?.texto || '')}</em></p>${forma?.texto ?? ''}`,
		statuses,
		system: { changes },
		...(plano.rodadas ? { duration: { value: plano.rodadas, units: 'rounds', expiry: 'turnStart' } } : {}),
		flags: { [SYSTEM_ID]: {
			[FLAG]: {
				card: card.id, itemId: item.id, ritualId: item.system.fonte?.id || '', forma: forma?.id ?? 'normal', nome: item.name, elemento: r?.elemento ?? item.system.elemento ?? '',
				conjurador: conjurador.uuid, aura: plano.aura, fimDaCena: plano.fimDaCena, segredo: !!segredo,
				...(area ? { area, cenaId: card.speaker?.scene ?? canvas?.scene?.id ?? null } : {})
			},
			...(plano.rodadas ? { expiraRodadas: true } : {})
		} }
	};
}

/** Quem recebe o efeito, a partir do cartão: atores dos alvos, ou quem conjurou. */
function destinosDoCartao(card, conjurador, plano) {
	if (plano.em === 'conjurador') return [{ ator: conjurador, papel: 'conjurador' }];
	const vistos = new Set(), lista = [];
	for (const uuid of card.getFlag(SYSTEM_ID, 'ritual')?.alvos ?? []) {
		let ator = null;
		try { ator = fromUuidSync(uuid)?.actor ?? null; } catch { /* token apagado */ }
		if (!ator || vistos.has(ator)) continue;
		vistos.add(ator);
		lista.push({ ator, papel: 'alvo' });
	}
	return lista;
}

/** O que o cartão pede: quem conjurou, o item, a forma, o plano e os destinos. null se não há efeito. */
function lerCartao(card) {
	const r = card?.getFlag(SYSTEM_ID, 'ritual');
	if (!r?.persiste) return null;
	const conjurador = ChatMessage.getSpeakerActor(card.speaker);
	const item = conjurador?.items.get(r.itemId);
	if (!item) return null;
	const plano = planoDoRitualAtivo({ chave: item.system.duracao?.chave, texto: item.system.duracao?.texto, nAlvos: r.alvos?.length ?? 0, area: r.area });
	if (!plano) return null;
	const forma = formasDoRitual(item).find(f => f.id === r.forma) ?? null;
	return { r, conjurador, item, forma, plano, destinos: destinosDoCartao(card, conjurador, plano) };
}

const duracaoLigada = () => worldRules().automacao?.duracaoRituais !== false;

/**
 * Duração em dados ("1d4+1 rodadas"): rola uma vez e o efeito passa a expirar sozinho.
 * O resultado sai no chat (só para o mestre, se o ritual foi conjurado em segredo).
 */
async function comDuracaoRolada({ item, plano }, card) {
	if (plano.rodadas || !duracaoLigada() || item.system.duracao?.chave !== 'definida') return plano;
	const formula = formulaDeRodadas(item.system.duracao?.texto);
	if (!formula) return plano;
	const roll = await new Roll(formula).evaluate();
	const rodadas = Math.max(roll.total, 1);
	await roll.toMessage({ speaker: card.speaker, flavor: `<span class="op-flavor">Duração de ${esc(item.name)}: ${rodadas} ${rodadas === 1 ? 'rodada' : 'rodadas'}</span>`, ...(card.whisper?.length ? { whisper: card.whisper } : {}) });
	return { ...plano, rodadas };
}

/** Troca de cena: lembra o mestre dos rituais que continuam ativos (sustentados e de duração longa). */
async function lembrarRituaisAtivos() {
	if (!game.user.isActiveGM || !duracaoLigada()) return;
	const ativos = efeitosDeRitual((ra, e) => ra.aura && !ra.fimDaCena && !e.disabled);
	if (!ativos.length) return;
	const linhas = ativos.map(e => `<li><strong>${esc(ritualAtivoDe(e).nome)}</strong> em ${esc(e.parent?.name)}${e.duration?.value ? ` (${e.duration.value} rodadas)` : ''}</li>`).join('');
	await ChatMessage.create({
		whisper: ChatMessage.getWhisperRecipients('GM').map(u => u.id),
		content: `<div class="op-dossie op-chatcard op-regra"><header class="op-chatcard__head"><img src="icons/svg/clockwork.svg" alt=""><div><p class="op-chatcard__eyebrow">Troca de cena · só o mestre vê</p><h3>Rituais ainda ativos</h3></div></header><div class="op-chatcard__text"><p>Estes rituais não terminam sozinhos fora de combate. Confira se a duração já passou e encerre os que acabaram (botão Encerrar no cartão, ou apague o efeito na ficha).</p><ul>${linhas}</ul></div></div>`
	});
}

/** Cria os efeitos do cartão (quem chama precisa poder editar todos os destinos). */
async function criarEfeitos(card, lido) {
	const { r, conjurador, item, forma, destinos } = lido;
	const segredo = card.whisper?.length > 0;
	const plano = await comDuracaoRolada(lido, card);
	for (const { ator, papel } of destinos) {
		// Reconjurar: o efeito antigo do mesmo ritual, de quem conjurou, sai antes do novo.
		const antigos = ator.effects.filter(e => { const ra = ritualAtivoDe(e); return ra && ra.itemId === item.id && ra.conjurador === conjurador.uuid; });
		if (antigos.length) await apagar(antigos);
		const dados = dadosDoEfeito({ card, conjurador, item, forma, plano, area: r.area, segredo, papel });
		await ator.createEmbeddedDocuments('ActiveEffect', [dados]);
	}
}

/**
 * Chamado logo depois do cartão ser criado, por quem conjurou.
 * Se este usuário não controla algum alvo, o mestre conectado cria os efeitos.
 */
export async function aplicarRitualAtivo(card) {
	const lido = lerCartao(card);
	if (!lido?.destinos.length) return;
	const pode = game.user.isGM || lido.destinos.every(d => d.ator.isOwner);
	if (pode) return criarEfeitos(card, lido);
	if (!game.users.activeGM) {
		ui.notifications.warn(`Sem mestre conectado: o efeito de ${lido.item.name} não foi posto nos alvos. Peça ao mestre para reconjurar ou aplicar.`);
		return;
	}
	game.socket.emit(CANAL, { acao: 'ritualAtivo', id: card.id, de: game.user.id });
}

/** Marca o cartão como encerrado (o rodapé mostra "Ritual encerrado"). Só o mestre ativo grava. */
async function marcarEncerrado(card) {
	if (!card || !game.user.isActiveGM) return;
	if (card.getFlag(SYSTEM_ID, 'resultados')?.encerrado) return;
	await card.update({ [`flags.${SYSTEM_ID}.resultados.encerrado`]: true });
}

/** Botão "Encerrar" do cartão: apaga os efeitos de todos os alvos daquele ritual. */
export async function encerrarRitual(card) {
	const efeitos = efeitosDoCartao(card.id);
	if (game.user.isGM || efeitos.every(e => e.parent?.isOwner)) {
		await apagar(efeitos);
		await gravarNoCartao(card, 'encerrado', true);
		return;
	}
	if (!game.users.activeGM) return ui.notifications.warn('Sem mestre conectado: só dá para encerrar nos alvos que você controla (apague o efeito na ficha).');
	game.socket.emit(CANAL, { acao: 'encerrarRitual', id: card.id, de: game.user.id });
}

/** Mestre: encerra todos os rituais ativos (efeitos e cartões). */
export async function encerrarTodos() {
	if (!game.user.isGM) return 0;
	const efeitos = efeitosDeRitual();
	const cards = new Set(efeitos.map(e => ritualAtivoDe(e).card));
	await apagar(efeitos);
	for (const id of cards) await marcarEncerrado(game.messages.get(id));
	return cards.size;
}

/** Fim da cena (fim do combate ou troca de cena): saem os rituais de duração "cena". */
async function fimDaCena() {
	if (!game.user.isActiveGM) return;
	await apagar(efeitosDeRitual(ra => ra.fimDaCena));
}

/** Quem pediu pelo socket controla quem fala no cartão? */
function controlaFalante(card, user) {
	const falante = ChatMessage.getSpeakerActor(card.speaker);
	return falante ? falante.testUserPermission(user, 'OWNER') : card.author?.id === user.id;
}

/** Re-desenha o cartão; se foi o último efeito dele, marca o cartão como encerrado. */
function aoMudarEfeito(efeito, apagado) {
	const ra = ritualAtivoDe(efeito);
	if (!ra) return;
	const card = game.messages.get(ra.card);
	if (!card) return;
	if (apagado && !efeitosDoCartao(card.id).length) marcarEncerrado(card).catch(err => console.error(`${SYSTEM_ID} | encerrar cartão`, err));
	else ui.chat?.updateMessage?.(card);
}

export function registrarRitualAtivo() {
	Hooks.on('deleteCombat', () => fimDaCena().catch(err => console.error(`${SYSTEM_ID} | fim da cena (rituais)`, err)));
	Hooks.on('updateScene', (scene, mud) => { if (mud.active === true) fimDaCena().then(lembrarRituaisAtivos).catch(err => console.error(`${SYSTEM_ID} | troca de cena (rituais)`, err)); });
	Hooks.on('createActiveEffect', (e) => aoMudarEfeito(e, false));
	Hooks.on('deleteActiveEffect', (e) => aoMudarEfeito(e, true));
	Hooks.once('ready', () => game.socket.on(CANAL, async (msg) => {
		if (!['ritualAtivo', 'encerrarRitual'].includes(msg?.acao) || !game.user.isActiveGM) return;
		const card = game.messages.get(msg.id), user = game.users.get(msg.de);
		if (!card || !user || !controlaFalante(card, user)) return;
		try {
			if (msg.acao === 'encerrarRitual') return await encerrarRitual(card);
			// Idempotente: o mesmo pedido duas vezes não duplica os efeitos.
			if (efeitosDoCartao(card.id).length) return;
			const lido = lerCartao(card);
			if (lido?.destinos.length) await criarEfeitos(card, lido);
		} catch (err) { console.error(`${SYSTEM_ID} | ritual ativo pelo socket`, err); }
	}));
}
