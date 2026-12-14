/**
 * Conjuração de rituais (Livro de Regras pp. 120–121).
 * Forma (normal/discente/verdadeira) → custo; desconta PE ou PD. O Custo do Paranormal (Ocultismo DT 20 + custo;
 * falha: perde SAN = custo; falha por 5+: −1 SAN permanente) é um botão no cartão. Medo: sem teste, perde SAN e SAN permanente.
 * O cartão segue a ordem da mesa: custo do conjurador → resistência dos alvos → dano/efeito.
 * Ritual com área: antes de pagar, quem conjura posiciona a área no mapa e os tokens dentro viram os alvos (fx/area.mjs).
 * O mestre pode conjurar em segredo: o cartão vai só para ele, e o efeito visual segue o cartão.
 */
import { SYSTEM_ID, ELEMENTOS, EXECUCAO, ALCANCE, DURACAO, EFEITO_RESISTENCIA } from '../config.mjs';
import { botaoDano, botaoCura, controlaFalante, formulaTeste } from '../dice/testes.mjs';
import { mostrarDados, gravarNoCartao, resultados, chaveFlag } from '../dice/no-cartao.mjs';
import { alvosAtuais, alvoDoToken, htmlAlvos, atorDoAlvo, nomeDoAlvo } from './alvos.mjs';
import { areaDoRitual, escolherArea, alvosNaArea } from '../fx/area.mjs';
import { persisteRitual, interpretarArea, ritualDeZona, efeitoDaNevoa, custoNaNevoa, maximizarFormula } from '../fx/rituais-fx.mjs';
import { repetirEfeito } from '../fx/efeitos.mjs';
import { aplicarRitualAtivo, encerrarRitual, encerrarTodos, nevoasSobre } from './ritual-ativo.mjs';
import { modsCondicoes, CONDICOES, CONDICAO } from './condicoes.mjs';
import { gastarAcao } from './acoes.mjs';
import { bloqueios } from '../rules/limites.mjs';
import { worldRules } from '../rules/table-rules.mjs';
import { avisoDaResistencia, idsDeCondicao, alvosDaCondicao } from '../rules/resistencia.mjs';

const CANAL = `system.${SYSTEM_ID}`;

const esc = (t) => foundry.utils.escapeHTML(String(t ?? ''));
const PERM_MEDO = { normal: 1, discente: 2, verdadeiro: 3 };
const COR_MIRA = { sangue: 0xd0312d, morte: 0x8a8590, conhecimento: 0xe0b23a, energia: 0x9b5cff, medo: 0xf2f2f2 };

/** Token de quem conjura na cena aberta: o selecionado, ou o primeiro dele. */
const tokenDe = (actor) => canvas?.ready ? (canvas.tokens.controlled.find(t => t.actor === actor) ?? actor.getActiveTokens()[0] ?? null) : null;

/**
 * Alvos da conjuração. Ritual com área lida: mira no mapa e pega quem está dentro.
 * Ritual de zona (área sem resistência, dano nem cura) não tem alvos: a área é o efeito.
 * Os demais (ou sem token no mapa) usam os alvos marcados com T.
 * @returns {Promise<{alvos: object[], area: object|null}|null>} null se a pessoa cancelou a mira
 */
async function mirar(actor, item, formaRitual) {
	const s = item.system;
	const forma = areaDoRitual(item);
	const origem = tokenDe(actor);
	const zona = ritualDeZona({ area: s.area, resistencia: s.resistencia?.texto, dano: formaRitual?.dano?.formula, cura: s.cura });
	if (forma && !origem) ui.notifications.warn(`Coloque o token de ${actor.name} no mapa para posicionar a área de ${item.name}. Desta vez valem os alvos marcados com T.`);
	if (!forma || !origem) return { alvos: alvosAtuais(), area: null };
	const centrada = item.system.alcance.chave === 'pessoal';
	const area = await escolherArea(origem, forma, { cor: COR_MIRA[item.system.elemento], centrada, marcarAlvos: !zona });
	if (!area) return null;
	if (zona) return { alvos: [], area };
	// Emanação em volta de quem conjura não o atinge; área lançada num ponto pega todos que estiverem dentro.
	return { alvos: alvosNaArea(area, origem, { incluirOrigem: !centrada }).map(alvoDoToken), area };
}

