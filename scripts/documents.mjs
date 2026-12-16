/**
 * Documentos do sistema: Actor, Item e Combatant.
 */
import { imagemAtual } from './compendium/icones.mjs';
import { SYSTEM_ID, ATRIBUTOS, PERICIAS, TIPOS_DANO } from './config.mjs';
import { rolarTeste, rolarAtaque, formulaTeste } from './dice/testes.mjs';
import { penalidadeDados, modsCondicoes } from './automation/condicoes.mjs';

const esc = (t) => foundry.utils.escapeHTML(String(t ?? ''));

export class OpActor extends Actor {
	/** Teste de atributo. */
	rolarAtributo(chave, { event } = {}) {
		const valor = this.system.atributos?.[chave]?.valor ?? 0;
		const pen = penalidadeDados(this, { atributo: chave });
		return rolarTeste({ actor: this, dados: valor - pen.n, bonus: 0, titulo: `Teste de ${ATRIBUTOS[chave]?.nome ?? chave}`, event, nota: pen.nota });
	}

	/** PE (ou PD) disponível, contando o temporário. */
	recursoDisponivel(pool) {
		const r = this.system.recursos?.[pool];
		return r ? r.valor + (r.temp ?? 0) : 0;
	}

	/** Atualização para gastar PE (ou PD): o temporário vai primeiro. */
	gastoDe(pool, custo) {
		const r = this.system.recursos[pool];
		const doTemp = Math.min(r.temp ?? 0, custo);
		return { [`system.recursos.${pool}.temp`]: (r.temp ?? 0) - doTemp, [`system.recursos.${pool}.valor`]: r.valor - (custo - doTemp) };
	}

	/** Dados, bônus e nome de um teste de perícia (agente) ou de teste listado (ameaça). */
	dadosTeste(chave) {
		if (this.type === 'ameaca') {
			const t = this.system[chave] ?? this.system.pericias?.find(p => p.nome === chave);
			const pen = penalidadeDados(this, { pericia: PERICIAS[chave] ? chave : null, atributo: PERICIAS[chave] ? null : 'nenhum' });
			return { dados: (t?.dados ?? 1) - pen.n, bonus: t?.bonus ?? 0, nome: PERICIAS[chave]?.nome ?? chave, nota: pen.nota };
		}
		const c = this.system.periciasCalc?.[chave];
		const def = PERICIAS[chave];
		if (!c || !def) return null;
		const pen = penalidadeDados(this, { pericia: chave });
		return { dados: c.dados - pen.n, bonus: c.total, nome: def.nome, nota: pen.nota };
	}

	/** Teste de perícia (agente) ou de teste listado (ameaça). */
	rolarPericia(chave, { event, dt } = {}) {
		if (this.type === 'ameaca') {
			const t = this.system[chave] ?? this.system.pericias?.find(p => p.nome === chave);
			const pen = penalidadeDados(this, { pericia: PERICIAS[chave] ? chave : null, atributo: PERICIAS[chave] ? null : 'nenhum' });
			return rolarTeste({ actor: this, dados: (t?.dados ?? 1) - pen.n, bonus: t?.bonus ?? 0, titulo: PERICIAS[chave]?.nome ?? chave, event, dt, nota: pen.nota });
		}
		const c = this.system.periciasCalc?.[chave];
		const def = PERICIAS[chave];
		if (!c || !def) return null;
		const p = this.system.pericias[chave];
		const nome = def.livre && p.nome ? `${def.nome} (${p.nome})` : def.nome;
		const pen = penalidadeDados(this, { pericia: chave });
		return rolarTeste({ actor: this, dados: c.dados - pen.n, bonus: c.total, titulo: nome, event, dt, nota: pen.nota });
	}

	/**
	 * Aplica dano considerando resistências. Dano mental vai para a Sanidade (ou PD sem Sanidade).
	 * @returns {Promise<number>} dano efetivo
	 */
	async aplicarDano(valor, tipo, { semSom = false } = {}) {
		// semSom: o dano veio de um cartão de ataque ou ritual, que já tocou o som do acerto.
		const op = semSom ? { opSemSom: true } : {};
		let dano = Math.max(Number(valor) || 0, 0);
		const s = this.system;
		if (this.type === 'ameaca') {
			if (s.imunidades?.includes(tipo)) dano = 0;
			else {
				if (s.vulnerabilidades?.includes(tipo)) dano *= 2;
				dano = Math.max(dano - (s.resistencias?.[tipo] ?? 0) - modsCondicoes(this).rd, 0);
			}
			await this.update({ 'system.pv.valor': Math.max(s.pv.valor - dano, 0) }, op);
			return this.#avisarDano(dano, tipo);
		}
		dano = Math.max(dano - (s.resistencias?.[tipo] ?? 0) - (tipo === 'mental' ? 0 : modsCondicoes(this).rd), 0);
		if (tipo === 'mental') {
			const k = s.semSanidade ? 'pd' : 'san';
			await this.update({ [`system.recursos.${k}.valor`]: Math.max(s.recursos[k].valor - dano, 0) }, op);
			return this.#avisarDano(dano, tipo, k === 'pd' ? 'PD' : 'SAN');
		}
		const temp = s.recursos.pv.temp;
		const doTemp = Math.min(temp, dano);
		// PV não fica negativo: em 0 o personagem está morrendo.
		const pvDepois = Math.max(s.recursos.pv.valor - (dano - doTemp), 0);
		await this.update({
			'system.recursos.pv.temp': temp - doTemp,
			'system.recursos.pv.valor': pvDepois
		}, op);
		// Dano massivo: metade ou mais dos PV de uma vez, sem zerar (OPRPG p. 88).
		const { verificarDanoMassivo } = await import('./automation/opcionais.mjs');
		await verificarDanoMassivo(this, dano, pvDepois);
		return this.#avisarDano(dano, tipo);
	}

