/**
 * Lanternas e escuridão.
 * - Itens que iluminam (lanterna tática, celular, sinalizador, vela, holofote) acendem uma luz no token.
 *   O botão fica no HUD do token e na linha do item na ficha; só aparece para quem tem a fonte.
 * - Lanterna tática: Ofuscar (ação de movimento): um ser em alcance curto fica ofuscado por 1 rodada
 *   e imune pelo resto da cena (OPRPG p. 65).
 * - Cego no escuro (opcional): numa cena escura, agentes fora de qualquer luz ficam cegos (OPRPG p. 310).
 *   O mestre conectado calcula; só remove o cego que ele mesmo pôs.
 */
import { SYSTEM_ID } from '../config.mjs';

const CANAL = `system.${SYSTEM_ID}`;
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ''));

/** Distâncias em metros (unidade da cena). `angulo` < 360 = cone para onde o token olha. */
export const FONTES = [
	{ id: 'lanterna', nome: 'Lanterna tática', teste: /lanterna/i, luz: { dim: 9, bright: 4.5, angle: 60, color: '#fff1cc', alpha: 0.35, attenuation: 0.6 }, ofusca: true },
	{ id: 'holofote', nome: 'Holofote', teste: /holofote/i, luz: { dim: 18, bright: 9, angle: 60, color: '#f4f8ff', alpha: 0.4, attenuation: 0.5 } },
	{ id: 'sinalizador', nome: 'Sinalizador', teste: /sinalizador/i, luz: { dim: 12, bright: 6, angle: 360, color: '#ff3b2f', alpha: 0.55, animation: { type: 'torch', speed: 4, intensity: 4 } } },
	{ id: 'vela', nome: 'Vela', teste: /\bvela\b/i, luz: { dim: 3, bright: 1, angle: 360, color: '#ffb35c', alpha: 0.45, animation: { type: 'flame', speed: 3, intensity: 3 } } },
	{ id: 'celular', nome: 'Celular', teste: /celular|smartphone/i, luz: { dim: 3, bright: 0, angle: 70, color: '#dce9ff', alpha: 0.25, attenuation: 0.8 } }
];

/** Alcance curto do Ofuscar, em metros. */
const ALCANCE_CURTO = 9;
/** A partir deste nível de escuridão a cena conta como escura para o cego automático. */
const LIMIAR_ESCURO = 0.7;

export const fonteDoItem = (item) => (item?.type === 'arma' ? null : FONTES.find(f => f.teste.test(item?.name ?? '')) ?? null);
export const fontesDoAtor = (actor) => (actor?.items ?? []).filter(i => fonteDoItem(i));

/* --- acender / apagar ----------------------------------------------------- */

/**
 * Acende (ou apaga, se já estiver acesa com esse item) a luz do item no token.
 * Guarda a luz original do token para devolver quando apagar.
 */
export async function alternarLuz(tokenDoc, item) {
	const fonte = fonteDoItem(item);
	if (!tokenDoc || !fonte) return;
	if (!tokenDoc.isOwner) return ui.notifications.warn('Só quem controla o token acende a luz.');
	const acesa = tokenDoc.getFlag(SYSTEM_ID, 'luz');
	if (acesa?.item === item.id) {
		await tokenDoc.update({ light: acesa.original ?? {}, [`flags.${SYSTEM_ID}.luz`]: new foundry.data.operators.ForcedDeletion() });
		return false;
	}
	const original = acesa?.original ?? tokenDoc.toObject().light;
	const base = { dim: 0, bright: 0, angle: 360, color: null, alpha: 0.5, attenuation: 0.5, animation: { type: null } };
	await tokenDoc.update({ light: foundry.utils.mergeObject(base, fonte.luz, { inplace: false }), [`flags.${SYSTEM_ID}.luz`]: { item: item.id, fonte: fonte.id, original } });
	return true;
}

/** Tokens do ator na cena atual. */
const tokensDe = (actor) => actor?.getActiveTokens?.(false, true) ?? [];

/* --- ofuscar ---------------------------------------------------------------- */

