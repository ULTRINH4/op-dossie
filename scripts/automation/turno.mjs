/**
 * Condições que agem no início do turno e o socorro que encerra condições (Livro de Regras, pp. 310–311).
 *
 * Início do turno (só no mestre ativo, com "Condições no início do turno" ligado nas Regras da Mesa):
 * - Sangrando: cartão de Vigor DT 20 para quem controla o personagem; passa e estanca, falha e perde 1d6 PV.
 * - Em chamas: 1d6 de fogo aplicado na hora.
 * - Confuso: 1d6 rolado na hora; 6 encerra a condição.
 * - Asfixiado: conta o fôlego (rodadas = Vigor), depois pede Fortitude (DT 5 +5 por teste); falhou, cai
 *   inconsciente e perde 1d6 PV por rodada.
 * - Envenenado: lembrete só para o mestre (o efeito depende do veneno).
 * O que o sistema tira sozinho tem um botão "Desfazer" para o mestre.
 *
 * Socorro (com "Contar socorros" ligado): quando alguém fica morrendo, enlouquecendo ou sangrando, sai um
 * cartão com o botão do teste. Quem socorre seleciona o próprio token e aperta. A DT de estabilizar e de
 * acalmar sobe +5 por vez que já deu certo na cena; quem confere e tira a condição é o mestre ativo.
 *
 * Os contadores ficam na flag `turno` do personagem e valem para uma cena (o combate, ou a cena do mapa
 * fora de combate): quando a cena muda, recomeçam.
 */
import { SYSTEM_ID, PERICIAS } from '../config.mjs';
import { worldRules } from '../rules/table-rules.mjs';
import { DT_SANGRANDO, SOCORRO, dtSocorro, resultadoConfuso, direcaoConfuso, passoAsfixia } from '../rules/turno.mjs';
import { CONDICAO } from './condicoes.mjs';
import { cartao, aviso, cartaoTeste, testeDoAtor, registrarResolucao } from './opcionais.mjs';

const esc = (t) => foundry.utils.escapeHTML(String(t ?? ''));
const ligado = (id) => worldRules().automacao?.[id] !== false;
const caminhoPV = (actor) => (actor.type === 'ameaca' ? 'system.pv' : 'system.recursos.pv');
const pvDe = (actor) => foundry.utils.getProperty(actor, caminhoPV(actor)) ?? { valor: 0, max: 0 };
const mestres = () => ChatMessage.getWhisperRecipients('GM').map(u => u.id);
/** Personagem sem jogador (ameaça, NPC): o cartão vai só para o mestre, para não entregar PV nem token escondido. */
const reservado = (actor) => (actor.hasPlayerOwner ? null : mestres());

/* --- contadores da cena ------------------------------------------------------ */

const cenaAtual = () => game.combat?.id ?? canvas?.scene?.id ?? 'sem-cena';

/** Contadores do personagem nesta cena (zerados se a cena mudou). */
export function contadores(actor) {
	const f = actor.getFlag(SYSTEM_ID, 'turno');
	const cena = cenaAtual();
	return f?.cena === cena ? foundry.utils.deepClone(f) : { cena };
}
/** Grava os contadores. Cena nova: apaga os antigos antes (setFlag junta com o que já existe). */
async function salvar(actor, c) {
	const antigo = actor.getFlag(SYSTEM_ID, 'turno');
	if (antigo && antigo.cena !== c.cena) await actor.unsetFlag(SYSTEM_ID, 'turno');
	return actor.setFlag(SYSTEM_ID, 'turno', c);
}

/* --- perda de PV com "Desfazer" ---------------------------------------------- */

/** Tira PV direto (perda, não dano: sem resistência nem PV temporário). Devolve quanto saiu. */
async function perderPV(actor, n) {
	const pv = pvDe(actor);
	const perde = Math.min(Math.max(Number(n) || 0, 0), pv.valor);
	if (perde) await actor.update({ [`${caminhoPV(actor)}.valor`]: pv.valor - perde });
	return perde;
}

