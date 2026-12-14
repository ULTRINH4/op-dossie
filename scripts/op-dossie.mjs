/**
 * OP Dossiê — sistema de fã, não oficial, para Foundry VTT (Licença da Comunidade de Ordem Paranormal).
 * Ordem Paranormal RPG foi criado por Rafael Lange (Cellbit) e publicado pela Jambô Editora.
 */
import { SYSTEM_ID } from './config.mjs';
import { AgenteData } from './data/agente.mjs';
import { AmeacaData } from './data/ameaca.mjs';
import { ITEM_MODELS } from './data/itens.mjs';
import { OpActor, OpItem, OpCombatant, OpTokenDocument } from './documents.mjs';
import { AgenteSheet } from './sheets/agente-sheet.mjs';
import { AmeacaSheet } from './sheets/ameaca-sheet.mjs';
import { registerItemSheets } from './sheets/item-sheet.mjs';
import { loadData, registerSettings } from './rules/table-rules.mjs';
import { TableRulesApp } from './rules/table-rules-app.mjs';
import { registerActorOverride } from './rules/actor-override.mjs';
import { refreshActors } from './rules/refresh.mjs';
import { registerImporterSettings, syncCompendiums } from './compendium/importer.mjs';
import { registrarBotoesChat, registrarConfigRolagem, rolarTeste, formulaTeste } from './dice/testes.mjs';
import { iconeItem } from './compendium/icones.mjs';
import { abrirSubirNivel } from './sheets/subir-nivel.mjs';
import { registrarCustoParanormal, encerrarRituais } from './automation/conjurar.mjs';
import { registrarRitualAtivo } from './automation/ritual-ativo.mjs';
import { oferecerConversao, converterTudo } from './migration/sistema-antigo.mjs';
import { registrarCondicoes, registrarCondicoesAutomaticas } from './automation/condicoes.mjs';
import { registrarRegrasDeTurno } from './automation/opcionais.mjs';
import { registrarTurno } from './automation/turno.mjs';
import { registrarPoderes } from './automation/poderes.mjs';
import { registrarConfigEfeitos, registrarEfeitos, testarRitual, galeriaRituais } from './fx/efeitos.mjs';
import { registrarAnimacoesInterface } from './fx/interface.mjs';
import { registrarConfigSons } from './fx/sons.mjs';
import { registrarConfigAlucinacoes, alucinar } from './fx/alucinacoes.mjs';
import { repararImagens, registrarFoto } from './sheets/imagem.mjs';
import { abrirCriacao } from './sheets/criacao.mjs';
import { registrarConfigFaixa, registrarFaixa } from './fx/faixa-turnos.mjs';
import { registrarConfigHud, registrarHud } from './fx/hud-combate.mjs';
import { observarAreaLivre } from './fx/area-livre.mjs';
import { registrarSocketCartoes } from './dice/no-cartao.mjs';
import { registrarDadoUso } from './automation/dado-uso.mjs';
import { registrarConfigMovimento, registrarMovimento } from './fx/movimento-turno.mjs';
import { registrarConfigAcoes, registrarAcoes } from './automation/acoes.mjs';
import { registrarBoasVindas } from './fx/boas-vindas.mjs';
import { registrarConfigPresenca, registrarPresenca, pedirPresenca } from './automation/presenca.mjs';
import { abrirColarFicha } from './sheets/colar-ficha.mjs';
import { tokenAmeaca } from './compendium/convert.mjs';
import { registrarDescanso, abrirInterludio } from './automation/descanso.mjs';
import { registrarConfigMigracao, migrarDados } from './migration/dados.mjs';
import { registrarConfigLuz, registrarLuz, alternarLuz, ofuscar } from './automation/luz.mjs';

const dataReady = loadData().catch(err => console.error(`${SYSTEM_ID} | data/*.json`, err));
const TPL = `systems/${SYSTEM_ID}/templates`;