export function formasDoRitual(item) {
	const s = item.system;
	const base = s.custoBase;
	const formas = [{ id: 'normal', nome: 'Normal', custo: base, texto: s.descricao, dano: s.dano, req: '' }];
	for (const [id, nome] of [['discente', 'Discente'], ['verdadeiro', 'Verdadeiro']]) {
		const f = s[id];
		if (!f) continue;
		const req = [f.circuloMin ? `requer ${f.circuloMin}º círculo` : '', f.afinidade ? 'requer afinidade' : ''].filter(Boolean).join(' e ');
		formas.push({ id, nome, custo: base + (f.custoExtra || 0), texto: f.texto, dano: f.dano ?? s.dano, req, circuloMin: f.circuloMin ?? null, afinidade: !!f.afinidade });
	}
	return formas;
}

/** @param {object} [o] o.event: Shift+clique conjura a forma Normal sem abrir a janela de formas (se ela estiver liberada). */
export async function conjurarRitual(actor, item, { event } = {}) {
	const s = item.system;
	const a = actor.system;
	// Limite de ações: confere antes de abrir o diálogo; a ação só é gasta ao conjurar.
	const execucao = s.execucao || 'padrao';
	if (!(await gastarAcao(actor, execucao, { item, apenasConferir: true }))) return null;
	// Ameaças conjuram sem PE e sem Custo do Paranormal (não têm esses recursos).
	const npc = actor.type !== 'agente';
	const pool = a.semSanidade ? 'pd' : 'pe';
	const POOL = pool.toUpperCase();
	const atual = npc ? Infinity : actor.recursoDisponivel(pool);
	const limite = npc ? 0 : a.limiteRitual ?? a.limitePE ?? 0;
	// Bloqueia para o jogador; o mestre vê o motivo e pode conjurar mesmo assim.
	const bloquear = !npc && worldRules().automacao?.bloquearLimites !== false;
	const mestre = game.user.isGM;
	const medo = s.elemento === 'medo';
	const formas = formasDoRitual(item);
	const alquebrado = modsCondicoes(actor).custoExtra;
	for (const f of formas) f.custo += alquebrado;
	// Cinerária: quem conjura dentro da névoa tem DT +5; discente desconta 2 PE (mínimo 1); verdadeiro maximiza o dano.
	const nevoa = efeitoDaNevoa(nevoasSobre(tokenDe(actor)));
	if (!npc) for (const f of formas) f.custo = custoNaNevoa(f.custo, nevoa.desconto);

	const opcoes = formas.map((f, i) => {
		const motivos = npc ? [] : bloqueios({ custo: f.custo, circuloMin: f.circuloMin, afinidade: f.afinidade, elemento: s.elemento }, { limite, circuloMax: a.circuloMax, afinidade: a.afinidade });
		const semRecurso = f.custo > atual;
		f.motivos = motivos;
		const falta = semRecurso || (bloquear && !mestre && motivos.length > 0);
		f.falta = falta;
		const notas = [...motivos, motivos.length && bloquear && mestre ? 'o mestre pode ignorar' : '', semRecurso ? `você tem ${atual} ${POOL}` : ''].filter(Boolean).join(' · ');
		return `<label class="op-cast__opt ${falta ? 'is-blocked' : ''} ${motivos.length ? 'is-warn' : ''}">
			<input type="radio" name="forma" value="${f.id}" ${i === 0 && !falta ? 'checked' : ''} ${falta ? 'disabled' : ''}>
			<span class="op-cast__name">${f.nome}</span><span class="op-cast__cost">${npc ? '' : `${f.custo} ${POOL}`}</span>
			${notas ? `<span class="op-cast__note">${notas}</span>` : ''}</label>`;
	}).join('');

	// Atalho: Shift+clique vai direto na forma Normal. Forma bloqueada ou com aviso ainda passa pela janela.
	const atalho = event?.shiftKey && !formas[0].falta && !formas[0].motivos.length;
	const escolha = atalho ? { forma: 'normal', segredo: false } : await foundry.applications.api.DialogV2.wait({
		window: { title: `Conjurar ${item.name}`, icon: 'fa-solid fa-hand-sparkles' },
		classes: ['op-dossie', 'op-cast-dialog'],
		content: `<div class="op-cast">
			<p class="op-cast__meta"><span class="op-cast__el op-el--${s.elemento}">${ELEMENTOS[s.elemento]?.nome ?? ''}</span>
			${s.circulo}º círculo · ${EXECUCAO[s.execucao] ?? ''} · ${esc(s.alcance.texto || ALCANCE[s.alcance.chave] || '')}</p>
			<fieldset class="op-cast__forms"><legend>Forma</legend>${opcoes}</fieldset>
			${alquebrado ? '<p class="op-cond-note">Alquebrado: +1 de custo em cada forma.</p>' : ''}
			${nevoa.dt ? `<p class="op-cond-note">Dentro da Cinerária: DT +5${nevoa.desconto && !npc ? ', −2 PE em cada forma (mínimo 1)' : ''}${nevoa.maximizado ? ', dano maximizado' : ''}.</p>` : ''}
			${s.area && !interpretarArea(s.area) ? `<p class="op-note op-note--warn">Área não automática (${esc(s.area)}): marque os alvos com T antes de conjurar.</p>` : ''}
			${npc ? '<p class="op-cast__hint">Ameaças conjuram sem gastar PE e sem Custo do Paranormal.</p>' : medo
				? (a.semSanidade
					? '<p class="op-note op-note--warn">Ritual de Medo: sem teste, mas você perde PD igual ao custo (além do custo do ritual).</p>'
					: '<p class="op-note op-note--warn">Ritual de Medo: sem teste, mas você perde Sanidade igual ao custo e Sanidade permanente.</p>')
				: '<p class="op-cast__hint">Depois de conjurar, role o Custo do Paranormal no cartão (Ocultismo, DT 20 + custo).</p>'}
			${npc ? '' : `<p class="op-cast__pool">${POOL} atual: <strong>${atual}</strong></p>`}
			${mestre ? '<label class="op-cast__segredo"><input type="checkbox" name="segredo"> Conjurar em segredo <small>só o mestre vê o cartão e o efeito</small></label>' : ''}</div>`,
		buttons: [
			{ action: 'cast', label: 'Conjurar', icon: 'fa-solid fa-hand-sparkles', default: true,
				callback: (ev, btn) => { const fd = new FormData(btn.form); return { forma: fd.get('forma'), segredo: fd.has('segredo') }; } },
			{ action: 'cancel', label: 'Cancelar' }
		],
		rejectClose: false
	});
	if (!escolha || escolha === 'cancel' || !escolha.forma) return null;

	const forma = formas.find(f => f.id === escolha.forma);
	const segredo = mestre && !!escolha.segredo;
	if (npc) {
		const mira = await mirar(actor, item, forma);
		if (!mira) return null;
		if (!(await gastarAcao(actor, execucao, { item }))) return null;
		await cartao({ actor, item, forma, POOL, medoRes: null, npc: true, segredo, nevoa, ...mira });
		return { forma, medoRes: null };
	}
	// O diálogo já desliga as formas bloqueadas; aqui é a conferência final (e o registro de quando o mestre ignora).
	if (forma.motivos?.length && bloquear) {
		if (!mestre) { ui.notifications.warn(`${actor.name} não pode conjurar ${item.name} (${forma.nome}): ${forma.motivos.join('; ')}.`); return null; }
		ui.notifications.info(`${item.name} (${forma.nome}) conjurado por decisão do mestre: ${forma.motivos.join('; ')}.`);
	}
	const agora = actor.recursoDisponivel(pool);
	if (forma.custo > agora) {
		ui.notifications.warn(`${actor.name} não tem ${POOL} suficiente (${agora}/${forma.custo}).`);
		return null;
	}

	// A mira vem antes de pagar: cancelar a área cancela a conjuração sem gastar nada.
	const mira = await mirar(actor, item, forma);
	if (!mira) return null;

	// Paga o custo. Medo cobra a perda na hora (não há teste); os demais rolam no cartão.
	const updates = actor.gastoDe(pool, forma.custo);
	let medoRes = null;
	if (medo) {
		const perda = forma.custo;
		const permanente = a.semSanidade ? 0 : (PERM_MEDO[forma.id] ?? 1);
		if (pool === 'pd') updates['system.recursos.pd.valor'] = Math.max(updates['system.recursos.pd.valor'] - perda, 0);
		else updates['system.recursos.san.valor'] = Math.max(a.recursos.san.valor - perda, 0);
		if (permanente) updates['system.sanPermanente'] = a.sanPermanente + permanente;
		medoRes = { medo: true, perda, permanente, pool: sanNome(actor) };
	}
	if (!(await gastarAcao(actor, execucao, { item }))) return null;
	await actor.update(updates, { opSegredo: segredo });
	await cartao({ actor, item, forma, POOL, medoRes, segredo, nevoa, ...mira });
	return { forma, medoRes };
}

