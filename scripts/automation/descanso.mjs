/**
 * Interlúdio: o mestre escolhe a condição de descanso e o cartão traz, para cada agente, as ações
 * Dormir e Relaxar com a recuperação do livro (regras em rules/descanso.mjs). Quem controla o agente
 * clica; cada ação vale uma vez por interlúdio. Ao encerrar, o mestre soma o bônus de quem relaxou junto.
 * As outras ações de interlúdio (exercitar-se, ler, manutenção, revisar caso) seguem na mão.
 * Sem Sanidade (PD no lugar de PE e SAN): dormir recupera PV e PD; relaxar recupera PD.
 */
import { SYSTEM_ID } from '../config.mjs';
import { CONDICOES, PRATOS, recuperacaoDormir, recuperacaoRelaxar } from '../rules/descanso.mjs';
import { gravarNoCartao, resultados, chaveFlag } from '../dice/no-cartao.mjs';
import { zerarUsos } from './poderes.mjs';

const esc = (t) => foundry.utils.escapeHTML(String(t ?? ''));
const ator = (uuid) => { try { const d = fromUuidSync(uuid); return d?.actor ?? d ?? null; } catch { return null; } };

/** Agentes que descansam: personagens de jogadores e agentes com token na cena. */
function agentesDoInterludio() {
	// Token não vinculado tem a própria cópia da ficha: é ela que descansa, não o personagem da lista.
	const lista = new Map();
	const comToken = new Set();
	for (const t of canvas?.scene?.tokens ?? []) {
		if (t.actor?.type !== 'agente') continue;
		comToken.add(t.actorId);
		lista.set(t.actor.uuid, t.actor);
	}
	for (const a of game.actors) if (a.type === 'agente' && a.hasPlayerOwner && !comToken.has(a.id)) lista.set(a.uuid, a);
	return [...lista.values()];
}

/** Abre o interlúdio: pergunta a condição, devolve os usos de poderes e manda o cartão. */
export async function abrirInterludio() {
	if (!game.user.isGM) return ui.notifications.warn('Só o mestre abre um interlúdio.');
	const opcoes = Object.entries(CONDICOES).map(([id, c]) => `<option value="${id}" ${id === 'normal' ? 'selected' : ''}>${c.nome} (${c.dica})</option>`).join('');
	const condicao = await foundry.applications.api.DialogV2.wait({
		window: { title: 'Interlúdio', icon: 'fa-solid fa-mug-hot' },
		classes: ['op-dossie', 'op-interludio-dialog'],
		position: { width: 400 },
		content: `<p class="op-lead">Onde o grupo descansa? A condição multiplica o que cada agente recupera ao dormir e relaxar.</p>
			<div class="form-group"><label for="op-int-cond">Condição de descanso</label><select id="op-int-cond" name="condicao">${opcoes}</select></div>`,
		buttons: [
			{ action: 'abrir', label: 'Abrir interlúdio', icon: 'fa-solid fa-mug-hot', default: true, callback: (ev, btn) => btn.form.elements.condicao.value },
			{ action: 'cancel', label: 'Cancelar' }
		],
		rejectClose: false
	});
	if (!condicao || condicao === 'cancel' || !CONDICOES[condicao]) return null;
	const agentes = agentesDoInterludio();
	const comTokens = new Set(agentes);
	for (const t of canvas?.scene?.tokens ?? []) if (t.actor) comTokens.add(t.actor);
	await zerarUsos([...comTokens], ['rodada', 'cena', 'interludio']);
	const linhas = agentes.length
		? `<ul class="op-targets op-interludio__lista">${agentes.map(a => `<li class="op-target" data-alvo="${esc(a.uuid)}"><img src="${esc(a.img)}" alt=""><span class="op-target__name">${esc(a.name)}</span></li>`).join('')}</ul>`
		: '<p class="op-step__hint">Nenhum agente de jogador encontrado.</p>';
	return ChatMessage.create({
		content: `<div class="op-dossie op-chatcard op-interludio-card">
			<header class="op-chatcard__head"><img src="icons/svg/tankard.svg" alt=""><div><p class="op-chatcard__eyebrow">Interlúdio · descanso ${esc(CONDICOES[condicao].nome.toLowerCase())}</p><h3>Interlúdio</h3></div></header>
			<div class="op-chatcard__text"><p>Cada agente faz até duas ações. Dormir e relaxar valem uma vez cada. Poderes de uma vez por cena e por interlúdio voltaram.</p></div>
			${linhas}<div class="op-interludio__fim" data-op-interludio-fim></div></div>`,
		flags: { [SYSTEM_ID]: { interludio: { condicao, agentes: agentes.map(a => a.uuid) } } }
	});
}

