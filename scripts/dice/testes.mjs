/**
 * Rolagens de Ordem Paranormal.
 * Teste: rola um d20 por ponto do atributo e fica com o maior; com 0, rola 2d20 e fica com o menor.
 */
import { SYSTEM_ID, TIPOS_DANO } from '../config.mjs';
import { penalidadeDados } from '../automation/condicoes.mjs';
import { gastarMunicao, resumoMunicao } from '../automation/municao.mjs';
import { alvosAtuais, atorDoAlvo, nomeDoAlvo, htmlAlvos, attrAlvos } from '../automation/alvos.mjs';
import { mostrarDados, gravarNoCartao, resultados, chaveFlag } from './no-cartao.mjs';
import { REACOES, podeReagir, reagir, contraAtacar, defesaNoCartao, bonusEsquiva, rdBloqueio, rotuloDefesa } from '../automation/reacoes.mjs';
import { formulaTeste, multiplicarDados, abreAjustes } from './formulas.mjs';
import { conferirPedidoDeDano } from '../rules/dano-pedido.mjs';
import { multiplicadorDaResistencia } from '../rules/resistencia.mjs';
import { textoLongo } from '../rules/ficha-visual.mjs';

const CANAL = `system.${SYSTEM_ID}`;
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ''));

// As fórmulas ficam em formulas.mjs (sem Foundry, com testes); continuam exportadas daqui para quem já importa.
export { formulaTeste, multiplicarDados };

/**
 * Texto comprido de cartão (ritual, poder, item) entra recolhido e abre no clique.
 * Nada é guardado: quando a mensagem é redesenhada, volta recolhido.
 */
function recolherTexto(bloco) {
	if (!textoLongo(bloco.innerHTML)) return;
	bloco.classList.add('is-recolhido');
	const botao = document.createElement('button');
	botao.type = 'button';
	botao.className = 'op-vermais';
	botao.setAttribute('aria-expanded', 'false');
	botao.textContent = 'Ler tudo';
	botao.addEventListener('click', (ev) => {
		ev.preventDefault(); ev.stopPropagation();
		const aberto = !bloco.classList.toggle('is-recolhido');
		botao.setAttribute('aria-expanded', String(aberto));
		botao.textContent = aberto ? 'Recolher' : 'Ler tudo';
	});
	bloco.after(botao);
	// Chat largo (destacado da barra): se o texto coube inteiro, não há o que abrir.
	requestAnimationFrame(() => {
		if (!bloco.isConnected || !bloco.offsetParent || !bloco.classList.contains('is-recolhido')) return;
		if (bloco.scrollHeight <= bloco.clientHeight + 2) { bloco.classList.remove('is-recolhido'); botao.remove(); }
	});
}

/** Preferência de cada pessoa: clicar rola na hora (Shift abre a janela) ou clicar abre a janela (Shift rola). */
export function registrarConfigRolagem() {
	game.settings.register(SYSTEM_ID, 'cliqueDireto', {
		name: 'Rolar direto ao clicar',
		hint: 'Só no seu computador. Ligado: clicar numa perícia, atributo ou ataque rola na hora, e Shift+clique abre a janela de dados e bônus extras. Desligado: clicar abre a janela, e Shift+clique rola na hora.',
		scope: 'client', config: true, type: Boolean, default: true
	});
}
const cliqueDireto = () => game.settings.get(SYSTEM_ID, 'cliqueDireto') !== false;

/** Janela rápida de ajustes (dados e bônus extras). */
async function ajustes(titulo) {
	return foundry.applications.api.DialogV2.wait({
		window: { title: titulo, icon: 'fa-solid fa-dice-d20' },
		position: { width: 360 },
		classes: ['op-dossie', 'op-roll-dialog'],
		content: `<div class="op-roll-adj">
			<label>Dados extras <input type="number" name="dados" value="0" step="1"></label>
			<label>Bônus extra <input type="number" name="bonus" value="0" step="1"></label>
			<p class="op-roll-adj__hint">${cliqueDireto() ? 'Sem Shift, o clique rola direto, sem esta janela.' : 'Segure Shift ao clicar para rolar direto, sem esta janela.'}</p>
		</div>`,
		buttons: [{
			action: 'rolar', label: 'Rolar', icon: 'fa-solid fa-dice-d20', default: true,
			callback: (ev, btn) => ({ dados: Number(btn.form.elements.dados.value) || 0, bonus: Number(btn.form.elements.bonus.value) || 0 })
		}],
		rejectClose: false
	});
}

/**
 * @param {object} o
 * @param {Actor} o.actor
 * @param {number} o.dados    dados do atributo
 * @param {number} o.bonus    bônus fixo
 * @param {string} o.titulo
 * @param {Event} [o.event]   decide se a janela de ajustes abre (ver abreAjustes em formulas.mjs)
 * @param {number} [o.dt]
 */
