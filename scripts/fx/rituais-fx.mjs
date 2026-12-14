/**
 * Decisão do efeito visual de um ritual. Módulo puro: não usa game, foundry, canvas nem PIXI,
 * então roda nos testes (tests/rituais-fx.test.mjs). Quem desenha é o fx/efeitos.mjs.
 *
 * Entra o que o ritual já tem (elemento, círculo, forma, alcance, alvo) e sai um plano:
 * que formato o efeito toma, com que tamanho, quantas camadas e com que força.
 */

export const ELEMENTOS_FX = ['sangue', 'morte', 'conhecimento', 'energia', 'medo'];
const NIVEL_FORMA = { normal: 0, discente: 1, verdadeiro: 2 };

/**
 * Efeitos sob medida: a chave é o id do ritual nos livros. Rituais caseiros podem escolher um deles
 * no campo "Efeito visual" da ficha. `substitui` troca o impacto do elemento; sem ele, o efeito soma.
 * `alvo` marca os que acontecem sobre um alvo: sem ninguém marcado, vale o efeito do elemento.
 */
export const EFEITOS_PROPRIOS = {
	descarnar: { nome: 'Descarnar (garras e sangue)', substitui: true, alvo: true },
	hemofagia: { nome: 'Hemofagia (sangue drenado até quem conjura)', substitui: true, alvo: true },
	decadencia: { nome: 'Decadência (espiral e cinzas)', substitui: true, alvo: true },
	'distorcao-temporal': { nome: 'Distorção Temporal (relógio que para)', substitui: true },
	eletrocussao: { nome: 'Eletrocussão (arcos elétricos no alvo)', substitui: false, alvo: true },
	teletransporte: { nome: 'Teletransporte (coluna de luz)', substitui: true },
	'tecer-ilusao': { nome: 'Tecer Ilusão (fios dourados)', substitui: true },
	inexistir: { nome: 'Inexistir (o alvo é apagado)', substitui: true, alvo: true },
	cineraria: { nome: 'Cinerária (névoa)', substitui: true },
	'presenca-do-medo': { nome: 'Presença do Medo (onda de pavor)', substitui: true }
};

const semAcento = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

/**
 * Formato do efeito:
 * - area: o ritual cobre uma área do mapa (veja interpretarArea);
 * - pessoal: o ritual fica em quem conjura (alcance pessoal ou alvo "você");
 * - toque: sem projétil, o impacto nasce direto no alvo;
 * - projetil: sai de quem conjura e vai até cada alvo;
 * - pulso: ritual à distância sem alvo marcado, só uma onda em volta de quem conjura.
 */
export function formatoDoRitual({ alcance, alvo, nAlvos = 0, area = null } = {}) {
	if (area) return 'area';
	if (alcance === 'pessoal' || /^voce\b/.test(semAcento(alvo))) return 'pessoal';
	if (!nAlvos) return 'pulso';
	return alcance === 'toque' ? 'toque' : 'projetil';
}

/**
 * Plano do efeito de um ritual.
 * @param {object} r  id, elemento, circulo (1–4), forma (normal|discente|verdadeiro), alcance (chave), alvo (texto), nAlvos, area,
 *                    efeito (escolha da ficha para rituais caseiros; vence o id)
 */
export function planoDoRitual(r = {}) {
	const elemento = ELEMENTOS_FX.includes(r.elemento) ? r.elemento : '';
	const circulo = Math.min(Math.max(Math.trunc(Number(r.circulo)) || 1, 1), 4);
	const nivel = NIVEL_FORMA[r.forma] ?? 0;
	let proprio = [r.efeito, r.id].find(k => k && Object.hasOwn(EFEITOS_PROPRIOS, k)) ?? null;
	// Efeito de alvo sem alvo: só vale quando o ritual é pessoal (acontece em quem conjura).
	if (proprio && EFEITOS_PROPRIOS[proprio].alvo && !r.nAlvos && formatoDoRitual(r) !== 'pessoal') proprio = null;
	return {
		id: r.id || '',
		elemento,
		circulo,
		nivel,
		formato: formatoDoRitual(r),
		// Efeito sob medida (chave de EFEITOS_PROPRIOS) e se ele troca o impacto do elemento.
		proprio,
		substitui: proprio ? EFEITOS_PROPRIOS[proprio].substitui : false,
		// Medo de 4º círculo ou na forma verdadeira escurece a tela de todos por um instante.
		tela: elemento === 'medo' && (circulo === 4 || nivel === 2),
		// Tamanho: cresce com o círculo e com a forma, sem passar do dobro.
		escala: Math.min(1 + 0.15 * (circulo - 1) + 0.2 * nivel, 2),
		// Camadas do círculo de conjuração: 1 normal, 2 discente, 3 verdadeiro.
		camadas: nivel + 1,
		// Tremor só nos rituais pesados: forma verdadeira ou 4º círculo.
		tremor: nivel === 2 || circulo === 4,
		// Projétil gêmeo na forma verdadeira.
		projeteis: nivel === 2 ? 2 : 1,
		volume: Math.min(0.7 + 0.1 * nivel + 0.05 * (circulo - 1), 1),
		// Tempo entre o círculo e o impacto, para rituais sem rolagem de dano: o círculo do JB2A leva
		// mais de um segundo para se desenhar, e o impacto antes disso passa por cima da conjuração.
		atrasoImpacto: 1400 + 200 * nivel
	};
}