const sanNome = (actor) => actor.system.semSanidade ? 'PD' : 'SAN';

/** Linha de resultado do Custo do Paranormal. */
function htmlResultadoCusto(r) {
	const perm = r.permanente ? ` e −${r.permanente} SAN permanente` : '';
	if (r.medo) return `<div class="op-card__test is-fail"><span>Ritual de Medo, sem teste</span><span>−${r.perda} ${r.pool}${perm}</span></div>`;
	return `<div class="op-card__test ${r.ok ? 'is-ok' : 'is-fail'}"><span>Ocultismo <strong>${r.total}</strong> vs DT ${r.dt}</span>
		<span>${r.ok ? 'Sem custo extra' : `Falhou: −${r.perda} ${r.pool}${perm}`}</span></div>`;
}

async function cartao({ actor, item, forma, POOL, medoRes, npc = false, segredo = false, alvos = alvosAtuais(), area = null, nevoa = efeitoDaNevoa() }) {
	const s = item.system;
	const TE = foundry.applications.ux.TextEditor.implementation;
	const texto = await TE.enrichHTML(forma.texto ?? '', { relativeTo: item });
	const dt = actor.system.dtRitual + nevoa.dt;
	const dtNevoa = nevoa.dt ? ' <small>Cinerária +5</small>' : '';
	const dtCusto = 20 + forma.custo;
	// Ritual criado na mesa pode ter só a perícia e o efeito, sem o texto do livro.
	const resTexto = s.resistencia.texto || [s.resistencia.pericia, EFEITO_RESISTENCIA[s.resistencia.efeito]].filter(Boolean).join(' ');
	const conds = idsDeCondicao(s.condicoes, CONDICOES.map(c => c.id));
	const stats = [
		['Execução', EXECUCAO[s.execucao]], ['Alcance', s.alcance.texto || ALCANCE[s.alcance.chave]], ['Alvo', s.alvo], ['Área', s.area],
		['Duração', s.duracao.texto || DURACAO[s.duracao.chave]]
	].filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');

	const etapas = [];
	if (!npc) etapas.push(`<li class="op-step" data-op-step="custo">
		<p class="op-step__label">Custo do Paranormal${medoRes ? '' : ` <small>Ocultismo · DT ${dtCusto} (20 + ${forma.custo})</small>`}</p>
		<div class="op-step__body">${medoRes ? htmlResultadoCusto(medoRes)
			: '<button type="button" class="op-step__btn" data-op-custo><i class="fa-solid fa-dice-d20"></i> Rolar Ocultismo</button>'}</div></li>`);
	if (resTexto) {
		etapas.push(`<li class="op-step">
			<p class="op-step__label">Resistência dos alvos <small>${esc(resTexto)} · DT ${dt}</small>${dtNevoa}</p>
			<div class="op-step__body">${alvos.length ? htmlAlvos(alvos, { pericia: s.resistencia.pericia, dt })
				: `<p class="op-step__hint">${area ? 'Ninguém dentro da área.' : 'Nenhum alvo marcado. Marque com T antes de conjurar para rolar daqui.'}</p>`}</div></li>`);
	} else if (alvos.length) {
		etapas.push(`<li class="op-step"><p class="op-step__label">Alvos</p><div class="op-step__body">${htmlAlvos(alvos)}</div></li>`);
	}
	const botoes = [];
	if (forma.dano?.formula) {
		botoes.push(nevoa.maximizado
			? botaoDano(maximizarFormula(forma.dano.formula), `${item.name}: dano maximizado (Cinerária)`, forma.dano.tipo, 'Dano maximizado', alvos)
			: botaoDano(forma.dano.formula, `${item.name}: dano`, forma.dano.tipo, 'Dano', alvos));
	}
	const curaF = String(s.cura ?? '').match(/\d+d\d+(?:\s*[+-]\s*\d+)?/)?.[0];
	if (curaF) botoes.push(botaoCura(curaF, `${item.name}: cura`, alvos));
	if (botoes.length) {
		// O botão Aplicar já desconta de quem passou (dice/testes.mjs); ½ e ×2 valem para todos, sem olhar a resistência.
		const aviso = forma.dano?.formula && resTexto ? avisoDaResistencia(s.resistencia.efeito) : '';
		const meia = aviso ? ` <small>${aviso}</small>` : '';
		etapas.push(`<li class="op-step"><p class="op-step__label">${forma.dano?.formula ? 'Dano' : 'Efeito'}${meia}</p>
			<div class="op-step__body op-chatcard__btns">${botoes.join('')}</div></li>`);
	}
	// Condições do ritual: um botão por condição. Nada entra sozinho, porque o texto de cada ritual decide quando vale.
	if (conds.length && alvos.length) {
		etapas.push(`<li class="op-step"><p class="op-step__label">Condições <small>${resTexto ? 'em quem falhou na resistência' : 'em todos os alvos'}</small></p>
			<div class="op-step__body op-chatcard__btns">${conds.map(id => `<button type="button" data-op-cond="${id}" data-tooltip="${esc(CONDICAO[id].nome)}: confira no texto do ritual quando ela vale"><img src="${esc(CONDICAO[id].img)}" alt=""> ${esc(CONDICAO[id].nome)}</button>`).join('')}</div></li>`);
	}

	const msg = await ChatMessage.create({
		speaker: ChatMessage.getSpeaker({ actor }),
		whisper: segredo ? ChatMessage.getWhisperRecipients('GM').map(u => u.id) : [],
		content: `<div class="op-dossie op-chatcard op-el--${s.elemento}">
			<header class="op-chatcard__head"><img src="${esc(item.img)}" alt="">
				<div><p class="op-chatcard__eyebrow">${ELEMENTOS[s.elemento]?.nome ?? ''} · ${s.circulo}º círculo${forma.id !== 'normal' ? ` · ${forma.nome}` : ''}</p><h3>${esc(item.name)}</h3></div>
				${npc ? '' : `<span class="op-chatcard__cost">−${forma.custo} ${POOL}</span>`}</header>
			<dl class="op-chatcard__stats">${stats}</dl>
			<div class="op-chatcard__text">${texto}</div>
			<ol class="op-steps">${etapas.join('')}</ol>
			${persisteRitual(s.duracao.chave) ? '<footer class="op-chatcard__ativo" data-op-ativo></footer>' : ''}</div>`,
		flags: { [SYSTEM_ID]: { ritual: { itemId: item.id, forma: forma.id, custo: forma.custo, dtCusto, alvos: alvos.map(a => a.uuid), area, elemento: s.elemento, resistencia: resTexto ? s.resistencia.efeito : '', temResistencia: !!resTexto, condicoes: conds, persiste: persisteRitual(s.duracao.chave), custoResultado: medoRes, ...(nevoa.dt ? { nevoa } : {}) } } }
	});
	// Ritual com duração vira Active Effect nos alvos (ou em quem conjurou): é ele que mantém a marca no mapa.
	await aplicarRitualAtivo(msg).catch(err => console.error(`${SYSTEM_ID} | ritual ativo`, err));
	return msg;
}