export async function rolarTeste({ actor, dados, bonus = 0, titulo, event, dt = null, nota = '', extraFlags = {} }) {
	let adj = { dados: 0, bonus: 0 };
	if (abreAjustes(event, cliqueDireto())) {
		const r = await ajustes(titulo);
		if (!r) return null;
		adj = r;
	}
	const totalDados = (Number(dados) || 0) + adj.dados;
	const roll = await new Roll(formulaTeste(totalDados, bonus + adj.bonus), actor?.getRollData?.() ?? {}).evaluate();
	const ok = dt != null ? roll.total >= dt : null;
	await roll.toMessage({
		speaker: ChatMessage.getSpeaker({ actor, token: actor.token }),
		flavor: `<span class="op-flavor">${esc(titulo)}${dt != null ? ` · DT ${dt} · <strong class="${ok ? 'op-ok' : 'op-fail'}">${ok ? 'sucesso' : 'falha'}</strong>` : ''}</span>${nota ? `<small class="op-cond-note">${esc(nota)}</small>` : ''}`,
		flags: { [SYSTEM_ID]: { teste: { titulo, dt }, ...extraFlags } }
	});
	return roll;
}

/** Valor do dado mantido (para crítico). */
export function dadoMantido(roll) {
	const d = roll.dice.find(t => t.faces === 20);
	return d?.results.find(r => r.active)?.result ?? 0;
}

const NOME_TIPO = { 'corpo a corpo': 'corpo a corpo', arremesso: 'arremesso', disparo: 'disparo', fogo: 'arma de fogo' };

/**
 * Usar uma arma: manda para o chat um cartão em etapas. Quem controla o atacante rola o ataque;
 * se acertar, o botão de dano aparece e ele rola o dano. Nada é rolado sozinho.
 */
export async function rolarAtaque({ actor, item, contraAtaque = false }) {
	const s = item.system;
	const pericia = s.periciaAtaque;
	const alvos = alvosAtuais();
	const mun = resumoMunicao(actor, item);
	const teste = s.testeDados > 0 ? `${s.testeDados}d20${s.bonusAtaque ? (s.bonusAtaque > 0 ? `+${s.bonusAtaque}` : s.bonusAtaque) : ''}` : '';
	const stats = [
		['Teste', teste], ['Ataques', s.ataques > 1 ? `×${s.ataques}` : ''],
		['Dano', `${s.dano.formula}${TIPOS_DANO[s.dano.tipo] ? ` ${TIPOS_DANO[s.dano.tipo].toLowerCase()}` : ''}`],
		['Crítico', `${s.critico.margem} / ×${s.critico.multiplicador}`],
		['Alcance', s.alcance], ['Munição', mun]
	].filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');
	const nomePericia = teste ? `Teste ${teste}` : (pericia === 'luta' ? 'Luta' : 'Pontaria');
	return ChatMessage.create({
		speaker: ChatMessage.getSpeaker({ actor, token: actor.token }),
		content: `<div class="op-dossie op-chatcard op-weapon">
			<header class="op-chatcard__head"><img src="${esc(item.img)}" alt="">
				<div><p class="op-chatcard__eyebrow">${contraAtaque ? 'Contra-ataque · ' : ''}${NOME_TIPO[s.tipo] ?? 'arma'} · ${nomePericia}</p><h3>${esc(item.name)}</h3></div></header>
			<dl class="op-chatcard__stats">${stats}</dl>
			<ol class="op-steps">
				<li class="op-step" data-op-step="ataque">
					<p class="op-step__label">Ataque <small>${nomePericia} contra a Defesa</small></p>
					<div class="op-step__body">${htmlAlvos(alvos)}
						<button type="button" class="op-step__btn" data-op-atacar><i class="fa-solid fa-dice-d20"></i> Rolar ataque</button></div></li>
				<li class="op-step" data-op-step="dano">
					<p class="op-step__label">Dano <small>se acertar</small></p>
					<div class="op-step__body"><p class="op-step__hint">Role o ataque primeiro.</p></div></li>
			</ol></div>`,
		flags: { [SYSTEM_ID]: { arma: { itemId: item.id, alvos, contraAtaque } } }
	});
}