	async curar(valor, recurso = 'pv') {
		const v = Math.max(Number(valor) || 0, 0);
		if (this.type === 'ameaca') {
			const pv = this.system.pv;
			await this.update({ 'system.pv.valor': Math.min(pv.valor + v, pv.max) });
		} else {
			const r = this.system.recursos[recurso];
			await this.update({ [`system.recursos.${recurso}.valor`]: Math.min(r.valor + v, r.max) });
		}
		ui.notifications.info(`${this.name} recupera ${v} ${recurso.toUpperCase()}.`);
		return v;
	}

	#avisarDano(dano, tipo, alvo = 'PV') {
		const nome = TIPOS_DANO[tipo] ? ` de ${TIPOS_DANO[tipo].toLowerCase()}` : '';
		ui.notifications.info(`${this.name} sofre ${dano} ${alvo}${nome}.`);
		return dano;
	}

	getRollData() {
		return this.system.getRollData?.() ?? super.getRollData();
	}

	/**
	 * Barras do token: os recursos do sistema guardam o valor atual em `valor` (o Foundry espera `value`).
	 * Editar a barra pelo HUD do token grava em `valor`, entre 0 e o máximo.
	 */
	async modifyTokenAttribute(attribute, value, isDelta = false, isBar = true) {
		const attr = foundry.utils.getProperty(this.system, attribute);
		if (!isBar || !attr || typeof attr !== 'object' || !('valor' in attr)) return super.modifyTokenAttribute(attribute, value, isDelta, isBar);
		const novo = Math.clamp(isDelta ? attr.valor + value : value, 0, attr.max ?? 0);
		if (novo === attr.valor) return this;
		const updates = { [`system.${attribute}.valor`]: novo };
		const allowed = Hooks.call('modifyTokenAttribute', { attribute, value, isDelta, isBar }, updates, this);
		return allowed !== false ? this.update(updates) : this;
	}
}

export class OpTokenDocument extends TokenDocument {
	/** Barra a partir de um recurso `{ valor, max }` do sistema. */
	getBarAttribute(barName, { alternative } = {}) {
		const padrao = super.getBarAttribute(barName, { alternative });
		if (padrao) return padrao;
		const attribute = alternative || this[barName]?.attribute;
		if (!attribute || !this.actor) return null;
		const data = foundry.utils.getProperty(this.actor.system, attribute);
		if (!data || typeof data !== 'object' || !('valor' in data) || !('max' in data)) return null;
		return { type: 'bar', attribute, value: Number(data.valor) || 0, max: Number(data.max) || 0, editable: true };
	}
}

export class OpItem extends Item {
	prepareBaseData() {
		super.prepareBaseData();
		this.img = imagemAtual(this);
	}

	/** Usar o item a partir da ficha: arma ataca, ritual conjura, o resto vai para o chat. */
	async usar({ event } = {}) {
		if (this.type === 'arma' && this.actor) {
			const { gastarAcao } = await import('./automation/acoes.mjs');
			if (!(await gastarAcao(this.actor, 'padrao', { item: this }))) return null;
			return rolarAtaque({ actor: this.actor, item: this, event });
		}
		if (this.type === 'poder' && this.actor) {
			const { usarPoder } = await import('./automation/poderes.mjs');
			return usarPoder(this.actor, this);
		}
		if (this.type === 'ritual' && this.actor) {
			const { conjurarRitual } = await import('./automation/conjurar.mjs');
			return conjurarRitual(this.actor, this, { event });
		}
		if (this.type === 'equipamento' && this.actor) {
			const { usaDadoUso, usarComDadoUso } = await import('./automation/dado-uso.mjs');
			if (usaDadoUso(this)) {
				// Usar um consumível (medicamento, componente…) é uma ação padrão.
				const { gastarAcao } = await import('./automation/acoes.mjs');
				if (!(await gastarAcao(this.actor, 'padrao', { item: this }))) return null;
				return usarComDadoUso(this);
			}
		}
		return this.mostrarNoChat();
	}

	async mostrarNoChat() {
		const TE = foundry.applications.ux.TextEditor.implementation;
		const texto = await TE.enrichHTML(this.system.descricao ?? '', { relativeTo: this });
		return ChatMessage.create({
			speaker: ChatMessage.getSpeaker({ actor: this.actor }),
			content: `<div class="op-dossie op-chatcard">
				<header class="op-chatcard__head"><img src="${esc(this.img)}" alt=""><div><h3>${esc(this.name)}</h3></div></header>
				<div class="op-chatcard__text">${texto}</div></div>`
		});
	}
}

export class OpCombatant extends Combatant {
	/** Iniciativa: teste de Iniciativa (Agilidade). */
	_getInitiativeFormula() {
		const a = this.actor;
		if (!a) return '1d20';
		const pen = penalidadeDados(a, { pericia: 'iniciativa' }).n;
		if (a.type === 'ameaca') return formulaTeste(a.system.iniciativa.dados - pen, a.system.iniciativa.bonus);
		const c = a.system.periciasCalc?.iniciativa;
		return formulaTeste((c?.dados ?? 1) - pen, c?.total ?? 0);
	}
}

export { SYSTEM_ID };