Hooks.once('init', () => {
	CONFIG.Actor.documentClass = OpActor;
	CONFIG.Item.documentClass = OpItem;
	CONFIG.Combatant.documentClass = OpCombatant;
	CONFIG.Token.documentClass = OpTokenDocument;
	CONFIG.Actor.dataModels = { agente: AgenteData, ameaca: AmeacaData };
	Object.assign(CONFIG.Item.dataModels, ITEM_MODELS);
	CONFIG.Actor.trackableAttributes = {
		agente: { bar: ['recursos.pv', 'recursos.pe', 'recursos.san', 'recursos.pd'], value: ['progressao.nex'] },
		ameaca: { bar: ['pv'], value: ['vd'] }
	};
	CONFIG.Item.typeLabels = { arma: 'arma', protecao: 'proteção', equipamento: 'equipamento', ritual: 'ritual', poder: 'poder', classe: 'classe', origem: 'origem', trilha: 'trilha' };

	const DSC = foundry.applications.apps.DocumentSheetConfig;
	DSC.registerSheet(Actor, SYSTEM_ID, AgenteSheet, { types: ['agente'], makeDefault: true, label: 'Dossiê — Agente' });
	DSC.registerSheet(Actor, SYSTEM_ID, AmeacaSheet, { types: ['ameaca'], makeDefault: true, label: 'Dossiê — Ameaça' });
	registerItemSheets();

	registerSettings(() => refreshActors());
	registerImporterSettings();
	registrarConfigMigracao();
	game.settings.registerMenu(SYSTEM_ID, 'regrasMenu', {
		name: 'Regras da Mesa', label: 'Abrir Regras da Mesa',
		hint: 'Livros, progressão, recursos, personagens de NEX 0%, regras opcionais e o que pode ser escolhido na criação de personagem.',
		icon: 'fa-solid fa-scale-balanced', type: TableRulesApp, restricted: true
	});

	foundry.applications.handlebars.loadTemplates([
		`${TPL}/table-rules.hbs`, `${TPL}/partials/pill.hbs`,
		...['header', 'tabs', 'item-row', 'tab-skills', 'tab-combat', 'tab-rituals', 'tab-abilities', 'tab-inventory', 'tab-biography', 'tab-effects', 'ameaca'].map(n => `${TPL}/sheet/${n}.hbs`),
		`${TPL}/item/header.hbs`, `${TPL}/item/body.hbs`
	]).then(() => {
		Handlebars.registerPartial('opItemRow', Handlebars.partials[`${TPL}/sheet/item-row.hbs`]);
	});

	// Mensagens antigas (sistema anterior) guardam rolagens como D20Roll/BasicRoll: lê como Roll comum.
	for (const nome of ['D20Roll', 'BasicRoll', 'DamageRoll']) {
		if (CONFIG.Dice.rolls.some(r => r.name === nome)) continue;
		const Classe = { [nome]: class extends Roll {} }[nome];
		CONFIG.Dice.rolls.push(Classe);
	}

	registerActorOverride();
	registrarConfigRolagem();
	registrarBotoesChat();
	registrarCustoParanormal();
	registrarRitualAtivo();
	registrarCondicoes();
	registrarCondicoesAutomaticas();
	registrarRegrasDeTurno();
	registrarTurno();
	registrarPoderes();
	registrarDescanso();
	registrarDadoUso();
	registrarConfigEfeitos();
	registrarConfigSons();
	registrarConfigAlucinacoes();
	registrarConfigFaixa();
	registrarFaixa();
	registrarConfigMovimento();
	registrarMovimento();
	registrarConfigAcoes();
	registrarAcoes();
	registrarBoasVindas();
	registrarConfigPresenca();
	registrarPresenca();
	registrarConfigHud();
	registrarHud();
	registrarConfigLuz();
	registrarLuz();
	registrarFoto();
	registrarEfeitos();
	registrarAnimacoesInterface();
	game.system.api = {
		regras: () => new TableRulesApp().render(true),
		reimportarCompendios: () => syncCompendiums({ force: true }),
		converterSistemaAntigo: () => converterTudo(),
		/** Interlúdio: condição de descanso, usos de poderes de volta e cartão de dormir e relaxar. */
		interludio: () => abrirInterludio(),
		/** Assistente de criação: sem argumento cria um agente novo; com um agente, preenche esse. */
		novoAgente: (actor) => abrirCriacao(actor ?? null),
		/** Teste: dispara uma alucinação na própria tela (sussurro, batimento, vulto, chat ou distorcao). */
		alucinar: (tipo) => alucinar(tipo),
		/** Teste: toca o efeito de um ritual no token selecionado e nos alvos marcados, só na sua tela e sem gastar nada. Forma: normal, discente ou verdadeiro. */
		testarRitual: (nome, opcoes) => testarRitual(nome, opcoes),
		/** Teste: um ritual de cada elemento em sequência, na forma pedida. */
		galeriaRituais: (forma) => galeriaRituais(forma),
		/** Mestre: pausa (true) ou retoma (false) as animações de ritual e de ataque para a mesa toda. */
		pausarEfeitos: (pausar = true) => game.settings.set(SYSTEM_ID, 'efeitosPausados', !!pausar),
		/** Mestre: encerra todos os rituais ativos; os efeitos saem das fichas e as marcas somem do mapa. */
		encerrarRituais: () => encerrarRituais(),
		/** Criar ameaça colando o texto da ficha. */
		colarFicha: () => abrirColarFicha(),
		/** Cartão da Presença Perturbadora de uma ameaça. */
		presenca: (actor) => pedirPresenca(actor),
		/** Lanternas: acende/apaga a luz de um item no token; Ofuscar com a lanterna tática. */
		alternarLuz: (tokenDoc, item) => alternarLuz(tokenDoc, item),
		ofuscar: (actor, tokenDoc) => ofuscar(actor, tokenDoc),
		/*
		 * Para módulos: use estas funções em vez de importar arquivos de scripts/, que mudam de lugar.
		 * No personagem também valem actor.rolarPericia(chave, { dt, event }), actor.dadosTeste(chave),
		 * actor.aplicarDano(valor, tipo) e actor.curar(valor, recurso).
		 */
		/** Teste com a janela de ajustes (Shift pula): { actor, dados, bonus, titulo, dt, nota, event }. */
		rolarTeste: (opcoes) => rolarTeste(opcoes),
		/** Fórmula de um teste: formulaTeste(3, 5) dá "3d20kh + 5". */
		formulaTeste: (dados, bonus = 0) => formulaTeste(dados, bonus),
		/** Ícone padrão de um item pelo tipo, nome, subtipo e elemento. */
		iconeItem: (tipo, nome, sub = '', elemento = '') => iconeItem(tipo, nome, sub, elemento),
		/** Abre a janela de subir de NEX, nível ou patente do agente. */
		subirNivel: (actor) => abrirSubirNivel(actor)
	};
	// Toda ameaça nova nasce com o padrão de token (não vinculado, hostil, PV só para o mestre).
	Hooks.on('preCreateActor', (doc, data) => {
		if (doc.type !== 'ameaca' || data.prototypeToken?.disposition !== undefined) return;
		doc.updateSource({ prototypeToken: tokenAmeaca(doc.name, doc.img, doc.system.tamanho) });
	});
});