/**
 * Resultado do Custo do Paranormal de um cartão. Fica na mensagem da rolagem (flag custoDe),
 * assim qualquer um que role grava o resultado, mesmo sem poder editar o cartão do mestre.
 */
function resultadoDoCusto(card) {
	const r = card.getFlag(SYSTEM_ID, 'ritual');
	if (r?.custoResultado) return r.custoResultado;
	if (resultados(card).custo) return resultados(card).custo;
	const m = game.messages.contents.findLast(x => x.getFlag(SYSTEM_ID, 'custoDe') === card.id);
	const info = m?.getFlag(SYSTEM_ID, 'custoInfo');
	if (!m?.rolls?.length || !info) return null;
	const total = m.rolls[0].total;
	const ok = total >= info.dt;
	return { total, dt: info.dt, ok, perda: ok ? 0 : info.custo, permanente: !ok && !info.semSan && info.dt - total >= 5 ? 1 : 0, pool: info.semSan ? 'PD' : 'SAN' };
}

/** Rola de novo o cartão quando a rolagem dele chega ou some (em todos os clientes). */
function atualizarCartao(m) {
	const card = game.messages.get(m.getFlag(SYSTEM_ID, 'custoDe'));
	if (card) ui.chat?.updateMessage?.(card);
}

/**
 * Rodapé do cartão. Ritual com duração: "Ritual ativo" e o botão de encerrar (quem conjurou ou o mestre),
 * que apaga os efeitos do ritual em todos os alvos (e com eles a marca no mapa). Para o mestre, em qualquer ritual: repetir o efeito visual para todos.
 */
