/**
 * Proficiências (Livro de Regras, pp. 51 e 62).
 * - Arma sem proficiência: −2 dados no teste de ataque.
 * - Proteção sem proficiência: −2 dados em testes baseados em Força e Agilidade.
 * - Escudo conta como proteção pesada.
 * Sem dependência do Foundry: recebe dados simples, para poder ser testado com Node.
 */
const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

/** O que cada classe sabe usar além das armas simples (que todos sabem). */
export const PROF_CLASSE = {
	combatente: ['taticas', 'protLeve'],
	especialista: ['protLeve'],
	ocultista: [],
	mundano: [],
	sobrevivente: []
};

/** Poderes e habilidades de trilha que dão proficiência, pelo nome. */
export const PROF_PODER = {
	'armamento pesado': ['pesadas'],
	'protecao pesada': ['protLeve', 'protPesada'],
	'balistica avancada': ['taticasFogo'],
	'ninja urbano': ['taticasCac', 'taticasDisparo'],
	'mira de elite': ['fogoBalasLongas']
};

export const PENALIDADE_DADOS = 2;

/**
 * Proficiências de um personagem.
 * @param {object} o
 * @param {string} [o.classe]    chave da classe (combatente, especialista…)
 * @param {string[]} [o.poderes] nomes dos poderes e habilidades que ele tem
 * @returns {Set<string>}
 */
export function proficiencias({ classe = '', poderes = [] } = {}) {
	const p = new Set(PROF_CLASSE[classe] ?? []);
	for (const nome of poderes) for (const k of PROF_PODER[norm(nome)] ?? []) p.add(k);
	return p;
}

/**
 * Sabe usar a arma? `sabeUsar` na ficha do item ('sim' ou 'nao') vence o cálculo
 * (ex.: Ferramenta de Trabalho do Operário, que vale para uma arma escolhida).
 * @param {Set<string>} profs
 * @param {{proficiencia?: string, tipo?: string, municao?: string, sabeUsar?: string}} arma
 */
export function sabeUsarArma(profs, arma = {}) {
	if (arma.sabeUsar === 'sim') return true;
	if (arma.sabeUsar === 'nao') return false;
	const nivel = arma.proficiencia || 'simples';
	if (nivel === 'simples') return true;
	if (nivel === 'pesadas') return profs.has('pesadas');
	if (profs.has('taticas')) return true;
	if (arma.tipo === 'corpo a corpo') return profs.has('taticasCac');
	if (arma.tipo === 'disparo') return profs.has('taticasDisparo');
	if (arma.tipo === 'fogo') return profs.has('taticasFogo') || (profs.has('fogoBalasLongas') && /longa/.test(norm(arma.municao)));
	return false;
}

/** Escudo conta como proteção pesada para proficiência. */
export const protecaoPesada = (prot = {}) => !!prot.pesada || /\bescudo\b/.test(norm(prot.nome));

/**
 * Sabe usar a proteção?
 * @param {Set<string>} profs
 * @param {{pesada?: boolean, nome?: string, sabeUsar?: string}} prot
 */
export function sabeUsarProtecao(profs, prot = {}) {
	if (prot.sabeUsar === 'sim') return true;
	if (prot.sabeUsar === 'nao') return false;
	return profs.has(protecaoPesada(prot) ? 'protPesada' : 'protLeve');
}

/** Penalidade das proteções em uso nas perícias com "carga" (número negativo ou 0). */
export function penalidadeDeCarga(protecoes = []) {
	return protecoes.reduce((s, p) => s - Math.abs(Number(p.penalidade) || 0), 0);
}