/** Rolagem de ataque de um cartão (a mensagem da rolagem guarda o resultado com ataqueDe). */
async function atacarDoCartao(card, event) {
	const info = card.getFlag(SYSTEM_ID, 'arma');
	const actor = ChatMessage.getSpeakerActor(card.speaker);
	const item = actor?.items.get(info?.itemId);
	if (!item) { ui.notifications.warn('A arma não está mais na ficha.'); return null; }
	const s = item.system;
	const pericia = s.periciaAtaque;
	const calc = actor.system.periciasCalc?.[pericia];
	const attr = actor.system.atributos?.[calc?.atributo ?? (pericia === 'luta' ? 'for' : 'agi')]?.valor ?? 1;
	let adj = { dados: 0, bonus: 0 };
	if (abreAjustes(event, cliqueDireto())) {
		const r = await ajustes(`Ataque com ${item.name}`);
		if (!r) return null;
		adj = r;
	}
	const mun = await gastarMunicao(actor, item);
	if (!mun.ok) return null;
	const pen = penalidadeDados(actor, { pericia, ataque: true, corpoACorpo: s.tipo === 'corpo a corpo', arma: item });
	// Teste do bloco do livro (dados próprios) ou da perícia de quem ataca.
	const formula = s.testeDados > 0
		? formulaTeste(s.testeDados + adj.dados - pen.n, (s.bonusAtaque || 0) + adj.bonus)
		: formulaTeste(attr + adj.dados - pen.n, (calc?.total ?? 0) + (s.bonusAtaque || 0) + adj.bonus);
	// "x2": cada ataque rolado separado.
	const n = Math.max(s.ataques || 1, 1);
	const rolls = [];
	for (let i = 0; i < n; i++) rolls.push(await new Roll(formula).evaluate());
	const roll = rolls[0];
	const critico = dadoMantido(roll) >= s.critico.margem;
	// Alvos do cartão; se não havia, os que quem rola marcou agora. A Esquiva escolhida soma na Defesa.
	const alvos = (info.alvos?.length ? info.alvos : alvosAtuais()).map(a => {
		const ator = atorDoAlvo(a.uuid);
		const base = ator?.system?.defesaTotal ?? ator?.system?.defesa ?? a.defesa;
		return { ...a, defesa: base == null ? null : base + bonusEsquiva(card, a.uuid) };
	});
	const notas = [pen.n ? pen.nota : '', mun.nota].filter(Boolean);
	const ataque = { itemId: item.id, critico, total: roll.total, formula: roll.formula, dados: dadosDe(roll), alvos: alvos.map(a => a.uuid), alvosInfo: alvos, notas };
	if (n > 1) ataque.serie = rolls.map(r => ({ total: r.total, dados: dadosDe(r), critico: dadoMantido(r) >= s.critico.margem }));
	// O resultado entra no próprio cartão; os dados 3D rolam antes, para todos.
	for (const r of rolls) await mostrarDados(r);
	// Dado de uso fora do combate: rola quando a ação terminar (errou todos: agora; acertou: depois do dano).
	const totais = rolls.map(r => r.total);
	const errouTodos = alvos.length > 0 && alvos.every(a => a.defesa != null && totais.every(t => t < a.defesa));
	const posAtaque = async (noCartao) => {
		if (!mun.dadoUso) return;
		const { marcarPendente, rolarDadoUso } = await import('../automation/dado-uso.mjs');
		if (noCartao) await marcarPendente(card, mun.dadoUso, item, { errouTodos });
		else await rolarDadoUso(mun.dadoUso, { motivo: `ataque com ${item.name}` });
	};
	if (await gravarNoCartao(card, 'ataque', ataque, roll)) { await posAtaque(true); return roll; }
	await roll.toMessage({
		speaker: card.speaker,
		flavor: `<span class="op-flavor">${esc(item.name)}: ataque${critico ? ' · <strong class="op-ok">crítico</strong>' : ''}</span>${notas.map(n => `<small class="op-cond-note">${esc(n)}</small>`).join('')}`,
		flags: { [SYSTEM_ID]: { ataqueDe: card.id, ataque } }
	});
	await posAtaque(false);
	return roll;
}

/** Faces dos d20 (mantido marcado) para mostrar no cartão. */
function dadosDe(roll) {
	return roll.dice.flatMap(d => d.results.map(r => ({ v: r.result, f: d.faces, ativo: r.active !== false })));
}
const htmlDados = (dados = []) => dados.length ? `<span class="op-card__dados" aria-label="Dados">${dados.map(d => `<b class="${d.ativo ? '' : 'is-fora'}">${d.v}</b>`).join('')}</span>` : '';

/** Resultado do ataque: no cartão (novo) ou na mensagem de rolagem ligada a ele (cartões antigos). */
function resultadoAtaque(card) {
	return resultados(card).ataque ?? mensagemDe(card, 'ataqueDe')?.getFlag(SYSTEM_ID, 'ataque') ?? null;
}

/** Última mensagem ligada a um cartão (rolagem de ataque, de dano...). */
export function mensagemDe(card, chave, filtro = () => true) {
	return game.messages.contents.findLast(m => m.getFlag(SYSTEM_ID, chave) === card.id && filtro(m)) ?? null;
}