/** Ofuscar com a lanterna tática: alvo marcado, alcance curto, imune pelo resto da cena. */
export async function ofuscar(actor, tokenOrigem = null) {
	const origem = tokenOrigem ?? tokensDe(actor)[0];
	if (!origem) return ui.notifications.warn('Coloque o token na cena para ofuscar.');
	const luz = origem.getFlag(SYSTEM_ID, 'luz');
	if (luz?.fonte !== 'lanterna') return ui.notifications.warn('Acenda a lanterna tática primeiro.');
	const alvo = [...game.user.targets][0]?.document;
	if (!alvo) return ui.notifications.warn('Marque o alvo (tecla T sobre o token) e tente de novo.');
	const dist = canvas.grid.measurePath([origem.object?.center ?? origem, alvo.object?.center ?? alvo]).distance;
	if (dist > ALCANCE_CURTO) return ui.notifications.warn(`${alvo.name} está a ${Math.round(dist)} m. O alcance curto é ${ALCANCE_CURTO} m.`);
	const pedido = { acao: 'ofuscar', alvo: alvo.uuid, origem: origem.uuid, de: game.user.id };
	if (game.user.isGM) return aplicarOfuscar(pedido);
	if (!game.users.activeGM) return ui.notifications.warn('O mestre precisa estar conectado.');
	game.socket.emit(CANAL, pedido);
}

/** Só no mestre. */
async function aplicarOfuscar({ alvo, origem, de }) {
	const tAlvo = fromUuidSync(alvo);
	const tOrigem = fromUuidSync(origem);
	const ator = tAlvo?.actor;
	if (!ator || !tOrigem?.testUserPermission(game.users.get(de), 'OWNER')) return;
	const cena = tAlvo.parent?.id;
	const imune = ator.getFlag(SYSTEM_ID, 'ofuscarImune') === cena;
	const linhas = imune
		? `<p>${esc(ator.name)} já se acostumou com a luz nesta cena. Não tem efeito.</p>`
		: `<p>${esc(ator.name)} fica <strong>ofuscado</strong> até o próximo turno de ${esc(tOrigem.name)}: −1 dado em ataques e Percepção. Depois fica imune pelo resto da cena.</p>`;
	if (!imune) {
		// Duração de 1 rodada pelo sistema de expiração do Foundry (v14): vence sozinho no combate.
		await ator.createEmbeddedDocuments('ActiveEffect', [{
			name: 'Ofuscado (lanterna)', img: 'icons/svg/sun.svg', statuses: ['ofuscado'],
			duration: { value: 1, units: 'rounds', expiry: 'turnStart' },
			flags: { [SYSTEM_ID]: { expiraRodadas: true } }
		}]);
		await ator.setFlag(SYSTEM_ID, 'ofuscarImune', cena);
	}
	await ChatMessage.create({
		speaker: ChatMessage.getSpeaker({ token: tOrigem }),
		content: `<div class="op-dossie op-chatcard"><header class="op-chatcard__head"><img src="icons/svg/sun.svg" alt=""><div><p class="op-chatcard__eyebrow">Lanterna tática · ação de movimento</p><h3>Ofuscar</h3></div></header><div class="op-chatcard__text">${linhas}</div></div>`
	});
}

/** Ofuscado vencido: apaga o efeito em vez de deixá-lo suprimido na ficha. */
function expirarOfuscado(ef, mud) {
	if (!game.user.isActiveGM || !ef.getFlag(SYSTEM_ID, 'expiraRodadas')) return;
	if (foundry.utils.getProperty(mud, 'duration.expired') === true) ef.delete();
}

/* --- cego no escuro ----------------------------------------------------------- */

const escura = (cena) => (cena?.environment?.darknessLevel ?? 0) >= LIMIAR_ESCURO;

/** Ponto do token iluminado por alguma luz (inclusive a dele). */
function iluminado(token) {
	const c = token.center;
	const pontos = [c, { x: token.x + 4, y: token.y + 4 }, { x: token.x + token.w - 4, y: token.y + token.h - 4 }];
	return pontos.some(p => canvas.effects.testInsideLight({ x: p.x, y: p.y, elevation: token.document.elevation ?? 0 }));
}

