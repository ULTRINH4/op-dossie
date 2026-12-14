/**
 * Contas da aparência da ficha que não dependem do Foundry (testadas com Node).
 */

/** Quantas condições ativas cabem no cabeçalho antes do "+N". */
export const CONDICOES_NO_TOPO = 5;

/**
 * Separa as condições ativas em visíveis e resto. As que o personagem tem de fato vêm antes das
 * que só acompanham outra (implícitas), para o "+N" esconder primeiro o que importa menos.
 * @param {{implicita?: boolean}[]} ativas
 * @param {number} [limite]
 */
export function condicoesNoTopo(ativas = [], limite = CONDICOES_NO_TOPO) {
	const ordem = [...ativas.filter(c => !c.implicita), ...ativas.filter(c => c.implicita)];
	// Com uma só de sobra, mostra a condição em vez de um "+1" que ocupa o mesmo espaço.
	if (ordem.length <= limite + 1) return { visiveis: ordem, mais: [] };
	return { visiveis: ordem.slice(0, limite), mais: ordem.slice(limite) };
}

/**
 * Tamanho inicial da janela: o padrão, reduzido para caber na tela com uma folga.
 * @param {{width?: number, height?: number}} padrao
 * @param {{largura: number, altura: number}} tela
 */
export function tamanhoQueCabe(padrao = {}, tela = {}, { folgaX = 80, folgaY = 48, minLargura = 520, minAltura = 480 } = {}) {
	const out = {};
	if (Number.isFinite(padrao.width) && Number.isFinite(tela.largura)) out.width = Math.max(Math.min(padrao.width, tela.largura - folgaX), minLargura);
	if (Number.isFinite(padrao.height) && Number.isFinite(tela.altura)) out.height = Math.max(Math.min(padrao.height, tela.altura - folgaY), minAltura);
	return out;
}

/** Quantos caracteres cabem em umas três linhas de cartão na coluna do chat. */
export const TEXTO_LONGO = 140;

/**
 * Texto de cartão que vale recolher no chat: passa de umas três linhas, ou tem mais de três blocos.
 * Conta só o que se lê; as tags e as entidades (&nbsp;) não entram.
 */
export function textoLongo(html = '', limite = TEXTO_LONGO) {
	const cru = String(html ?? '');
	const texto = cru.replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
	const blocos = (cru.match(/<(p|li|br)\b/gi) ?? []).length;
	return texto.length > limite || blocos > 3;
}

/**
 * Vão livre entre as colunas da interface do Foundry, em px a partir de cada borda da tela.
 * A barra lateral aberta (chat) fica por cima da coluna do meio: o vão termina onde ela começa.
 * Devolve null quando a coluna do meio ainda não tem tamanho.
 */
export function vaoLivre(meio, barraLateral, larguraTela, { larguraAberta = 120 } = {}) {
	if (!meio || !meio.width) return null;
	const esq = Math.max(Math.round(meio.left), 0);
	let dir = Math.max(Math.round(larguraTela - meio.right), 0);
	if (barraLateral && barraLateral.width > larguraAberta) dir = Math.max(dir, Math.round(larguraTela - barraLateral.left));
	return { esq, dir };
}

/**
 * O paranormal vaza pela ficha conforme o NEX sobe. Degraus: 0 documento limpo (NEX 5–20%),
 * 1 primeiros sinais nos cantos (25–45%), 2 marcas ao longo das divisórias (50–75%), 3 ficha tomada (80–99%).
 */
export const DEGRAUS_NEX = [25, 50, 80];

/** @param {number} nex @param {{semNex?: boolean}} [opcoes] semNex: quem não acumula exposição (Sobrevivente). */
export function degrauNex(nex, { semNex = false } = {}) {
	const n = Number(nex);
	if (semNex || !Number.isFinite(n)) return 0;
	return DEGRAUS_NEX.filter(min => n >= min).length;
}

/**
 * Régua em volta do carimbo de progressão: quantos riscos ela tem e quantos estão cheios.
 * NEX anda de 5 em 5% até 99% (20 riscos); nível tem 20 e estágio tem 5, um por degrau.
 * Prestígio não tem teto de verdade: a régua fica vazia.
 */
export function reguaDeProgressao({ value = 0, max = 0, suffix = '', largo = false } = {}) {
	const n = Math.max(Number(value) || 0, 0);
	if (largo || !(max > 0)) return { degraus: 20, cheios: 0 };
	const porcento = suffix === '%';
	const degraus = porcento ? 20 : max;
	return { degraus, cheios: Math.min(porcento ? Math.round(n / 5) : Math.floor(n), degraus) };
}

/**
 * O que a ficha mostra das marcas: o degrau e o elemento que dá o desenho e a cor.
 * Quem só tem permissão limitada vê o documento limpo, para a ficha não entregar a afinidade.
 */