/** Etapas do cartão de arma conforme o que já foi rolado. */
function renderCartaoArma(message, html) {
	const info = message.getFlag(SYSTEM_ID, 'arma');
	const passoAtaque = html.querySelector('[data-op-step="ataque"] .op-step__body');
	const passoDano = html.querySelector('[data-op-step="dano"] .op-step__body');
	if (!info || !passoAtaque || !passoDano) return;
	const actor = ChatMessage.getSpeakerActor(message.speaker);
	const item = actor?.items.get(info.itemId);
	const corpoACorpo = item?.system.tipo === 'corpo a corpo';
	const at = resultadoAtaque(message);
	if (!at) {
		botoesDefesa(message, passoAtaque, { corpoACorpo, ataqueFeito: false });
		const btn = passoAtaque.querySelector('[data-op-atacar]');
		if (!btn) return;
		travar(btn, controlaFalante(message), `Só ${message.speaker?.alias ?? 'quem ataca'} (ou o mestre) rola o ataque.`);
		btn.addEventListener('click', async (ev) => {
			ev.preventDefault();
			if (!controlaFalante(message) || resultadoAtaque(message)) return;
			btn.disabled = true;
			const r = await atacarDoCartao(message, ev).catch(err => { console.error(err); return null; });
			if (!r) btn.disabled = false;
		});
		return;
	}
	const alvos = at.alvosInfo ?? [];
	// Cada ataque do "x2" (ou o único) com o próprio resultado.
	const serie = at.serie ?? [{ total: at.total, dados: at.dados, critico: at.critico }];
	const acertosDe = (t) => alvos.filter(a => a.defesa == null || t >= a.defesa);
	const linhas = serie.map((r, i) => {
		const hit = acertosDe(r.total);
		// Crítico é um acerto com o dado na margem: se não acertou ninguém, é só um erro.
		const resumo = r.critico && (hit.length || !alvos.length) ? 'Crítico!' : alvos.length ? `acertou ${hit.length} de ${alvos.length}` : 'sem alvo marcado';
		const rot = serie.length > 1 ? `${i + 1}º ataque` : 'Ataque';
		return `<div class="op-card__test ${hit.length || !alvos.length ? 'is-ok' : 'is-fail'}"><span>${rot} <strong>${r.total}</strong>${htmlDados(r.dados)}</span><span>${resumo}</span></div>`;
	}).join('');
	const melhor = Math.max(...serie.map(r => r.total));
	passoAtaque.innerHTML = `${linhas}${(at.notas ?? []).map(n => `<small class="op-cond-note">${esc(n)}</small>`).join('')}
		${htmlAlvos(alvos, { ataque: serie.length > 1 ? melhor : at.total })}`;
	// Quem não foi acertado por nenhum ataque corpo a corpo pode contra-atacar.
	botoesDefesa(message, passoAtaque, { corpoACorpo, ataqueFeito: true, errouAlvo: (uuid) => { const a = alvos.find(x => x.uuid === uuid); return a?.defesa != null && serie.every(r => r.total < a.defesa); } });
	const comAcerto = serie.map((r, i) => ({ ...r, i, hit: acertosDe(r.total) })).filter(r => r.hit.length || !alvos.length);
	if (!comAcerto.length) {
		passoDano.innerHTML = `<p class="op-step__hint">${serie.length > 1 ? 'Errou todos.' : 'Errou.'} Sem dano.</p>`;
		return;
	}
	if (!item) { passoDano.innerHTML = '<p class="op-step__hint">A arma não está mais na ficha.</p>'; return; }
	const s = item.system;
	// Ataque do bloco do livro já traz o bônus no dano; senão, corpo a corpo soma a Força.
	const forca = s.corpoACorpo && !(s.testeDados > 0) ? actor.system.atributos?.for?.valor ?? 0 : 0;
	passoDano.classList.add('op-chatcard__btns');
	passoDano.innerHTML = (alvos.length ? '' : '<p class="op-step__hint">Sem alvo marcado: confira a Defesa antes de rolar.</p>')
		+ comAcerto.map(r => {
			const mult = r.critico ? s.critico.multiplicador : 1;
			const dice = mult > 1 ? multiplicarDados(s.dano.formula, mult) : s.dano.formula;
			const formula = [dice, forca ? `${forca}` : '', s.bonusDano].filter(Boolean).join(' + ');
			const qual = serie.length > 1 ? ` (${r.i + 1}º ataque)` : '';
			const rotulo = `${r.critico ? `Rolar dano crítico ×${mult}` : 'Rolar dano'}${qual}`;
			return botaoDano(formula, `${item.name}: dano${r.critico ? ' crítico' : ''}${qual}`, s.dano.tipo, rotulo, r.hit);
		}).join('');
}

/**
 * Botões das reações de defesa em cada alvo do cartão de arma (Esquiva/Bloqueio antes do ataque,
 * Contra-ataque depois de errar) e a reação já escolhida.
 */
function botoesDefesa(message, passo, { corpoACorpo, ataqueFeito, errouAlvo = () => false }) {
	for (const li of passo.querySelectorAll('.op-target[data-alvo]')) {
		const uuid = li.dataset.alvo;
		const escolhida = defesaNoCartao(message, uuid);
		if (escolhida) {
			li.insertAdjacentHTML('beforeend', `<span class="op-target__reacao">${esc(rotuloDefesa(escolhida))}</span>`);
			continue;
		}
		const tipos = ataqueFeito ? (errouAlvo(uuid) && corpoACorpo ? ['contra'] : []) : (corpoACorpo ? ['esquiva', 'bloqueio'] : ['esquiva']);
		for (const tipo of tipos) {
			const p = podeReagir(message, uuid, tipo, { corpoACorpo, ataqueFeito, errou: errouAlvo(uuid) });
			// Quem não controla o alvo nem vê o botão; para quem controla, o motivo aparece se não puder.
			if (!p.ok && /Só quem controla/.test(p.motivo ?? '')) continue;
			const r = REACOES[tipo];
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 'op-target__btn op-target__btn--reacao';
			b.innerHTML = `<i class="fa-solid ${r.icone}" aria-hidden="true"></i> ${r.verbo}`;
			b.title = p.ok ? `${r.nome} (reação de defesa: uma por rodada)` : p.motivo;
			if (!p.ok) { b.disabled = true; b.classList.add('is-locked'); }
			b.addEventListener('click', async (ev) => {
				ev.preventDefault();
				const ag = podeReagir(message, uuid, tipo, { corpoACorpo, ataqueFeito: !!resultadoAtaque(message), errou: errouAlvo(uuid) });
				if (!ag.ok) return ui.notifications.warn(ag.motivo);
				b.disabled = true;
				if (tipo === 'contra') await contraAtacar(message, uuid);
				else await reagir(message, uuid, tipo);
			});
			li.append(b);
		}
	}
}