const botaoDesfazer = '<button type="button" data-op-desfazer><i class="fa-solid fa-rotate-left" aria-hidden="true"></i> Desfazer</button>';

/** Cartão de algo que o sistema fez sozinho no início do turno. `perda` liga o botão Desfazer do mestre. */
async function cartaoDoTurno(actor, { img, eyebrow, titulo, texto, perda = 0, encerra = null, whisper = reservado(actor) }) {
	const btns = [encerra ? `<button type="button" data-op-encerrar="${encerra.id}">${esc(encerra.rotulo)}</button>` : '', perda ? botaoDesfazer : ''].join('');
	return ChatMessage.create({
		speaker: ChatMessage.getSpeaker({ actor }),
		content: cartao({ img, eyebrow, titulo, texto, extra: btns ? `<div class="op-chatcard__btns" data-op-turno-area>${btns}</div>` : '' }),
		flags: { [SYSTEM_ID]: { turno: { actor: actor.uuid, perda, encerra: encerra?.id ?? null } } },
		...(whisper ? { whisper } : {})
	});
}

/* --- início do turno ---------------------------------------------------------- */

async function sangrando(actor) {
	await cartaoTeste(actor, {
		tipo: 'sangrando', img: CONDICAO.sangrando.img, eyebrow: 'Sangrando · início do turno', titulo: `${actor.name} está sangrando`,
		texto: `<p>Vigor DT ${DT_SANGRANDO}. Se passar, estanca e a condição termina. Se falhar, perde 1d6 PV e continua sangrando.</p>`,
		rotulo: `Rolar Vigor (DT ${DT_SANGRANDO})`, atributo: 'vig', dt: DT_SANGRANDO, extra: { titulo: 'Sangrando (Vigor)' }, whisper: reservado(actor)
	});
}

async function emChamas(actor) {
	const r = await new Roll('1d6').evaluate();
	const antes = pvDe(actor).valor;
	await actor.aplicarDano(r.total, 'fogo');
	const perda = Math.max(antes - pvDe(actor).valor, 0);
	await cartaoDoTurno(actor, {
		img: CONDICAO.emChamas.img, eyebrow: 'Em chamas · início do turno', titulo: `${actor.name} queima`,
		texto: `<p>1d6 = ${r.total} de fogo: <strong>perde ${perda} PV</strong>${perda < r.total ? ' (depois de resistência e PV temporário)' : ''}. Apagar o fogo com as mãos gasta uma ação padrão; mergulhar na água também apaga.</p>`,
		perda, encerra: { id: 'emChamas', rotulo: 'Apagou o fogo' }
	});
}

async function confuso(actor) {
	const r = await new Roll('1d6').evaluate();
	const res = resultadoConfuso(r.total);
	let texto = res.texto;
	if (res.direcao) {
		const d = await new Roll('1d8').evaluate();
		texto = `Movimenta-se para o <strong>${direcaoConfuso(d.total)}</strong> (1d8 = ${d.total}).`;
	}
	if (res.termina) await actor.toggleStatusEffect('confuso', { active: false });
	await cartaoDoTurno(actor, { img: CONDICAO.confuso.img, eyebrow: `Confuso · 1d6 = ${r.total}`, titulo: `${actor.name} está confuso`, texto: `<p>${texto}</p>` });
}

