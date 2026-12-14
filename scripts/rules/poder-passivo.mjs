/**
 * O que um poder dá o tempo todo, sem precisar ser usado: proficiências e bônus em números da ficha.
 * Fica nos campos do item (`system.concede` e `system.bonus`), então renomear o poder não muda a regra.
 * Poderes criados antes desses campos, ou colados de uma ficha, ainda são reconhecidos pelo nome.
 * Sem dependência do Foundry: recebe dados simples, para poder ser testado com Node.
 */
const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

/** Proficiências que um poder pode dar. */
export const PROFICIENCIAS = {
	taticas: 'Armas táticas',
	taticasCac: 'Armas táticas corpo a corpo',
	taticasDisparo: 'Armas táticas de disparo',
	taticasFogo: 'Armas de fogo táticas',
	fogoBalasLongas: 'Armas de fogo de balas longas',
	pesadas: 'Armas pesadas',
	protLeve: 'Proteções leves',
	protPesada: 'Proteções pesadas e escudos'
};

/** Números da ficha que um poder pode mudar (as perícias entram pela chave delas). */
export const ALVOS_BONUS = {
	pv: 'PV máximo',
	pe: 'PE máximo (ou PD)',
	san: 'Sanidade máxima',
	defesa: 'Defesa',
	deslocamento: 'Deslocamento (m)',
	limiteRitual: 'Limite de PE por ritual'
};

/** Poderes do livro que já vêm preenchidos (chave: nome sem acento, em minúsculas). */
export const PASSIVOS_DO_LIVRO = {
	'armamento pesado': { concede: ['pesadas'] },
	'protecao pesada': { concede: ['protLeve', 'protPesada'] },
	'balistica avancada': { concede: ['taticasFogo'] },
	'ninja urbano': { concede: ['taticasCac', 'taticasDisparo'] },
	'mira de elite': { concede: ['fogoBalasLongas'] },
	'presenca poderosa': { bonus: [{ alvo: 'limiteRitual', valor: 'PRE' }] }
};

/** O que o livro dá a um poder com este nome (para preencher o item ao criar o compêndio). */
export function passivoDoLivro(nome) {
	const p = PASSIVOS_DO_LIVRO[norm(nome)];
	return { concede: [...(p?.concede ?? [])], bonus: (p?.bonus ?? []).map(b => ({ ...b })) };
}

const limpar = (bonus) => (bonus ?? []).filter(b => b?.alvo && String(b.valor ?? '').trim() !== '');

/**
 * Passivo de um poder: os campos do item; se estiverem vazios, o que o livro dá pelo nome.
 * @param {{nome?: string, concede?: string[], bonus?: {alvo: string, valor: string}[]}} poder
 */
export function passivoDoPoder(poder = {}) {
	const concede = (poder.concede ?? []).filter(Boolean);
	const bonus = limpar(poder.bonus);
	if (concede.length || bonus.length) return { concede, bonus };
	return passivoDoLivro(poder.nome);
}

/**
 * Soma os passivos de vários poderes.
 * @param {object[]} poderes   como em passivoDoPoder
 * @param {(valor: string) => number} avaliar  resolve "2", "PRE" ou "NIVEL" em número
 * @returns {{concede: Set<string>, bonus: Record<string, number>, origem: Record<string, string[]>}}
 */
export function somarPassivos(poderes = [], avaliar = (v) => Number(v) || 0) {
	const concede = new Set();
	const bonus = {};
	const origem = {};
	for (const poder of poderes) {
		const p = passivoDoPoder(poder);
		for (const k of p.concede) concede.add(k);
		for (const b of p.bonus) {
			const n = Number(avaliar(b.valor)) || 0;
			if (!n) continue;
			bonus[b.alvo] = (bonus[b.alvo] ?? 0) + n;
			(origem[b.alvo] ??= []).push(`${poder.nome ?? 'Poder'} ${n > 0 ? '+' : '−'}${Math.abs(n)}`);
		}
	}
	return { concede, bonus, origem };
}

/** Texto curto do passivo, para a lista de poderes: "Defesa +PRE · Armas pesadas". */
export function resumoDoPassivo(poder, nomesDosAlvos = ALVOS_BONUS) {
	const p = passivoDoPoder(poder);
	const sinal = (v) => (/^\s*[-−]/.test(String(v)) ? String(v).trim() : `+${String(v).trim()}`);
	return [
		...p.bonus.map(b => `${nomesDosAlvos[b.alvo] ?? b.alvo} ${sinal(b.valor)}`),
		...p.concede.map(k => PROFICIENCIAS[k] ?? k)
	].join(' · ');
}