export function botaoDano(formula, titulo, tipo, rotulo, alvos = []) {
	const nome = TIPOS_DANO[tipo] ?? '';
	return `<button type="button" class="op-btn-roll" data-op-roll="${encodeURIComponent(formula)}" data-op-title="${encodeURIComponent(titulo)}" data-op-type="${esc(tipo ?? '')}"${attrAlvos(alvos)}>
		<i class="fa-solid fa-burst" aria-hidden="true"></i> ${esc(rotulo)} <small>${esc(formula)}${nome ? ` ${nome.toLowerCase()}` : ''}</small></button>`;
}

export function botaoCura(formula, titulo, alvos = []) {
	return `<button type="button" class="op-btn-roll" data-op-roll="${encodeURIComponent(formula)}" data-op-title="${encodeURIComponent(titulo)}" data-op-type="cura"${attrAlvos(alvos)}>
		<i class="fa-solid fa-heart-pulse" aria-hidden="true"></i> Cura <small>${esc(formula)}</small></button>`;
}

/** Quem pode usar cada botão: desliga para os outros e explica no title. */
function travar(btn, pode, motivo) {
	if (pode) return;
	btn.disabled = true;
	btn.classList.add('is-locked');
	btn.title = motivo;
}

/** O usuário controla quem fala na mensagem (o atacante ou conjurador)? */
export function controlaFalante(message) {
	if (game.user.isGM) return true;
	const ator = ChatMessage.getSpeakerActor(message.speaker);
	return ator ? ator.isOwner : message.isAuthor;
}