function rodapeDoRitual(message, html, r) {
	const pe = html.querySelector('[data-op-ativo]');
	if (pe && r.persiste) {
		if (resultados(message).encerrado) pe.innerHTML = '<span class="op-ativo__fim">Ritual encerrado</span>';
		else {
			pe.innerHTML = '<span class="op-ativo__luz" aria-hidden="true"></span><span>Ritual ativo</span><button type="button" data-op-encerrar>Encerrar</button>';
			const btn = pe.querySelector('[data-op-encerrar]');
			if (!controlaFalante(message)) { btn.disabled = true; btn.title = 'Só quem conjurou (ou o mestre) encerra o ritual.'; }
			btn.addEventListener('click', async (ev) => { ev.preventDefault(); btn.disabled = true; await encerrarRitual(message); });
		}
	}
	const cab = html.querySelector('.op-chatcard__head');
	if (game.user.isGM && cab && !cab.querySelector('[data-op-repetir]')) {
		const rep = document.createElement('button');
		rep.type = 'button'; rep.className = 'op-chatcard__repetir'; rep.dataset.opRepetir = '';
		rep.title = 'Repetir o efeito visual para todos'; rep.setAttribute('aria-label', rep.title);
		rep.innerHTML = '<i class="fa-solid fa-rotate-right" aria-hidden="true"></i>';
		rep.addEventListener('click', (ev) => { ev.preventDefault(); repetirEfeito(message); });
		cab.append(rep);
	}
}