async function asfixiado(actor) {
	const c = contadores(actor);
	const a = { rodadas: 0, testes: 0, caiu: false, ...(c.asfixia ?? {}) };
	a.rodadas += 1;
	const vigor = actor.system.atributos?.vig?.valor ?? 0;
	const passo = passoAsfixia({ ...a, vigor });
	await salvar(actor, { ...c, asfixia: a });
	const img = CONDICAO.asfixiado.img;
	if (passo.fase === 'folego') {
		return cartaoDoTurno(actor, { img, eyebrow: `Asfixiado · fôlego ${a.rodadas} de ${vigor}`, titulo: `${actor.name} prende a respiração`,
			texto: `<p>${passo.resta ? `Ainda aguenta ${passo.resta} ${passo.resta === 1 ? 'rodada' : 'rodadas'} sem respirar.` : 'É a última rodada de fôlego: na próxima, Fortitude DT 5.'}</p>` });
	}
	if (passo.fase === 'teste') {
		return cartaoTeste(actor, {
			tipo: 'asfixia', img, eyebrow: 'Asfixiado · sem fôlego', titulo: `${actor.name} não consegue respirar`,
			texto: `<p>Fortitude DT ${passo.dt} (sobe 5 a cada teste). Na falha, o agente desmaia e a falta de ar tira 1d6 PV a cada rodada, até voltar a respirar ou morrer.</p>`,
			rotulo: `Rolar Fortitude (DT ${passo.dt})`, pericia: 'fortitude', dt: passo.dt, extra: { titulo: 'Asfixia (Fortitude)' }, whisper: reservado(actor)
		});
	}
	const r = await new Roll('1d6').evaluate();
	const perda = await perderPV(actor, r.total);
	return cartaoDoTurno(actor, { img, eyebrow: 'Asfixiado · inconsciente', titulo: `${actor.name} sufoca`,
		texto: `<p>1d6 = ${r.total}: <strong>perde ${perda} PV</strong>. Continua até voltar a respirar (tire a condição Asfixiado).</p>`, perda });
}

async function envenenado(actor) {
	await cartaoDoTurno(actor, { img: CONDICAO.envenenado.img, eyebrow: 'Envenenado · só o mestre vê', titulo: `${actor.name} está envenenado`,
		texto: '<p>O efeito depende do veneno. Se ele causa dano por rodada, aplique agora; dano recorrente de venenos sempre se acumula. Sem duração na descrição, dura a cena.</p>', whisper: mestres() });
}

const NO_TURNO = { sangrando, emChamas, confuso, asfixiado, envenenado };

/** Tudo que as condições do personagem pedem no início do turno dele. */
async function inicioDoTurno(actor) {
	const st = actor.statuses;
	if (st.has('dead')) return;
	// Saiu do sufoco: o fôlego recomeça da próxima vez.
	if (!st.has('asfixiado')) {
		const c = contadores(actor);
		if (c.asfixia) await actor.unsetFlag(SYSTEM_ID, 'turno.asfixia');
	}
	for (const [id, fn] of Object.entries(NO_TURNO)) {
		if (!st.has(id)) continue;
		try { await fn(actor); } catch (err) { console.error(`${SYSTEM_ID} | ${id} no início do turno`, err); }
	}
}

/* --- resultado dos cartões de teste (roda em quem apertou, que controla o personagem) --- */

registrarResolucao('sangrando', async (actor, ok) => {
	if (ok) {
		await actor.toggleStatusEffect('sangrando', { active: false });
		return 'Estancou: a condição termina.';
	}
	const r = await new Roll('1d6').evaluate();
	const perda = await perderPV(actor, r.total);
	return `1d6 = ${r.total}: perde ${perda} PV e continua sangrando.`;
});

registrarResolucao('asfixia', async (actor, ok) => {
	const c = contadores(actor);
	const a = { rodadas: 0, testes: 0, caiu: false, ...(c.asfixia ?? {}) };
	a.testes += 1;
	if (!ok) a.caiu = true;
	await salvar(actor, { ...c, asfixia: a });
	if (ok) return `Aguenta mais uma rodada. O próximo teste é DT ${5 + 5 * a.testes}.`;
	if (!actor.statuses.has('inconsciente')) await actor.toggleStatusEffect('inconsciente', { active: true });
	return 'Cai inconsciente e passa a perder 1d6 PV por rodada.';
});

/* --- socorro ------------------------------------------------------------------- */

const vezesDe = (actor, tipo) => contadores(actor).socorro?.[tipo] ?? 0;