export function marcasDaFicha({ nex = 0, afinidade = '', semNex = false, limitado = false } = {}) {
	if (limitado) return { degrau: 0, elemento: '' };
	return { degrau: degrauNex(nex, { semNex }), elemento: afinidade ?? '' };
}

/** Elementos que têm cor e desenho próprios. "Variável" e vazio ficam de fora. */
const ELEMENTOS_COM_MARCA = new Set(['sangue', 'morte', 'conhecimento', 'energia', 'medo']);
const elementoComMarca = (elemento) => (ELEMENTOS_COM_MARCA.has(elemento) ? elemento : '');

/**
 * Registro de ameaça: a criatura já nasce tomada pelo elemento dela (sem elemento, pela rachadura).
 * Pessoa e animal são documento limpo, a não ser que tenham elemento.
 */
export function marcasDaAmeaca({ tipo = 'criatura', elemento = '', limitado = false } = {}) {
	if (limitado) return { degrau: 0, elemento: '' };
	const e = elementoComMarca(elemento);
	return { degrau: e || tipo === 'criatura' ? 3 : 0, elemento: e };
}

/** Etiqueta de item: só ritual, item amaldiçoado e poder de um elemento têm marca; o resto é documento limpo. */
export function marcasDoItem({ elemento = '', limitado = false } = {}) {
	const e = limitado ? '' : elementoComMarca(elemento);
	return { degrau: e ? 2 : 0, elemento: e };
}

/** O que se recolhe é evidência; o que se estuda é arquivo. */
export function etiquetaDoItem(tipo) {
	return ['arma', 'protecao', 'equipamento'].includes(tipo) ? 'Evidência' : 'Arquivo';
}

const VIDEO = /\.(webm|mp4|m4v|ogv|ogg)(\?.*)?$/i;

/**
 * Qual imagem vai na foto da ficha: o retrato do personagem ou a arte do token, à escolha do jogador.
 * Token com anel dinâmico mostra a figura que fica dentro do anel. Token de imagem sorteada guarda um
 * caminho com "*", que não abre: vale a imagem do token que estiver em cena. Sem arte, volta ao retrato.
 * @param {{escolha?: string, retrato?: string, token?: object, emCena?: string}} dados token: prototypeToken ou TokenDocument
 * @returns {{modo: 'retrato'|'token', src: string, video: boolean}} modo é a escolha, mesmo quando a arte falta
 */
export function fotoDaFicha({ escolha = 'retrato', retrato = '', token = null, emCena = '' } = {}) {
	const modo = escolha === 'token' ? 'token' : 'retrato';
	let src = '';
	if (modo === 'token') {
		src = (token?.ring?.enabled && token.ring.subject?.texture) || token?.texture?.src || '';
		if (src.includes('*')) src = emCena;
	}
	src ||= retrato ?? '';
	return { modo, src, video: VIDEO.test(src) };
}

/** Estados que ganham carimbo sobre a foto, do mais grave ao menos grave. */
export const ESTADOS_COM_CARIMBO = [
	{ id: 'morto', texto: 'Morto', chaves: ['dead', 'morto'] },
	{ id: 'insano', texto: 'Insano', chaves: ['insano'] },
	{ id: 'morrendo', texto: 'Morrendo', chaves: ['morrendo'] },
	{ id: 'enlouquecendo', texto: 'Enlouquecendo', chaves: ['enlouquecendo'] },
	{ id: 'inconsciente', texto: 'Inconsciente', chaves: ['inconsciente'] }
];

/**
 * O carimbo que atravessa a foto: um só, o do estado mais grave entre os que o personagem tem.
 * @param {Iterable<string>} estados ids de condição ativos (e 'insano', que o sistema guarda à parte)
 * @returns {{id: string, texto: string}|null}
 */
export function carimboDeEstado(estados = []) {
	const tem = new Set(estados);
	const e = ESTADOS_COM_CARIMBO.find(x => x.chaves.some(k => tem.has(k)));
	return e ? { id: e.id, texto: e.texto } : null;
}

/**
 * Número de arquivo do dossiê. É só decoração, mas não muda: sai do id do documento.
 * Formato: quatro algarismos e uma letra (sem I, O, Q, W e Y, que se confundem com número ou não são do alfabeto do arquivo).
 */
export function numeroDeArquivo(id = '') {
	const s = String(id ?? '');
	if (!s) return '0000-A';
	let h = 0x811c9dc5;
	for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
	h >>>= 0;
	const LETRAS = 'ABCDEFGHJKLMNPRSTUVXZ';
	return `${String(h % 10000).padStart(4, '0')}-${LETRAS[(h >>> 14) % LETRAS.length]}`;
}