/**
 * Prepara o SVG do sigilo para ser desenhado no mapa: tira a moldura e o fundo do ícone,
 * deixa o desenho branco (a cor do elemento entra depois, como tinta) e aumenta a resolução.
 * Devolve null se o arquivo não tiver o desenho no formato esperado.
 */
export function limparSigilo(svg, tamanho = 512) {
	const texto = String(svg ?? '');
	if (!/<svg[\s>]/.test(texto) || !/<path[\s>]/.test(texto)) return null;
	return texto
		.replace(/<defs>[\s\S]*?<\/defs>/g, '')
		.replace(/<rect\b[^>]*\/>/g, '')
		.replace(/(<svg\b[^>]*?)\swidth="[^"]*"/, `$1 width="${tamanho}"`)
		.replace(/(<svg\b[^>]*?)\sheight="[^"]*"/, `$1 height="${tamanho}"`)
		.replace(/fill="#[0-9a-fA-F]{3,8}"/g, 'fill="#ffffff"');
}

/* --- áreas ---------------------------------------------------------------- */

/** Abertura do cone, em radianos (o mesmo ângulo do cone padrão do Foundry: tão largo quanto comprido). */
export const ANGULO_CONE = 53.13 * Math.PI / 180;
/** Largura de uma linha, em metros (um quadrado). */
export const LARGURA_LINHA = 1.5;

/**
 * Lê o texto de área de um ritual ("esfera com 6m de raio", "cone de 9m", "linha de 30m").
 * Devolve { tipo: esfera|cone|linha|quadrado, metros } — raio da esfera, comprimento do cone e da linha,
 * lado do quadrado — ou null quando o texto não descreve uma única área ("varia", "9 cubos de 1,5m").
 */
export function interpretarArea(texto) {
	const n = semAcento(texto);
	if (!n) return null;
	const varios = n.match(/(\d+)\s+(?:cubos|quadrados|esferas|cones|linhas)\b/);
	if (varios && Number(varios[1]) > 1) return null;
	const m = n.match(/(\d+(?:[.,]\d+)?)\s*m\b/);
	if (!m) return null;
	const metros = parseFloat(m[1].replace(',', '.'));
	if (!(metros > 0)) return null;
	if (/\bcone\b/.test(n)) return { tipo: 'cone', metros };
	if (/\blinha\b/.test(n)) return { tipo: 'linha', metros };
	if (/\b(quadrado|cubo)\b/.test(n)) return { tipo: 'quadrado', metros };
	if (/\bdiametro\b/.test(n)) return { tipo: 'esfera', metros: metros / 2 };
	if (/\b(raio|esfera|nuvem|circulo|explosao|emanacao)\b/.test(n)) return { tipo: 'esfera', metros };
	return null;
}

/**
 * O ponto está dentro da área? Tudo em pixels do mapa.
 * @param {object} a  { tipo, x, y, tamanho, direcao (radianos, cone e linha), largura (linha) }
 * @param {{x:number,y:number}} p
 */
export function dentroDaArea(a, p) {
	const dx = p.x - a.x, dy = p.y - a.y;
	const d = Math.hypot(dx, dy);
	if (a.tipo === 'esfera') return d <= a.tamanho;
	if (a.tipo === 'quadrado') return Math.abs(dx) <= a.tamanho / 2 && Math.abs(dy) <= a.tamanho / 2;
	const dir = a.direcao ?? 0;
	if (a.tipo === 'cone') {
		if (d === 0) return true;
		if (d > a.tamanho) return false;
		let dif = Math.abs(Math.atan2(dy, dx) - dir) % (Math.PI * 2);
		if (dif > Math.PI) dif = Math.PI * 2 - dif;
		return dif <= ANGULO_CONE / 2;
	}
	if (a.tipo === 'linha') {
		const ao = dx * Math.cos(dir) + dy * Math.sin(dir);
		const lado = Math.abs(-dx * Math.sin(dir) + dy * Math.cos(dir));
		return ao >= 0 && ao <= a.tamanho && lado <= (a.largura ?? 0) / 2;
	}
	return false;
}

/** Tokens (com id, x e y do centro) cujo centro está dentro da área. `excluir` tira quem conjura. */
export function tokensNaArea(a, tokens, { excluir = null } = {}) {
	return (tokens ?? []).filter(t => t.id !== excluir && dentroDaArea(a, t));
}

/* --- ritual ativo ----------------------------------------------------------- */

/** O ritual continua depois de conjurado? Tudo que não é instantâneo deixa uma marca no mapa. */
export function persisteRitual(duracao) {
	return ['cena', 'sustentada', 'definida', 'permanente'].includes(duracao);
}