/** Cartão com o botão do teste que encerra a condição. */
async function cartaoSocorro(actor, tipo) {
	const s = SOCORRO[tipo];
	const dt = dtSocorro(tipo, vezesDe(actor, tipo));
	const nome = PERICIAS[s.pericia].nome;
	const detalhe = tipo === 'sangrando' ? 'Ação completa.' : `A DT sobe 5 a cada vez que ${esc(actor.name)} já foi ${s.feito} nesta cena.`;
	return ChatMessage.create({
		speaker: ChatMessage.getSpeaker({ actor }),
		content: cartao({ img: CONDICAO[tipo].img, eyebrow: `${CONDICAO[tipo].nome} · socorro`, titulo: `${s.verbo} ${actor.name}`,
			texto: `<p>${nome} DT ${dt}. ${detalhe}</p><p class="op-step__hint">Quem socorre seleciona o próprio token e aperta o botão.</p>`,
			extra: `<div class="op-chatcard__btns" data-op-socorro-area><button type="button" class="op-btn-roll" data-op-socorro><i class="fa-solid fa-kit-medical" aria-hidden="true"></i> ${s.verbo} (${nome})</button></div>` }),
		flags: { [SYSTEM_ID]: { socorro: { tipo, alvo: actor.uuid } } },
		...(reservado(actor) ? { whisper: reservado(actor) } : {})
	});
}

function renderSocorro(message, html) {
	const s = message.getFlag(SYSTEM_ID, 'socorro');
	const area = html.querySelector('[data-op-socorro-area]');
	if (!s || !area || !SOCORRO[s.tipo]) return;
	const alvo = fromUuidSync(s.alvo);
	if (!alvo?.statuses.has(s.tipo)) { area.innerHTML = `<div class="op-card__test is-ok"><span>${esc(alvo?.name ?? 'O personagem')} não está mais ${CONDICAO[s.tipo].nome.toLowerCase()}.</span></div>`; return; }
	const btn = area.querySelector('[data-op-socorro]');
	const def = SOCORRO[s.tipo];
	btn.addEventListener('click', async (ev) => {
		ev.preventDefault();
		const medico = canvas.tokens?.controlled[0]?.actor ?? game.user.character;
		if (!medico) return ui.notifications.warn('Selecione o token de quem vai socorrer.');
		if (!medico.isOwner) return ui.notifications.warn(`Você não controla ${medico.name}.`);
		if (medico === alvo && s.tipo !== 'sangrando') return ui.notifications.warn(`${alvo.name} não pode socorrer a si mesmo: selecione o token de quem ajuda.`);
		const dt = dtSocorro(s.tipo, vezesDe(alvo, s.tipo));
		btn.disabled = true;
		try {
			await testeDoAtor(medico, { pericia: def.pericia, dt, titulo: `${PERICIAS[def.pericia].nome}: ${def.verbo.toLowerCase()} ${alvo.name}`, event: ev,
				extraFlags: { socorroFeito: { tipo: s.tipo, alvo: alvo.uuid, card: message.id } } });
		} catch (err) { console.error(`${SYSTEM_ID} | socorro`, err); }
		btn.disabled = false;
	});
}

/** Mestre ativo: confere a rolagem de socorro, tira a condição e conta a vez. */
async function conferirSocorro(message) {
	const f = message.getFlag(SYSTEM_ID, 'socorroFeito');
	if (!f || !SOCORRO[f.tipo] || !game.user.isActiveGM) return;
	const alvo = fromUuidSync(f.alvo);
	const total = message.rolls?.[0]?.total;
	if (!alvo || total == null || !alvo.statuses.has(f.tipo)) return;
	const def = SOCORRO[f.tipo];
	const c = contadores(alvo);
	const vezes = c.socorro?.[f.tipo] ?? 0;
	const dt = dtSocorro(f.tipo, vezes);
	if (total < dt) return;
	await alvo.toggleStatusEffect(f.tipo, { active: false });
	await salvar(alvo, { ...c, socorro: { ...(c.socorro ?? {}), [f.tipo]: vezes + 1 } });
	const proxima = def.sobe ? ` Se voltar a ficar ${CONDICAO[f.tipo].nome.toLowerCase()} nesta cena, a DT será ${dtSocorro(f.tipo, vezes + 1)}.` : '';
	const resto = f.tipo === 'morrendo' && pvDe(alvo).valor <= 0 ? ' Continua inconsciente com 0 PV.' : '';
	await aviso(alvo, { img: CONDICAO[f.tipo].img, eyebrow: `${CONDICAO[f.tipo].nome} · ${total} contra DT ${dt}`, titulo: `${alvo.name} foi ${def.feito}`, texto: `<p>A condição termina.${resto}${proxima}</p>` });
}