/** Encerra todos os rituais ativos (pedido do mestre): os efeitos e as marcas somem do mapa. */
export async function encerrarRituais() {
	return encerrarTodos();
}

/** Alvos do cartão em que a condição entra agora, e os que ainda não rolaram a resistência. */
function alvosDaCondicaoNoCartao(message, r) {
	return alvosDaCondicao({ alvos: r.alvos ?? [], temResistencia: !!r.temResistencia, resultado: (u) => resultados(message).resist?.[chaveFlag(u)] ?? null });
}

/** Botão de condição do cartão: aplica no que este usuário controla e pede o resto ao mestre conectado. */
async function aplicarCondicaoDoCartao(message, id) {
	const r = message.getFlag(SYSTEM_ID, 'ritual');
	if (!r?.condicoes?.includes(id) || !controlaFalante(message)) return;
	const { aplicar, esperar } = alvosDaCondicaoNoCartao(message, r);
	const nome = CONDICAO[id].nome;
	if (esperar.length) ui.notifications.warn(`${nome}: ${esperar.map(u => nomeDoAlvo(u) ?? 'alvo').join(', ')} ainda não rolou a resistência.`);
	if (!aplicar.length) { if (!esperar.length) ui.notifications.info(`${nome}: todos os alvos passaram na resistência.`); return; }
	const pedir = [];
	for (const u of aplicar) {
		const a = atorDoAlvo(u);
		if (!a) continue;
		if (a.isOwner) await a.toggleStatusEffect(id, { active: true });
		else pedir.push(u);
	}
	if (!pedir.length) return;
	if (!game.users.activeGM) return ui.notifications.warn(`${nome}: o mestre precisa estar conectado para aplicar em ${pedir.map(u => nomeDoAlvo(u) ?? 'alvo').join(', ')}.`);
	game.socket.emit(CANAL, { acao: 'aplicarCondicao', id: message.id, cond: id, alvos: pedir, de: game.user.id });
	ui.notifications.info(`${nome} enviada ao mestre: ${pedir.map(u => nomeDoAlvo(u) ?? 'alvo').join(', ')}.`);
}

/** No computador do mestre: só aplica condição que o ritual do cartão tem, em alvo do cartão que falhou, a pedido de quem conjurou. */
async function atenderPedidoDeCondicao(msg) {
	const message = game.messages.get(msg.id);
	const user = game.users.get(msg.de);
	const r = message?.getFlag(SYSTEM_ID, 'ritual');
	if (!r?.condicoes?.includes(msg.cond) || !user) return;
	const falante = ChatMessage.getSpeakerActor(message.speaker);
	if (!(falante ? falante.testUserPermission(user, 'OWNER') : message.author?.id === user.id)) return;
	const { aplicar } = alvosDaCondicaoNoCartao(message, r);
	for (const u of msg.alvos ?? []) {
		if (!aplicar.includes(u)) continue;
		await atorDoAlvo(u)?.toggleStatusEffect(msg.cond, { active: true });
	}
}