/** Botões nos cartões: rolar dano/cura e aplicar nos tokens selecionados. */
export function registrarBotoesChat() {
	// Quando uma rolagem ligada a um cartão chega ou some, o cartão se redesenha em todos os clientes.
	const redesenhar = (m) => {
		for (const k of ['ataqueDe', 'danoDe']) {
			const card = game.messages.get(m.getFlag(SYSTEM_ID, k));
			if (card) ui.chat?.updateMessage?.(card);
		}
	};
	Hooks.on('createChatMessage', redesenhar);
	Hooks.on('deleteChatMessage', redesenhar);
	// Dano em alvo que o jogador não controla: o mestre conectado confere o cartão e aplica.
	Hooks.once('ready', () => game.socket.on(CANAL, (msg) => {
		if (msg?.acao === 'aplicarDano' && game.user.isActiveGM) atenderPedidoDeDano(msg).catch(err => console.error(`${SYSTEM_ID} | pedido de dano`, err));
	}));
	Hooks.on('renderChatMessageHTML', (message, html) => {
		renderCartaoArma(message, html);
		for (const bloco of html.querySelectorAll('.op-chatcard__text')) recolherTexto(bloco);
		if (message.flags?.[SYSTEM_ID] || html.querySelector('.op-chatcard, .op-attack')) {
			html.classList.add('op-dossie', 'op-msg');
			const el = html.querySelector('[class*="op-el--"]')?.className.match(/op-el--(\w+)/)?.[1];
			if (el) html.classList.add(`op-el--${el}`);
			// No ataque, o resultado vem antes dos botões de dano.
			const btns = html.querySelector('.op-attack .op-btns');
			const roll = html.querySelector('.dice-roll');
			if (btns && roll) roll.after(btns);
		}
		const falante = controlaFalante(message);
		const nomeFalante = message.speaker?.alias ?? 'quem rolou';
		for (const btn of html.querySelectorAll('[data-op-roll]')) {
			// Já rolado a partir deste cartão: mostra o resultado no lugar do botão.
			const tituloBtn = decodeURIComponent(btn.dataset.opTitle ?? '');
			const noCartao = resultados(message).danos?.[chaveFlag(tituloBtn)];
			if (noCartao) {
				const cura = noCartao.tipo === 'cura';
				const caixa = document.createElement('div');
				caixa.className = 'op-dano-feito';
				caixa.innerHTML = `<div class="op-card__test is-done"><span>${cura ? 'Cura' : 'Dano'} <strong>${noCartao.total}</strong>${htmlDados(noCartao.dados)}</span><span>${esc(noCartao.formula ?? '')}</span></div>`;
				caixa.append(barraAplicar(noCartao.total, noCartao, message));
				btn.replaceWith(caixa);
				continue;
			}
			const feito = mensagemDe(message, 'danoDe', m => m.getFlag(SYSTEM_ID, 'dano')?.titulo === tituloBtn);
			if (feito?.rolls?.length) {
				const cura = btn.dataset.opType === 'cura';
				btn.outerHTML = `<div class="op-card__test is-done"><span>${cura ? 'Cura' : 'Dano'} <strong>${feito.rolls[0].total}</strong></span><span>aplique na rolagem abaixo</span></div>`;
				continue;
			}
			travar(btn, falante, `Só ${nomeFalante} (ou o mestre) rola isto.`);
			btn.addEventListener('click', async (ev) => {
				ev.preventDefault();
				if (!controlaFalante(message)) return;
				const formula = decodeURIComponent(btn.dataset.opRoll);
				const titulo = decodeURIComponent(btn.dataset.opTitle ?? '');
				const tipo = btn.dataset.opType || '';
				// Sem alvos no cartão: os que quem rola marcou agora.
				const alvos = btn.dataset.opAlvos ? btn.dataset.opAlvos.split(',') : alvosAtuais().map(a => a.uuid);
				btn.disabled = true;
				const roll = await new Roll(formula).evaluate();
				const dano = { titulo, tipo, alvos, total: roll.total, formula: roll.formula, dados: dadosDe(roll) };
				await mostrarDados(roll);
				const fimDaAcao = async () => { const { resolverPendente } = await import('../automation/dado-uso.mjs'); await resolverPendente(message); };
				if (await gravarNoCartao(message, `danos.${chaveFlag(titulo)}`, dano, roll)) return fimDaAcao();
				await roll.toMessage({
					speaker: message.speaker,
					flavor: `<span class="op-flavor">${esc(titulo)}</span>`,
					flags: { [SYSTEM_ID]: { danoDe: message.id, dano: { tipo, alvos, titulo } } }
				});
				await fimDaAcao();
			});
		}
		for (const btn of html.querySelectorAll('[data-op-resist]')) {
			const res = resultados(message).resist?.[chaveFlag(btn.dataset.opResist)];
			if (res) {
				btn.outerHTML = `<span class="op-target__state ${res.ok ? 'is-hit' : 'is-miss'}" title="${esc(res.nome)} ${res.total} contra DT ${res.dt}">${esc(res.nome)} ${res.total} · ${res.ok ? 'passou' : 'falhou'}</span>`;
				continue;
			}
			const alvo = atorDoAlvo(btn.dataset.opResist);
			travar(btn, !alvo || alvo.isOwner, `Só quem controla ${nomeDoAlvo(btn.dataset.opResist) ?? 'o alvo'} (ou o mestre) resiste.`);
			btn.addEventListener('click', async (ev) => {
				ev.preventDefault();
				const ator = atorDoAlvo(btn.dataset.opResist);
				if (!ator) return ui.notifications.warn('O alvo não está mais na cena.');
				if (!ator.isOwner) return ui.notifications.warn(`Só quem controla ${ator.name} (ou o mestre) resiste.`);
				const t = ator.dadosTeste(btn.dataset.pericia);
				if (!t) return ator.rolarPericia(btn.dataset.pericia, { dt: Number(btn.dataset.dt), event: { shiftKey: true } });
				btn.disabled = true;
				const dt = Number(btn.dataset.dt);
				const roll = await new Roll(formulaTeste(t.dados, t.bonus), ator.getRollData()).evaluate();
				const res = { uuid: btn.dataset.opResist, nome: t.nome, total: roll.total, dt, ok: roll.total >= dt, dados: dadosDe(roll) };
				await mostrarDados(roll);
				if (await gravarNoCartao(message, `resist.${chaveFlag(btn.dataset.opResist)}`, res, roll)) return;
				await ator.rolarPericia(btn.dataset.pericia, { dt, event: { shiftKey: true } });
			});
		}
		// Mensagens de dano ganham os botões de aplicar.
		const dano = message.getFlag(SYSTEM_ID, 'dano');
		if (dano && message.rolls?.length && !html.querySelector('.op-apply')) {
			const total = message.rolls[0].total;
			const cura = dano.tipo === 'cura';
			const nomes = (dano.alvos ?? []).map(u => nomeDoAlvo(u)).filter(Boolean);
			const em = nomes.length === 1 ? ` em ${esc(nomes[0])}` : nomes.length ? ` em ${nomes.length} alvos` : '';
			const dica = nomes.length > 1 ? ` title="${esc(nomes.join(', '))}"` : '';
			const bar = document.createElement('div');
			bar.className = 'op-apply';
			bar.innerHTML = cura
				? `<button type="button" data-mult="-1"${dica}><i class="fa-solid fa-heart-pulse"></i> Curar ${total}${em}</button>`
				: `<button type="button" data-mult="1"${dica}><i class="fa-solid fa-burst"></i> Aplicar ${total}${em}</button>
				   <button type="button" data-mult="0.5">½</button><button type="button" data-mult="2">×2</button>`;
			const atores = (dano.alvos ?? []).map(u => atorDoAlvo(u)).filter(Boolean);
			const podeAplicar = !atores.length || atores.every(a => a.isOwner) || podePedirAoMestre(message);
			for (const b of bar.querySelectorAll('button')) {
				travar(b, podeAplicar, MOTIVO_TRAVA);
				b.addEventListener('click', () => aplicarNosSelecionados(total, Number(b.dataset.mult), cura ? null : dano.tipo, dano.alvos, null, { origem: message, chave: null }));
			}
			html.querySelector('.message-content')?.append(bar);
		}
	});
}

