/**
 * Migração dos dados do próprio Dossiê entre versões.
 *
 * Cada mundo guarda um número (`versaoDados`). Quando o mestre abre o mundo, as migrações com número
 * maior que o guardado rodam em ordem; o número só avança depois que a migração termina sem erro.
 * Mundo novo (sem compêndios montados) já nasce na versão mais recente e não roda nenhuma.
 *
 * Para mudar o formato de um dado: acrescente uma entrada no fim de MIGRACOES com o próximo número.
 * Nunca edite nem reordene as que já foram publicadas.
 */
import { SYSTEM_ID } from '../config.mjs';

const SETTING = 'versaoDados';

/** Atores do mundo e atores de tokens não vinculados (cada token tem a própria cópia dos dados). */
function todosOsAtores() {
	const atores = [...game.actors];
	for (const scene of game.scenes) {
		for (const token of scene.tokens) if (!token.actorLink && token.actor) atores.push(token.actor);
	}
	return atores;
}

export const MIGRACOES = [
	{
		versao: 1,
		nome: 'PV negativo e padrão de esconder o dano das ameaças',
		async rodar() {
			// 0.7.0 passou a esconder dos jogadores o PV das ameaças em mundos novos. Mundos que já existiam
			// e nunca marcaram a opção continuam como estavam: a escolha fica gravada como "não esconder".
			const regras = foundry.utils.deepClone(game.settings.get(SYSTEM_ID, 'regras') ?? {});
			if (regras.automacao?.ocultarDanoAmeacas === undefined) {
				regras.automacao = { ...(regras.automacao ?? {}), ocultarDanoAmeacas: false };
				await game.settings.set(SYSTEM_ID, 'regras', regras);
			}
			// PV deixou de ficar abaixo de 0.
			for (const actor of todosOsAtores()) {
				const caminho = actor.type === 'ameaca' ? 'system.pv.valor' : actor.type === 'agente' ? 'system.recursos.pv.valor' : null;
				if (caminho && foundry.utils.getProperty(actor, caminho) < 0) await actor.update({ [caminho]: 0 });
			}
		}
	},
	{
		versao: 2,
		nome: 'Rituais ativos viram Active Effect: cartões antigos ficam encerrados',
		async rodar() {
			// A marca no mapa passou a vir do efeito na ficha. Cartões de antes não têm efeito: ficam encerrados.
			for (const m of game.messages) {
				const f = m.flags?.[SYSTEM_ID];
				if (f?.ritual?.persiste && !f.resultados?.encerrado) await m.update({ [`flags.${SYSTEM_ID}.resultados.encerrado`]: true });
			}
		}
	}
];

export const VERSAO_ATUAL = MIGRACOES.reduce((m, x) => Math.max(m, x.versao), 0);

/** Migrações que faltam rodar para um mundo na versão dada, em ordem. */
export function pendentes(versaoDoMundo, lista = MIGRACOES) {
	const v = Number(versaoDoMundo) || 0;
	return lista.filter(m => m.versao > v).sort((a, b) => a.versao - b.versao);
}

export function registrarConfigMigracao() {
	game.settings.register(SYSTEM_ID, SETTING, { scope: 'world', config: false, type: Number, default: 0 });
}

/**
 * Roda as migrações pendentes. Só o mestre ativo; chame no `ready`, antes de montar os compêndios.
 * @returns {Promise<number>} versão dos dados do mundo ao terminar
 */
export async function migrarDados() {
	if (!game.user.isActiveGM) return game.settings.get(SYSTEM_ID, SETTING);
	const atual = game.settings.get(SYSTEM_ID, SETTING);
	// Mundo que nunca montou os compêndios é novo: nada para converter.
	const mundoNovo = atual === 0 && !Object.keys(game.settings.get(SYSTEM_ID, 'compendios') ?? {}).length;
	if (mundoNovo) {
		await game.settings.set(SYSTEM_ID, SETTING, VERSAO_ATUAL);
		return VERSAO_ATUAL;
	}
	let versao = atual;
	for (const m of pendentes(atual)) {
		try {
			console.info(`${SYSTEM_ID} | migração ${m.versao}: ${m.nome}`);
			await m.rodar();
			versao = m.versao;
			await game.settings.set(SYSTEM_ID, SETTING, versao);
		} catch (err) {
			console.error(`${SYSTEM_ID} | migração ${m.versao} falhou`, err);
			ui.notifications.error(`OP Dossiê: a atualização dos dados (passo ${m.versao}) falhou e será tentada de novo ao reabrir o mundo. Veja o console (F12).`, { permanent: true });
			break;
		}
	}
	if (versao !== atual) ui.notifications.info('OP Dossiê: dados do mundo atualizados para esta versão do sistema.');
	return versao;
}