/** O que a ação recupera para este agente, já limitado ao que falta. */
function calcular(actor, acao, condicao, prato) {
	const s = actor.system;
	const limite = s.limitePEBase ?? s.limitePE ?? 1;
	const r = s.recursos;
	const falta = (k) => Math.max(r[k].max - r[k].valor, 0);
	const esforco = s.semSanidade ? 'pd' : 'pe';
	// Euforia Catatônica: não recupera PE de nenhuma forma (OPRPG p. 175).
	const semPE = actor.effects.some(e => !e.disabled && e.getFlag(SYSTEM_ID, 'insanidade') === 'euforia');
	if (acao === 'dormir') {
		const d = recuperacaoDormir({ limite, condicao, prato });
		return { pv: Math.min(d.pv, falta('pv')), [esforco]: semPE ? 0 : Math.min(d.pe, falta(esforco)), semPE };
	}
	const k = s.semSanidade ? 'pd' : 'san';
	return { [k]: Math.min(recuperacaoRelaxar({ limite, condicao, prato }), falta(k)) };
}

const ROTULO = { pv: 'PV', pe: 'PE', pd: 'PD', san: 'SAN' };
const textoGanho = (g) => Object.entries(g).filter(([k]) => ROTULO[k]).map(([k, v]) => `+${v} ${ROTULO[k]}`).join(', ');

async function agir(card, uuid, acao, prato) {
	const info = card.getFlag(SYSTEM_ID, 'interludio');
	const actor = ator(uuid);
	if (!actor?.isOwner) return ui.notifications.warn('Só quem controla o agente (ou o mestre) faz isto.');
	const chave = `interludio_${acao}`;
	if (resultados(card)[chave]?.[chaveFlag(uuid)]) return;
	const ganho = calcular(actor, acao, info.condicao, prato);
	// Grava antes de aplicar: um segundo clique não recupera de novo.
	const gravou = await gravarNoCartao(card, `${chave}.${chaveFlag(uuid)}`, { uuid, prato, ganho });
	if (!gravou) return ui.notifications.warn('Sem mestre conectado para registrar a ação no cartão.');
	const upd = {};
	for (const [k, v] of Object.entries(ganho)) if (ROTULO[k] && v > 0) upd[`system.recursos.${k}.valor`] = actor.system.recursos[k].valor + v;
	if (Object.keys(upd).length) await actor.update(upd);
}

/** Bônus de quem relaxou junto: +1 de Sanidade (ou PD) por agente que relaxou, para cada um deles. */
async function encerrar(card) {
	const relaxaram = Object.values(resultados(card).interludio_relaxar ?? {});
	const n = relaxaram.length;
	await gravarNoCartao(card, 'interludio_fim', { n });
	for (const r of relaxaram) {
		const actor = ator(r.uuid);
		if (!actor) continue;
		const k = actor.system.semSanidade ? 'pd' : 'san';
		const rec = actor.system.recursos[k];
		await actor.update({ [`system.recursos.${k}.valor`]: Math.min(rec.valor + n, rec.max) });
	}
}