/** Botões Aplicar / ½ / ×2 (ou Curar) para um total de dano, dentro do cartão. */
function barraAplicar(total, dano, card = null) {
	const cura = dano.tipo === 'cura';
	const nomes = (dano.alvos ?? []).map(u => nomeDoAlvo(u)).filter(Boolean);
	const em = nomes.length === 1 ? ` em ${esc(nomes[0])}` : nomes.length ? ` em ${nomes.length} alvos` : '';
	const dica = nomes.length > 1 ? ` title="${esc(nomes.join(', '))}"` : '';
	const bar = document.createElement('div');
	bar.className = 'op-apply';
	bar.innerHTML = cura
		? `<button type="button" data-mult="-1"${dica}><i class="fa-solid fa-heart-pulse"></i> Curar ${total}${em}</button>`
		: `<button type="button" data-mult="1"${dica}><i class="fa-solid fa-burst"></i> Aplicar ${total}${em}</button>
		   <button type="button" data-mult="0.5">½</button><button type="button" data-mult="2">×2</button>`;
	const atores = (dano.alvos ?? []).map(u => atorDoAlvo(u)).filter(Boolean);
	const podeAplicar = !atores.length || atores.every(a => a.isOwner) || podePedirAoMestre(card);
	for (const b of bar.querySelectorAll('button')) {
		travar(b, podeAplicar, MOTIVO_TRAVA);
		b.addEventListener('click', () => aplicarNosSelecionados(total, Number(b.dataset.mult), cura ? null : dano.tipo, dano.alvos, card, { origem: card, chave: chaveFlag(dano.titulo) }));
	}
	// Ritual com resistência que mexe no dano: diz o que o Aplicar vai fazer com cada alvo.
	const efeito = cura ? '' : card?.getFlag(SYSTEM_ID, 'ritual')?.resistencia;
	if (efeito && (dano.alvos ?? []).length) {
		const res = (dano.alvos ?? []).map(u => resultados(card).resist?.[chaveFlag(u)]);
		const passaram = res.filter(r => r?.ok).length;
		const faltam = res.filter(r => !r).length;
		const partes = [];
		if (passaram && multiplicadorDaResistencia(efeito, { ok: true }) !== 1) partes.push(`${passaram} ${passaram === 1 ? 'passou' : 'passaram'}: ${multiplicadorDaResistencia(efeito, { ok: true }) ? Math.floor(total / 2) : 'sem dano'}`);
		if (faltam) partes.push(`${faltam} sem resistência rolada ${faltam === 1 ? 'sofre' : 'sofrem'} o dano inteiro`);
		if (partes.length) {
			const nota = document.createElement('p');
			nota.className = 'op-apply__nota';
			nota.textContent = `Aplicar: ${partes.join('; ')}. ½ e ×2 valem para todos.`;
			bar.append(nota);
		}
	}
	const feitos = card ? jaAplicados(card, chaveFlag(dano.titulo)).map(u => nomeDoAlvo(u)).filter(Boolean) : [];
	if (feitos.length) {
		const nota = document.createElement('p');
		nota.className = 'op-apply__nota';
		nota.textContent = `Já aplicado em: ${feitos.join(', ')}.`;
		bar.append(nota);
	}
	return bar;
}

const MOTIVO_TRAVA = 'Só quem rolou (com o mestre conectado), o mestre ou quem controla o alvo aplica.';

/** Quem rolou o dano pode pedir ao mestre conectado que aplique nos alvos do cartão. */
function podePedirAoMestre(message) {
	return !!message && controlaFalante(message) && !!game.users.activeGM;
}

/** Aplica dano ou cura num personagem que este usuário controla. */
async function aplicarEm(a, uuid, total, mult, tipo, card) {
	if (mult < 0) return a.curar(Math.abs(total));
	// Ritual com resistência: no botão Aplicar, quem passou sofre metade ou nada. ½ e ×2 são do mestre e não olham o teste.
	if (mult === 1 && uuid && card) {
		const m = multiplicadorDaResistencia(card.getFlag(SYSTEM_ID, 'ritual')?.resistencia, resultados(card).resist?.[chaveFlag(uuid)]);
		if (m !== 1) ui.notifications.info(`${a.name} passou na resistência: ${m ? 'metade do dano' : 'sem dano'}.`);
		mult = m;
		if (!mult) return 0;
	}
	const rd = uuid && card ? rdBloqueio(card, uuid) : 0;
	const valor = Math.max(Math.floor(total * mult) - rd, 0);
	if (rd) ui.notifications.info(`${a.name} bloqueou: RD ${rd} contra este ataque.`);
	return a.aplicarDano(valor, tipo, { semSom: !!card });
}