const NUMEROS = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 };

/**
 * Rodadas de uma duração "definida", lidas do texto do ritual ("3 rodadas", "uma rodada",
 * "até o fim do seu próximo turno"). Texto sem número fixo de rodadas ("1 dia", "1d4 rodadas") dá null:
 * o efeito fica até alguém encerrar.
 */
export function rodadasDaDuracao(texto) {
	const t = semAcento(texto);
	if (!t) return null;
	if (/\d\s*d\s*\d/.test(t)) return null;
	const n = t.match(/(\d+)\s*rodadas?\b/);
	if (n) return Number(n[1]) || null;
	const p = t.match(/\b([a-z]+)\s+rodadas?\b/);
	if (p && NUMEROS[p[1]]) return NUMEROS[p[1]];
	if (/proximo turno/.test(t)) return 1;
	return null;
}

/**
 * Fórmula de dados de uma duração em rodadas ("1d4+1 rodadas" → "1d4+1"), ou null.
 * Quem conjura rola a fórmula uma vez e o efeito expira sozinho nesse número de rodadas.
 */
export function formulaDeRodadas(texto) {
	const m = semAcento(texto).match(/(\d*\s*d\s*\d+(?:\s*[+-]\s*\d+)?)\s*rodadas?\b/);
	if (!m) return null;
	const f = m[1].replace(/\s+/g, '');
	return f.startsWith('d') ? `1${f}` : f;
}

/**
 * Como fica um ritual com duração depois de conjurado. É um Active Effect:
 * - em cada alvo; ou, sem alvo ou com área, em quem conjurou (que mantém a área);
 * - aura: marca no mapa (permanente não tem, seria ruído para sempre);
 * - fimDaCena: some no fim do combate e quando o mestre troca de cena;
 * - rodadas: duração "definida" com número de rodadas expira sozinha.
 * @returns {null|{em: 'alvos'|'conjurador', aura: boolean, fimDaCena: boolean, rodadas: number|null}}
 */
export function planoDoRitualAtivo({ chave, texto = '', nAlvos = 0, area = null } = {}) {
	if (!persisteRitual(chave)) return null;
	return {
		em: area || !nAlvos ? 'conjurador' : 'alvos',
		aura: chave !== 'permanente',
		fimDaCena: chave === 'cena',
		rodadas: chave === 'definida' ? rodadasDaDuracao(texto) : null
	};
}

/**
 * Marca no mapa de um efeito de ritual ativo (flags.op-dossie.ritualAtivo).
 * @param {object} ra             flag do efeito
 * @param {object} [o]
 * @param {string} [o.cenaId]     cena que está no mapa (a área só aparece na cena onde foi posta)
 * @param {boolean} [o.gm]        quem olha é o mestre (ritual em segredo só aparece para ele)
 * @returns {null|{area: object}|{token: true}}
 */
export function auraDoEfeito(ra, { cenaId = '', gm = false } = {}) {
	if (!ra?.aura) return null;
	if (ra.segredo && !gm) return null;
	if (ra.area) return !ra.cenaId || ra.cenaId === cenaId ? { area: ra.area } : null;
	return { token: true };
}

/* --- área sem alvos e Cinerária --------------------------------------------- */

/**
 * Ritual de zona: tem área, mas não pede resistência, não causa dano nem cura (Cinerária, Localização…).
 * A área é o efeito; ninguém dentro dela vira alvo.
 */
export function ritualDeZona({ area, resistencia, dano, cura } = {}) {
	return !!String(area ?? '').trim() && !String(resistencia ?? '').trim() && !String(dano ?? '').trim() && !String(cura ?? '').trim();
}

/** Id do livro da Cinerária: a névoa muda os rituais conjurados dentro dela. */
export const ID_CINERARIA = 'cineraria';

/**
 * O que as Cinerárias que cobrem quem conjura fazem com o ritual. Não acumulam: vale cada
 * benefício uma vez, se alguma névoa presente o dá.
 * normal: DT +5; discente: além disso, −2 PE; verdadeiro: além do normal, dano maximizado.
 * @param {string[]} formas  forma de cada Cinerária ativa que cobre quem conjura
 */
export function efeitoDaNevoa(formas = []) {
	if (!formas.length) return { dt: 0, desconto: 0, maximizado: false };
	return { dt: 5, desconto: formas.includes('discente') ? 2 : 0, maximizado: formas.includes('verdadeiro') };
}

/** Custo com o desconto da névoa; nunca abaixo de 1. */
export function custoNaNevoa(custo, desconto = 0) {
	return desconto ? Math.max(custo - desconto, 1) : custo;
}

/** Fórmula com cada dado no valor máximo ("2d8+2" → "16+2"). */
export function maximizarFormula(formula) {
	return String(formula ?? '').replace(/(\d*)d(\d+)/gi, (_, n, f) => String((Number(n) || 1) * Number(f)));
}