Hooks.once('ready', async () => {
	observarAreaLivre();
	registrarSocketCartoes();
	await dataReady;
	// Antes dos compêndios: é por eles que se sabe se o mundo é novo.
	await migrarDados();
	refreshActors();
	await syncCompendiums();
	await oferecerConversao();
	await repararImagens().catch(err => console.error(`${SYSTEM_ID} | reparar imagens`, err));
});

Hooks.on('renderActorDirectory', (app, html) => {
	const lugar = html.querySelector('.header-actions') ?? html.querySelector('.directory-header');
	if (game.user.can('ACTOR_CREATE') && !html.querySelector('.op-dossie-novo-btn')) {
		const novo = document.createElement('button');
		novo.type = 'button';
		novo.className = 'op-dossie-novo-btn';
		novo.innerHTML = '<i class="fa-solid fa-id-card" aria-hidden="true"></i> Novo agente';
		novo.addEventListener('click', () => abrirCriacao());
		lugar?.append(novo);
	}
	if (!game.user.isGM || html.querySelector('.op-dossie-rules-btn')) return;
	const colar = document.createElement('button');
	colar.type = 'button';
	colar.className = 'op-dossie-colar-btn';
	colar.innerHTML = '<i class="fa-solid fa-paste" aria-hidden="true"></i> Colar ficha';
	colar.title = 'Criar uma ameaça colando o texto da ficha copiado de um PDF';
	colar.addEventListener('click', () => abrirColarFicha());
	lugar?.append(colar);
	const btn = document.createElement('button');
	btn.type = 'button';
	btn.className = 'op-dossie-rules-btn';
	btn.innerHTML = '<i class="fa-solid fa-scale-balanced" aria-hidden="true"></i> Regras da Mesa';
	btn.addEventListener('click', () => new TableRulesApp().render(true));
	lugar?.append(btn);
});