/* --- botões dos cartões do turno ------------------------------------------------ */

function renderTurno(message, html) {
	const t = message.getFlag(SYSTEM_ID, 'turno');
	const area = html.querySelector('[data-op-turno-area]');
	if (!t || !area) return;
	const actor = fromUuidSync(t.actor);
	const desfazer = area.querySelector('[data-op-desfazer]');
	if (desfazer) {
		if (!game.user.isGM || !actor) desfazer.remove();
		else if (message.getFlag(SYSTEM_ID, 'desfeito')) { desfazer.disabled = true; desfazer.textContent = 'Desfeito'; }
		else desfazer.addEventListener('click', async () => {
			desfazer.disabled = true;
			const pv = pvDe(actor);
			await actor.update({ [`${caminhoPV(actor)}.valor`]: Math.min(pv.valor + t.perda, pv.max) });
			await message.setFlag(SYSTEM_ID, 'desfeito', true);
		});
	}
	const encerrar = area.querySelector('[data-op-encerrar]');
	if (encerrar) {
		if (!actor?.statuses.has(t.encerra)) encerrar.remove();
		else if (!actor.isOwner) { encerrar.disabled = true; encerrar.title = `Só quem controla ${actor.name} (ou o mestre).`; }
		else encerrar.addEventListener('click', async () => {
			encerrar.disabled = true;
			await actor.toggleStatusEffect(t.encerra, { active: false });
		});
	}
	if (!area.querySelector('button')) area.remove();
}

/** Condição entrou ou saiu: redesenha os cartões que dependem dela. */
function redesenharCartoes(actor) {
	if (!actor?.uuid) return;
	for (const m of game.messages.contents.slice(-30)) {
		const f = m.flags?.[SYSTEM_ID];
		if (f?.socorro?.alvo === actor.uuid || f?.turno?.actor === actor.uuid) ui.chat?.updateMessage?.(m);
	}
}

/* --- registro ------------------------------------------------------------------- */

export function registrarTurno() {
	Hooks.on('updateCombat', async (combat, changes, options) => {
		if (!game.user.isActiveGM || !combat.started || !ligado('condicoesTurno')) return;
		if (!('turn' in changes) && !('round' in changes)) return;
		if ((options?.direction ?? 1) < 0) return;
		const actor = combat.combatant?.actor;
		if (actor) await inicioDoTurno(actor).catch(err => console.error(`${SYSTEM_ID} | condições no início do turno`, err));
	});
	Hooks.on('createActiveEffect', (efeito) => {
		const actor = efeito.parent;
		if (actor?.documentName !== 'Actor') return;
		redesenharCartoes(actor);
		if (!game.user.isActiveGM || !ligado('socorro')) return;
		for (const tipo of Object.keys(SOCORRO)) {
			if (efeito.statuses?.has(tipo)) cartaoSocorro(actor, tipo).catch(err => console.error(`${SYSTEM_ID} | cartão de socorro`, err));
		}
	});
	Hooks.on('deleteActiveEffect', (efeito) => { if (efeito.parent?.documentName === 'Actor') redesenharCartoes(efeito.parent); });
	Hooks.on('createChatMessage', (m) => { conferirSocorro(m).catch(err => console.error(`${SYSTEM_ID} | conferir socorro`, err)); });
	Hooks.on('renderChatMessageHTML', (message, html) => {
		renderSocorro(message, html);
		renderTurno(message, html);
	});
}

export const _teste = { inicioDoTurno, conferirSocorro, cartaoSocorro, perderPV };