function renderCartao(message, html) {
	const info = message.getFlag(SYSTEM_ID, 'interludio');
	if (!info) return;
	html.classList.add('op-dossie', 'op-msg');
	const res = resultados(message);
	const fim = res.interludio_fim;
	for (const li of html.querySelectorAll('.op-target[data-alvo]')) {
		const uuid = li.dataset.alvo;
		const k = chaveFlag(uuid);
		const actor = ator(uuid);
		const feito = { dormir: res.interludio_dormir?.[k], relaxar: res.interludio_relaxar?.[k] };
		const caixa = document.createElement('div');
		caixa.className = 'op-interludio__acoes';
		const pode = !!actor?.isOwner && !fim;
		const prato = feito.dormir?.prato || feito.relaxar?.prato || '';
		const sel = document.createElement('select');
		sel.className = 'op-interludio__prato';
		sel.setAttribute('aria-label', `Refeição de ${actor?.name ?? 'agente'}`);
		sel.innerHTML = Object.entries(PRATOS).map(([id, p]) => `<option value="${id}" ${id === prato ? 'selected' : ''} title="${esc(p.dica ?? '')}">${esc(p.nome)}</option>`).join('');
		sel.disabled = !pode || !!(feito.dormir && feito.relaxar) || !!prato;
		caixa.append(sel);
		for (const [acao, rotulo, icone] of [['dormir', 'Dormir', 'fa-bed'], ['relaxar', 'Relaxar', 'fa-spa']]) {
			const f = feito[acao];
			if (f) {
				const extra = acao === 'relaxar' && fim?.n ? ` (+${fim.n} em grupo)` : '';
				const vazio = !textoGanho(f.ganho).replace(/\+0 \w+,? ?/g, '').trim();
				caixa.insertAdjacentHTML('beforeend', `<span class="op-target__state is-hit" title="${esc(f.ganho.semPE ? 'Euforia Catatônica: não recupera PE.' : '')}">${rotulo}: ${vazio ? 'já estava no máximo' : esc(textoGanho(f.ganho))}${extra}</span>`);
				continue;
			}
			if (fim) continue;
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 'op-target__btn';
			b.innerHTML = `<i class="fa-solid ${icone}" aria-hidden="true"></i> ${rotulo}`;
			if (!pode) { b.disabled = true; b.classList.add('is-locked'); b.title = `Só quem controla ${actor?.name ?? 'o agente'} (ou o mestre) faz isto.`; }
			else if (actor) b.title = `Recupera ${textoGanho(calcular(actor, acao, info.condicao, sel.value))}`;
			sel.addEventListener('change', () => { if (pode && actor) b.title = `Recupera ${textoGanho(calcular(actor, acao, info.condicao, sel.value))}`; });
			b.addEventListener('click', (ev) => { ev.preventDefault(); b.disabled = true; agir(message, uuid, acao, sel.value).catch(err => { console.error(err); b.disabled = false; }); });
			caixa.append(b);
		}
		li.append(caixa);
	}
	const rodape = html.querySelector('[data-op-interludio-fim]');
	if (!rodape) return;
	const n = Object.keys(res.interludio_relaxar ?? {}).length;
	if (fim) { rodape.innerHTML = `<p class="op-step__hint">Interlúdio encerrado.${fim.n ? ` Quem relaxou recebeu +${fim.n} (um ponto por agente que relaxou).` : ''}</p>`; return; }
	if (!game.user.isGM) return;
	const b = document.createElement('button');
	b.type = 'button';
	b.className = 'op-step__btn';
	b.innerHTML = '<i class="fa-solid fa-flag-checkered" aria-hidden="true"></i> Encerrar interlúdio';
	b.title = n ? `Quem relaxou recebe +${n} de Sanidade ou PD (um ponto por agente que relaxou).` : 'Fecha o cartão: ninguém mais dorme ou relaxa neste interlúdio.';
	b.addEventListener('click', (ev) => { ev.preventDefault(); b.disabled = true; encerrar(message).catch(err => { console.error(err); b.disabled = false; }); });
	rodape.append(b);
}

export function registrarDescanso() {
	Hooks.on('renderChatMessageHTML', renderCartao);
}

export const _teste = { calcular, agentesDoInterludio };