let pendente = null;
/** Recalcula com atraso curto: as luzes do canvas precisam se atualizar antes. */
export function recalcularEscuro() {
	if (!game.user.isActiveGM || !game.settings.get(SYSTEM_ID, 'cegoNoEscuro')) return;
	clearTimeout(pendente);
	pendente = setTimeout(aplicarEscuro, 400);
}

async function aplicarEscuro() {
	const cena = canvas?.scene;
	if (!cena || !canvas.ready || cena !== game.scenes.active) return;
	const noEscuro = escura(cena);
	for (const t of canvas.tokens.placeables) {
		const ator = t.actor;
		if (ator?.type !== 'agente') continue;
		const marcado = ator.effects.find(e => e.statuses.has('cego') && e.getFlag(SYSTEM_ID, 'escuro'));
		const deveCego = noEscuro && !iluminado(t);
		if (deveCego && !ator.statuses.has('cego')) {
			const [ef] = await ator.createEmbeddedDocuments('ActiveEffect', [{
				name: 'Cego (escuro)', img: 'icons/svg/blind.svg', statuses: ['cego'],
				description: '<p>No escuro, sem luz por perto. Some quando entrar numa luz.</p>',
				flags: { [SYSTEM_ID]: { escuro: true } }
			}]);
			if (ef) ui.notifications.info(`${ator.name} está no escuro: cego.`);
		} else if (!deveCego && marcado) await marcado.delete();
	}
}

/** Desliga o cego automático: tira os que ele pôs. */
async function limparEscuro() {
	for (const a of game.actors) {
		const ids = a.effects.filter(e => e.getFlag(SYSTEM_ID, 'escuro')).map(e => e.id);
		if (ids.length) await a.deleteEmbeddedDocuments('ActiveEffect', ids);
	}
	for (const t of canvas?.tokens?.placeables ?? []) {
		if (t.actor?.isToken) {
			const ids = t.actor.effects.filter(e => e.getFlag(SYSTEM_ID, 'escuro')).map(e => e.id);
			if (ids.length) await t.actor.deleteEmbeddedDocuments('ActiveEffect', ids);
		}
	}
}

/* --- interface -------------------------------------------------------------- */

/** Botões no HUD do token: uma luz por item; Ofuscar quando a lanterna tática está acesa. */
function hudToken(hud, html) {
	const tokenDoc = hud.document ?? hud.object?.document;
	const ator = tokenDoc?.actor;
	const fontes = fontesDoAtor(ator);
	if (!fontes.length || !tokenDoc.isOwner) return;
	const coluna = html.querySelector('.col.right') ?? html.querySelector('.right');
	if (!coluna) return;
	const acesa = tokenDoc.getFlag(SYSTEM_ID, 'luz');
	for (const item of fontes) {
		const f = fonteDoItem(item);
		const ligado = acesa?.item === item.id;
		const b = document.createElement('button');
		b.type = 'button';
		b.className = `control-icon op-luz-hud ${ligado ? 'active' : ''}`;
		b.dataset.tooltip = `${ligado ? 'Apagar' : 'Acender'}: ${item.name}`;
		b.setAttribute('aria-label', b.dataset.tooltip);
		b.innerHTML = `<i class="fa-solid ${f.id === 'celular' ? 'fa-mobile-screen' : f.id === 'vela' ? 'fa-fire-flame-simple' : f.id === 'sinalizador' ? 'fa-fire' : 'fa-lightbulb'}" aria-hidden="true"></i>`;
		b.addEventListener('click', async (ev) => { ev.preventDefault(); ev.stopPropagation(); await alternarLuz(tokenDoc, item); hud.render(); });
		coluna.append(b);
	}
	if (acesa?.fonte === 'lanterna') {
		const b = document.createElement('button');
		b.type = 'button';
		b.className = 'control-icon op-luz-hud';
		b.dataset.tooltip = 'Ofuscar o alvo marcado (ação de movimento)';
		b.setAttribute('aria-label', b.dataset.tooltip);
		b.innerHTML = '<i class="fa-solid fa-sun" aria-hidden="true"></i>';
		b.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); ofuscar(ator, tokenDoc); });
		coluna.append(b);
	}
}