/** O dano de um cartão, como o mestre o lê: do resultado gravado (chave) ou da rolagem da mensagem. */
function danoDoCartao(message, chave) {
	if (chave) return resultados(message).danos?.[chave] ?? null;
	const d = message.getFlag(SYSTEM_ID, 'dano');
	return d && message.rolls?.length ? { ...d, total: message.rolls[0].total } : null;
}

/** Alvos em que o dano deste cartão já foi aplicado (chave do dano; "rolagem" para a mensagem de rolagem solta). */
const CHAVE_SOLTA = 'rolagem';
function jaAplicados(message, chave) {
	const feitos = resultados(message).aplicado?.[chave || CHAVE_SOLTA] ?? {};
	return Object.values(feitos).filter(Boolean);
}
/** Marca no cartão que o dano foi aplicado no alvo, para um segundo clique de jogador não repetir. */
async function marcarAplicado(message, chave, uuid) {
	if (!message || !uuid || !message.canUserModify(game.user, 'update')) return;
	await message.update({ [`flags.${SYSTEM_ID}.resultados.aplicado.${chave || CHAVE_SOLTA}.${chaveFlag(uuid)}`]: uuid });
}

/** No computador do mestre: confere o pedido contra o cartão e aplica. O total vem do cartão, não do pedido. */
async function atenderPedidoDeDano(msg) {
	const message = game.messages.get(msg.id);
	const user = game.users.get(msg.de);
	if (!message || !user) return;
	const dano = danoDoCartao(message, msg.chave);
	const falante = ChatMessage.getSpeakerActor(message.speaker);
	const conf = conferirPedidoDeDano(msg, {
		existe: !!dano, cura: dano?.tipo === 'cura', alvos: dano?.alvos ?? [], aplicados: jaAplicados(message, msg.chave),
		controlaFalante: falante ? falante.testUserPermission(user, 'OWNER') : message.author?.id === user.id
	});
	if (!conf.ok) return console.warn(`${SYSTEM_ID} | pedido de dano de ${user.name} recusado: ${conf.motivo}`);
	const cura = dano.tipo === 'cura';
	for (const uuid of conf.alvos) {
		const a = atorDoAlvo(uuid);
		if (!a) continue;
		// Marca antes de aplicar: um pedido repetido que chegue no meio não passa.
		await marcarAplicado(message, msg.chave, uuid);
		await aplicarEm(a, uuid, dano.total, Number(msg.mult), cura ? null : dano.tipo, msg.chave ? message : null);
	}
}

/** Aplica nos alvos do cartão; sem alvos, nos tokens selecionados; sem nada, no próprio personagem. */
async function aplicarNosSelecionados(total, mult, tipo, alvos = [], card = null, { origem = null, chave = null } = {}) {
	// [ator, uuid do alvo no cartão]; o uuid serve para achar o Bloqueio escolhido contra este ataque.
	const doCartao = (alvos ?? []).map(u => [atorDoAlvo(u), u]).filter(([a]) => a);
	const tokens = canvas?.tokens?.controlled ?? [];
	const actors = doCartao.length ? doCartao
		: tokens.length ? tokens.map(t => [t.actor, null]).filter(([a]) => a)
			: (game.user.character ? [[game.user.character, null]] : []);
	if (!actors.length) return ui.notifications.warn('Marque um alvo (tecla T) ou selecione um token para aplicar.');
	// Alvos do cartão que este usuário não controla vão como pedido ao mestre conectado.
	const pedir = [];
	for (const [a, uuid] of actors) {
		if (a.isOwner) { await aplicarEm(a, uuid, total, mult, tipo, card); if (uuid) await marcarAplicado(origem, chave, uuid); continue; }
		// Pedido ao mestre vale uma vez por alvo; para repetir de propósito, o mestre aplica.
		if (uuid && origem && jaAplicados(origem, chave).includes(uuid)) { ui.notifications.warn(`Já aplicado em ${a.name}. Para repetir, peça ao mestre.`); continue; }
		if (uuid && podePedirAoMestre(origem)) pedir.push([a, uuid]);
		else ui.notifications.warn(uuid ? `Só o mestre aplica em ${a.name}, e ele precisa estar conectado.` : `Só o mestre aplica em ${a.name}. Marque o alvo (tecla T) antes de rolar o dano para o pedido ir ao mestre.`);
	}
	if (!pedir.length) return;
	game.socket.emit(CANAL, { acao: 'aplicarDano', id: origem.id, chave, mult, alvos: pedir.map(([, u]) => u), de: game.user.id });
	ui.notifications.info(`${mult < 0 ? 'Cura enviada' : 'Dano enviado'} ao mestre: ${pedir.map(([a]) => a.name).join(', ')}.`);
}