/** Botão "Rolar Ocultismo" do cartão: rola e cobra a perda de quem conjurou. */
export function registrarCustoParanormal() {
	Hooks.on('createChatMessage', atualizarCartao);
	Hooks.on('deleteChatMessage', atualizarCartao);
	Hooks.once('ready', () => game.socket.on(CANAL, (msg) => {
		if (msg?.acao === 'aplicarCondicao' && game.user.isActiveGM) atenderPedidoDeCondicao(msg).catch(err => console.error(`${SYSTEM_ID} | condição de ritual`, err));
	}));
	Hooks.on('renderChatMessageHTML', (message, html) => {
		const r = message.getFlag(SYSTEM_ID, 'ritual');
		if (r) rodapeDoRitual(message, html, r);
		for (const btn of html.querySelectorAll('[data-op-cond]')) {
			if (!controlaFalante(message)) {
				btn.disabled = true; btn.classList.add('is-locked');
				btn.title = `Só ${message.speaker?.alias ?? 'quem conjurou'} (ou o mestre) aplica as condições do ritual.`;
				continue;
			}
			btn.addEventListener('click', async () => {
				btn.disabled = true;
				try { await aplicarCondicaoDoCartao(message, btn.dataset.opCond); } finally { btn.disabled = false; }
			});
		}
		const passo = html.querySelector('[data-op-step="custo"] .op-step__body');
		if (!r || !passo) return;
		const feito = resultadoDoCusto(message);
		if (feito) { passo.innerHTML = htmlResultadoCusto(feito); return; }
		const btn = passo.querySelector('[data-op-custo]');
		if (!btn) return;
		if (!controlaFalante(message)) {
			btn.disabled = true; btn.classList.add('is-locked');
			btn.title = `Só ${message.speaker?.alias ?? 'quem conjurou'} (ou o mestre) rola o Custo do Paranormal.`;
		}
		btn.addEventListener('click', async (ev) => {
			ev.preventDefault();
			const actor = ChatMessage.getSpeakerActor(message.speaker);
			if (!actor?.isOwner) return ui.notifications.warn('Só quem conjurou (ou o mestre) rola o Custo do Paranormal.');
			if (resultadoDoCusto(message)) return;
			btn.disabled = true;
			// dadosTeste já desconta as condições (abalado, exausto…) do teste de Ocultismo.
			const oc = actor.dadosTeste('ocultismo') ?? { dados: 1, bonus: 0 };
			const dt = r.dtCusto ?? 20 + r.custo;
			const semSan = !!actor.system.semSanidade;
			// Rola, mostra os dados 3D e grava o resultado no próprio cartão.
			const roll = await new Roll(formulaTeste(oc.dados, oc.bonus), actor.getRollData()).evaluate();
			const ok = roll.total >= dt;
			const resultado = { total: roll.total, dt, ok, perda: ok ? 0 : r.custo, permanente: !ok && !semSan && dt - roll.total >= 5 ? 1 : 0, pool: semSan ? 'PD' : 'SAN' };
			await mostrarDados(roll);
			const gravou = await gravarNoCartao(message, 'custo', resultado, roll);
			if (!gravou) {
				// Sem mestre conectado: a mesma rolagem vai para o chat e o cartão lê o resultado dela.
				await roll.toMessage({
					speaker: message.speaker,
					flavor: `<span class="op-flavor">Custo do Paranormal (Ocultismo) · DT ${dt} · <strong class="${ok ? 'op-ok' : 'op-fail'}">${ok ? 'sucesso' : 'falha'}</strong></span>`,
					flags: { [SYSTEM_ID]: { custoDe: message.id, custoInfo: { dt, custo: r.custo, semSan } } }
				});
			}
			if (ok) return;
			const k = semSan ? 'pd' : 'san';
			const upd = { [`system.recursos.${k}.valor`]: Math.max(actor.system.recursos[k].valor - r.custo, 0) };
			if (!semSan && dt - roll.total >= 5) upd['system.sanPermanente'] = actor.system.sanPermanente + 1;
			await actor.update(upd, { opSegredo: message.whisper.length > 0 });
		});
	});
}