/** Botão de luz na linha do item, na ficha do agente. */
function fichaAgente(app, html) {
	const ator = app.document;
	if (ator?.type !== 'agente' || !ator.isOwner) return;
	const tok = tokensDe(ator)[0];
	const acesa = tok?.getFlag(SYSTEM_ID, 'luz');
	for (const li of html.querySelectorAll('li[data-item-id]')) {
		const item = ator.items.get(li.dataset.itemId);
		const f = fonteDoItem(item);
		const ctl = li.querySelector('.op-row__ctl');
		if (!f || !ctl || ctl.querySelector('.op-luz-btn')) continue;
		const ligado = acesa?.item === item.id;
		const b = document.createElement('button');
		b.type = 'button';
		b.className = `op-luz-btn ${ligado ? 'is-on' : ''}`;
		b.dataset.tooltip = tok ? `${ligado ? 'Apagar' : 'Acender'} (${f.nome.toLowerCase()})` : 'Coloque o token na cena para acender';
		b.setAttribute('aria-label', b.dataset.tooltip);
		b.disabled = !tok;
		b.innerHTML = '<i class="fa-solid fa-lightbulb" aria-hidden="true"></i>';
		b.addEventListener('click', async (ev) => { ev.preventDefault(); ev.stopPropagation(); await alternarLuz(tok, item); app.render(); });
		ctl.prepend(b);
		if (f.ofusca && ligado) {
			const o = document.createElement('button');
			o.type = 'button';
			o.className = 'op-luz-btn';
			o.dataset.tooltip = 'Ofuscar o alvo marcado (ação de movimento)';
			o.setAttribute('aria-label', o.dataset.tooltip);
			o.innerHTML = '<i class="fa-solid fa-sun" aria-hidden="true"></i>';
			o.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); ofuscar(ator, tok); });
			ctl.prepend(o);
		}
	}
}

export function registrarConfigLuz() {
	game.settings.register(SYSTEM_ID, 'cegoNoEscuro', {
		name: 'Cego no escuro automático',
		hint: 'Em cenas escuras (escuridão 70% ou mais), agentes fora de qualquer luz ficam cegos e deixam de ficar ao entrar numa luz. Lanternas, celulares e luzes do mapa contam.',
		scope: 'world', config: true, type: Boolean, default: true,
		onChange: (v) => { if (!game.user.isActiveGM) return; if (v) recalcularEscuro(); else limparEscuro(); }
	});
}

export function registrarLuz() {
	Hooks.on('renderTokenHUD', hudToken);
	Hooks.on('renderAgenteSheet', fichaAgente);
	// Luz apagada quando o item sai da ficha.
	Hooks.on('deleteItem', async (item) => {
		if (!fonteDoItem(item) || !game.user.isActiveGM) return;
		for (const t of tokensDe(item.parent)) if (t.getFlag(SYSTEM_ID, 'luz')?.item === item.id) await t.update({ light: t.getFlag(SYSTEM_ID, 'luz').original ?? {}, [`flags.${SYSTEM_ID}.luz`]: new foundry.data.operators.ForcedDeletion() });
	});
	// Cego no escuro: recalcula quando algo que mexe em luz ou posição muda.
	Hooks.on('updateToken', (doc, mud) => { if (['x', 'y', 'light', 'hidden', 'rotation', 'elevation'].some(k => k in mud)) recalcularEscuro(); });
	Hooks.on('createToken', recalcularEscuro);
	Hooks.on('updateScene', (s, mud) => { if (foundry.utils.hasProperty(mud, 'environment') || 'lights' in mud) recalcularEscuro(); });
	for (const h of ['createAmbientLight', 'updateAmbientLight', 'deleteAmbientLight', 'canvasReady', 'lightingRefresh']) Hooks.on(h, recalcularEscuro);
	Hooks.on('updateActiveEffect', expirarOfuscado);
	Hooks.once('ready', () => {
		game.socket.on(CANAL, (msg) => { if (msg?.acao === 'ofuscar' && game.user.isActiveGM) aplicarOfuscar(msg); });
	});
}
