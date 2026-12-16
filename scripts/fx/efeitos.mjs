/**
 * Efeitos visuais do Dossiê.
 * Os efeitos próprios usam o PIXI do Foundry; as animações do JB2A tocam junto pelo Sequencer.
 * O que cada ritual mostra (formato, tamanho, camadas) é decidido em fx/rituais-fx.mjs, que não depende do Foundry.
 * Os dois módulos são dependências do sistema (system.json); sem eles, sobram só os efeitos próprios. Cada jogador escolhe: completo, reduzido ou desligado.
 * Tudo nasce de eventos que chegam a todos os clientes (mensagem criada, ator alterado),
 * então cada um desenha na própria tela, sem socket. Por isso todo efeito do Sequencer leva .locally():
 * sem ele o Sequencer repassa o efeito aos outros clientes, que já tocaram o seu, e a animação sai em dobro
 * (e vaza para quem não devia ver uma conjuração em segredo).
 */
import { SYSTEM_ID } from '../config.mjs';
import { worldRules } from '../rules/table-rules.mjs';
import { ASSINATURAS } from './assinaturas.mjs';
import { tocar, somDaArma, somDoAcerto } from './sons.mjs';
import { planoDoRitual, limparSigilo, auraDoEfeito } from './rituais-fx.mjs';
import { areaDoRitual, escolherArea, alvosNaArea, tracarArea } from './area.mjs';
import { atualizarAlucinacoes, abafarAudio } from './alucinacoes.mjs';

const COR = { sangue: 0xd0312d, morte: 0x8a8590, conhecimento: 0xe0b23a, energia: 0x9b5cff, medo: 0xf2f2f2, '': 0xb3261e };
const COR_DANO = 0xff5a4f, COR_CURA = 0x6fdc8c, COR_SAN = 0x6fa3ff, COR_PE = 0xf0c24b;

/** JB2A gratuito: círculo sob quem conjura e projétil até o alvo, recoloridos por elemento. */
const JB2A_RITUAL = {
	sangue: { circulo: 'jb2a.magic_signs.circle.02.evocation.loop.dark_red', projetil: 'jb2a.energy_strands.range.standard.purple.02', filtro: { hue: 75 } },
	morte: { circulo: 'jb2a.magic_signs.circle.02.necromancy.loop.dark_green', projetil: 'jb2a.eldritch_blast.purple', filtro: { saturate: -1 }, filtroCirculo: { saturate: -1 } },
	conhecimento: { circulo: 'jb2a.magic_signs.circle.02.transmutation.loop.yellow', projetil: 'jb2a.ranged_missile.missile_only.001.blue', filtro: { hue: 185 } },
	energia: { circulo: 'jb2a.magic_signs.circle.02.illusion.loop.purple', projetil: 'jb2a.lightning_bolt.narrow.blue', filtro: { hue: 60 } },
	medo: { circulo: 'jb2a.magic_signs.circle.02.abjuration.loop.blue', projetil: 'jb2a.energy_strands.range.standard.purple.01', filtro: { saturate: -1, brightness: 1.6 }, filtroCirculo: { saturate: -1, brightness: 1.6 } }
};
const JB2A_ATAQUE = { fogo: 'jb2a.bullet.01.orange', disparo: 'jb2a.arrow.physical.white.01', arremesso: 'jb2a.arrow.physical.white.01', corpo: 'jb2a.melee_generic.slash.01.orange' };
const JB2A_CURA = 'jb2a.healing_generic.200px.green';
const JB2A_IMPACTO = { arma: 'jb2a.impact.010.orange', ritual: 'jb2a.impact.004.blue' };
const JB2A_CLARAO = 'jb2a.muzzle_flash.single.01.yellow';
/** Filtro do impacto azul do JB2A para a cor de cada elemento. */
const FILTRO_IMPACTO = { sangue: { hue: 150 }, morte: { saturate: -1, brightness: 0.8 }, conhecimento: { hue: 200 }, energia: { hue: 60 }, medo: { saturate: -1, brightness: 1.6 } };

/* --- configuração ------------------------------------------------------- */

export function registrarConfigEfeitos() {
	game.settings.register(SYSTEM_ID, 'efeitos', {
		name: 'Efeitos visuais',
		hint: 'Só no seu computador. Reduzido tira tremor e distorção de tela e mantém os números de dano.',
		scope: 'client', config: true, type: String, default: 'completo',
		choices: { completo: 'Completo', reduzido: 'Reduzido', desligado: 'Desligado' },
		onChange: () => atualizarTelaSanidade()
	});
	// Interruptor do mestre (janela "Sons da mesa"): pausa as animações de ritual e de ataque para a mesa toda,
	// por cima da escolha de cada um. Os números de dano e a tela de Sanidade continuam.
	game.settings.register(SYSTEM_ID, 'efeitosPausados', { scope: 'world', config: false, type: Boolean, default: false });
}
const nivel = () => game.settings.get(SYSTEM_ID, 'efeitos');
const ativo = () => nivel() !== 'desligado' && canvas?.ready;
const pausado = () => game.settings.get(SYSTEM_ID, 'efeitosPausados');
const ligado = () => ativo() && !pausado();
const completo = () => nivel() === 'completo';
const temJB2A = () => !!(game.modules.get('sequencer')?.active && game.modules.get('JB2A_DnD5e')?.active && globalThis.Sequence);
const jb2aExiste = (k) => { try { return Sequencer.Database.entryExists(k); } catch { return false; } };

/* --- primitivas PIXI ---------------------------------------------------- */

/** Anima de 0 a 1 em `ms` e remove o objeto no fim. */
function animar(obj, ms, passo) {
	const camada = canvas.interface, ticker = canvas.app?.ticker;
	if (!canvas.ready || !ticker || !camada || camada.destroyed) { obj.destroy({ children: true }); return; }
	camada.addChild(obj);
	const t0 = performance.now();
	const tick = () => {
		if (obj.destroyed || !canvas.ready || canvas.interface !== camada || !ligado()) {
			ticker.remove(tick);
			if (!obj.destroyed) obj.destroy({ children: true });
			return;
		}
		const t = Math.min((performance.now() - t0) / ms, 1);
		passo(t);
		if (t >= 1) { ticker.remove(tick); obj.destroy({ children: true }); }
	};
	ticker.add(tick);
}
const easeOut = (t) => 1 - (1 - t) ** 3;

/** Anel que se expande na cor do elemento. */
function anel(centro, raio, cor, ms = 900) {
	const g = new PIXI.Graphics();
	g.position.set(centro.x, centro.y);
	animar(g, ms, (t) => {
		const e = easeOut(t);
		g.clear();
		g.lineStyle(Math.max(6 * (1 - t), 1), cor, 1 - t);
		g.drawCircle(0, 0, raio * (0.55 + e * 0.9));
		g.lineStyle(2, cor, (1 - t) * 0.6);
		g.drawCircle(0, 0, raio * (0.35 + e * 1.3));
	});
}

/** Feixe de A até B com um ponto de luz correndo por ele. */
function feixe(a, b, cor, ms = 650) {
	const g = new PIXI.Graphics();
	animar(g, ms, (t) => {
		const p = easeOut(Math.min(t * 1.6, 1));
		const x = a.x + (b.x - a.x) * p, y = a.y + (b.y - a.y) * p;
		const fade = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
		g.clear();
		g.lineStyle(10, cor, 0.18 * fade); g.moveTo(a.x, a.y); g.lineTo(x, y);
		g.lineStyle(3, cor, 0.9 * fade); g.moveTo(a.x, a.y); g.lineTo(x, y);
		g.beginFill(0xffffff, fade); g.drawCircle(x, y, 5); g.endFill();
		g.beginFill(cor, 0.35 * fade); g.drawCircle(x, y, 14); g.endFill();
	});
}

/** Corte em arco sobre o alvo (ataque corpo a corpo). */
function corte(c, raio, cor, ms = 420) {
	const g = new PIXI.Graphics();
	g.position.set(c.x, c.y);
	g.rotation = -0.6;
	animar(g, ms, (t) => {
		g.clear();
		const fim = -Math.PI / 2 + Math.PI * easeOut(t);
		g.lineStyle(11 * (1 - t) + 1, cor, .21 * (1 - t));
		g.arc(0, 0, raio * .8, fim - .68, fim);
		g.lineStyle(3.5 * (1 - t) + 1, cor, 1 - t * .8);
		g.arc(0, 0, raio * 0.8, -Math.PI / 2, fim);
	});
}

/** Impacto: clarão cheio que se abre, anel e estilhaços. */
function explosao(c, raio, cor, ms = 650) {
	const g = new PIXI.Graphics();
	g.position.set(c.x, c.y);
	const raios = Array.from({ length: 10 }, (_, i) => ({ a: (i / 10) * Math.PI * 2 + Math.random() * 0.5, l: 0.6 + Math.random() * 0.6 }));
	animar(g, ms, (t) => {
		const e = easeOut(t);
		g.clear();
		g.beginFill(0xffffff, Math.max(0.9 - t * 3, 0)); g.drawCircle(0, 0, raio * (0.2 + e * 0.35)); g.endFill();
		g.beginFill(cor, 0.45 * (1 - t)); g.drawCircle(0, 0, raio * (0.3 + e * 0.5)); g.endFill();
		g.lineStyle(Math.max(5 * (1 - t), 1), cor, 1 - t); g.drawCircle(0, 0, raio * (0.4 + e * 0.75));
		g.lineStyle(Math.max(3 * (1 - t), 1), cor, 1 - t);
		for (const r of raios) {
			const d0 = raio * (0.3 + e * 0.5), d1 = raio * (0.3 + e * r.l * 1.1);
			g.moveTo(Math.cos(r.a) * d0, Math.sin(r.a) * d0); g.lineTo(Math.cos(r.a) * d1, Math.sin(r.a) * d1);
		}
	});
}

/** Tremor curto no token. */
function tremer(token) {
	if (!ligado() || !completo() || !token?.mesh) return;
	const mesh = token.mesh;
	const x0 = mesh.position.x;
	const t0 = performance.now();
	const tick = () => {
		const t = (performance.now() - t0) / 380;
		if (t >= 1 || mesh.destroyed) { if (!mesh.destroyed) mesh.position.x = x0; canvas.app.ticker.remove(tick); return; }
		mesh.position.x = x0 + Math.sin(t * 40) * 6 * (1 - t);
	};
	canvas.app.ticker.add(tick);
}

function texto(token, txt, cor) {
	canvas.interface.createScrollingText(token.center, txt, {
		anchor: CONST.TEXT_ANCHOR_POINTS.TOP, direction: CONST.TEXT_ANCHOR_POINTS.TOP,
		fontSize: 30, fill: cor, stroke: 0x111111, strokeThickness: 5, jitter: 0.25, duration: 1800
	});
}

/* --- tokens a partir das mensagens ------------------------------------- */

function tokenDoFalante(message) {
	const s = message.speaker;
	if (s?.scene && s.scene !== canvas.scene?.id) return null;
	if (s?.token) return canvas.tokens.get(s.token) ?? null;
	return game.actors.get(s?.actor)?.getActiveTokens()?.[0] ?? null;
}
function tokenDoAlvo(uuid) {
	const doc = fromUuidSync(uuid);
	return doc?.parent?.id === canvas.scene?.id ? canvas.tokens.get(doc.id) : null;
}

/* --- rituais -------------------------------------------------------------- */

/** O ritual causa dano ou cura? Então o impacto sai quando o dano é rolado. */
function ritualTemRolagem(item, forma) {
	const s = item?.system;
	if (!s) return false;
	const f = forma && forma !== 'normal' ? s[forma] : null;
	return !!((f?.dano ?? s.dano)?.formula || /\d+d\d+/.test(String(s.cura ?? '')));
}

/** Plano do efeito (fx/rituais-fx.mjs) a partir do item e da forma conjurada. */
function planoDe(item, forma, nAlvos, area = null) {
	const s = item?.system ?? {};
	const plano = planoDoRitual({ id: s.fonte?.id, efeito: s.efeito, elemento: s.elemento, circulo: s.circulo, forma, alcance: s.alcance?.chave, alvo: s.alvo, nAlvos, area });
	const id = Object.hasOwn(ASSINATURAS, s.fonte?.id) ? s.fonte.id : plano.proprio;
	return { ...plano, ritual: id, familia: ASSINATURAS[id] ?? ASSINATURAS[plano.elemento] };
}

/** Marca da área enquanto o ritual é conjurado: o contorno acende e apaga onde o efeito vai cair. */
function marcaDaArea(a, cor, ms = 1400) {
	const g = new PIXI.Graphics();
	animar(g, ms, (t) => {
		const luz = Math.sin(t * Math.PI);
		g.clear();
		g.lineStyle(3, cor, 0.85 * luz);
		g.beginFill(cor, 0.1 * luz);
		tracarArea(g, a);
		g.endFill();
	});
}

/** O efeito toma a área: clarão que enche a forma, contorno que estoura e, na esfera, ondas saindo do centro. */
function explosaoDeArea(a, cor, p, ms = 1100) {
	const g = new PIXI.Graphics();
	animar(g, ms, (t) => {
		const e = easeOut(t);
		g.clear();
		g.lineStyle(Math.max(5 * (1 - t), 1), cor, 1 - t);
		g.beginFill(cor, 0.4 * (1 - t));
		tracarArea(g, a);
		g.endFill();
		g.beginFill(0xffffff, Math.max(0.35 - t * 1.4, 0));
		tracarArea(g, a);
		g.endFill();
		if (a.tipo !== 'esfera') return;
		for (let i = 0; i < p.camadas + 1; i++) {
			const r = a.tamanho * Math.min(e + i * 0.18, 1) * (1 - i * 0.2);
			g.lineStyle(Math.max(3 * (1 - t), 1), cor, (1 - t) * 0.7);
			g.drawCircle(a.x, a.y, r);
		}
	});
}

/** Textura do sigilo do ritual, sem a moldura do ícone e em branco (a cor entra como tinta). Uma vez por arquivo. */
const sigilos = new Map();
function texturaDoSigilo(item) {
	const src = (item?.img ?? '').replace('/assets/atlas/ritual/', '/assets/sigilos/');
	if (!/\/sigilos\/[^/]+\.svg$/.test(src)) return Promise.resolve(null);
	if (!sigilos.has(src)) sigilos.set(src, (async () => {
		const svg = limparSigilo(await (await fetch(src)).text());
		if (!svg) return null;
		const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
		try {
			const img = new Image();
			img.src = url;
			await img.decode();
			const tela = document.createElement('canvas');
			tela.width = tela.height = 512;
			tela.getContext('2d').drawImage(img, 0, 0, 512, 512);
			return PIXI.Texture.from(tela);
		} finally { URL.revokeObjectURL(url); }
	})().catch(err => { console.warn(`${SYSTEM_ID} | sigilo ${src}`, err); return null; }));
	return sigilos.get(src);
}

/** Onde o sigilo aparece: acima da cabeça de quem conjura, para não se perder sobre a arte do token. */
const pontoDoSigilo = (token, tamanho) => ({ x: token.center.x, y: token.center.y - Math.max(token.w, token.h) * 0.62 - tamanho * 0.5 });

/** Círculo do JB2A sob quem conjura (só o laço, pelo tempo que a gente escolhe); as formas discente e verdadeira somam anéis maiores girando ao contrário. */
function circuloJB2A(origem, j, p) {
	const base = 1.8 * p.escala;
	const seq = new Sequence();
	const camada = (escala, opacidade, giro) => {
		const e = seq.effect().locally().file(j.circulo).atLocation(origem).scaleToObject(escala).belowTokens().opacity(opacidade).duration(6000).fadeIn(300).fadeOut(500);
		if (giro) e.animateProperty('sprite', 'rotation', { from: 0, to: giro, duration: 6000, ease: 'easeOutCubic' });
		if (j.filtroCirculo) e.filter('ColorMatrix', j.filtroCirculo);
	};
	camada(base, 1, 0);
	if (p.camadas >= 2) camada(base * 1.4, 0.5, -120);
	if (p.camadas >= 3) camada(base * 1.85, 0.3, 90);
	seq.play();
}

// Um único desenho por fase. No modo reduzido ficam os sinais básicos do mapa.
function assinatura(token, p, cor, preparando) {
	if (!completo() || !p.familia || token.destroyed) return;
	const tipo = p.familia;
	const R = Math.max(token.w, token.h) * p.escala * (preparando ? .83 : .65);
	const n = tipo === 'tempo' ? 12 : 15 + p.camadas * 4;
	particulas(n, preparando ? 1230 : 750, (g, ps, t) => {
		if (token.destroyed) return;
		const { x, y } = token.center;
		const u = preparando ? 1 - t : easeOut(t);
		const brilho = Math.sin(Math.PI * t);
		for (const q of ps) {
			const r = R * (.38 + u * (.36 + .65 * q.r));
			const a = q.a + t * (tipo === 'abismo' ? 6 : 1.35);
			let X = x + Math.cos(a) * r, Y = y + Math.sin(a) * r;
			const l = R * (.035 + q.s * .09);
			const tinta = q.i % 4 === 0 ? 0xfff4d8 : cor;
			g.lineStyle(1.2 + q.s, tinta, brilho * .84);
			if (tipo === 'tempo') {
				const h = q.i * Math.PI / 6;
				g.moveTo(x + Math.cos(h) * R, y + Math.sin(h) * R);
				g.lineTo(x + Math.cos(h) * R * .86, y + Math.sin(h) * R * .86);
				if (!q.i) { g.moveTo(x, y); g.lineTo(x + R * .79 * Math.cos(t * 7), y + R * .79 * Math.sin(t * 7)); }
			} else if (tipo === 'raio') {
				g.moveTo(X, Y); g.lineTo(X + l, Y - l); g.lineTo(X + l * .5, Y - l * .9); g.lineTo(X + l * 1.5, Y - l * 2);
			} else if (['fogo','cura','luz','cinza'].includes(tipo)) {
				Y = y + R * (q.r + .45 - 1.95 * t);
				g.moveTo(X, Y - l); g.lineTo(X, Y + l);
				if (tipo === 'cura' || tipo === 'luz') { g.moveTo(X - l, Y); g.lineTo(X + l, Y); }
			} else if (['agua','dreno','carne'].includes(tipo)) {
				g.beginFill(tinta, brilho * .5); g.drawCircle(X, Y + t * t * R * .42, l * .34); g.endFill();
			} else if (tipo === 'rocha' || tipo === 'portal') {
				g.moveTo(X, Y - l); g.lineTo(X + l * .64, Y); g.lineTo(X, Y + l); g.lineTo(X - l * .64, Y); g.lineTo(X, Y - l);
			} else if (tipo === 'corte') {
				g.moveTo(X - l, Y + l); g.lineTo(X + l, Y - l);
			} else {
				const arco = tipo === 'fios' ? .75 : tipo === 'vento' ? .49 : .18;
				g.moveTo(X, Y);
				g.quadraticCurveTo(X - Math.sin(a) * l, Y + Math.cos(a) * l, x + Math.cos(a + arco) * r, y + Math.sin(a + arco) * r);
			}
		}
	});
}

/**
 * Primeira fase, ao conjurar: círculo do elemento no chão, sob quem conjura.
 * Rituais sem rolagem de dano ou cura disparam o impacto logo depois; os outros esperam a rolagem (efeitoDano).
 */
function conjuracao(origem, item, forma, uuids, { semEsperar = false, area = null } = {}) {
	const p = planoDe(item, forma, uuids.length, area);
	const el = p.elemento;
	const cor = COR[el] ?? COR[''];
	const raio = Math.max(origem.w, origem.h);
	tocar('conjurar:' + el, { volume: p.volume, ritual: p.ritual });
	assinatura(origem, p, cor, true);

	const j = JB2A_RITUAL[el];
	if (temJB2A() && completo() && j && jb2aExiste(j.circulo)) circuloJB2A(origem, j, p);
	else for (let i = 0; i < p.camadas; i++) setTimeout(() => anel(origem.center, raio * p.escala * (1 + 0.3 * i), cor, 900 + 150 * i), i * 180);
	if (p.camadas >= 3) setTimeout(() => anel(origem.center, raio * p.escala * 1.6, cor, 1100), 350);
	if (p.tremor) tremer(origem);
	if (area) marcaDaArea(area, cor);

	if (semEsperar || !ritualTemRolagem(item, forma)) setTimeout(() => impactoRitual(origem, item, forma, uuids, area), p.atrasoImpacto);
}

/** Impacto do elemento sobre um token. */
function impactoEm(alvo, p, { escala = 1.6, atraso = 0, som = true } = {}) {
	const el = p.elemento;
	const cor = COR[el] ?? COR[''];
	const raio = Math.max(alvo.w, alvo.h);
	setTimeout(() => {
		if (alvo.destroyed || !ligado()) return;
		assinatura(alvo, p, cor, false);
		if (temJB2A() && completo() && jb2aExiste(JB2A_IMPACTO.ritual)) {
			const seq = new Sequence();
			seq.effect().locally().file(JB2A_IMPACTO.ritual).atLocation(alvo).scaleToObject(escala * p.escala).filter('ColorMatrix', FILTRO_IMPACTO[el] ?? {});
			if (p.nivel >= 2) seq.effect().locally().file(JB2A_IMPACTO.ritual).atLocation(alvo).scaleToObject(escala * p.escala * 1.35).opacity(0.6).delay(160).filter('ColorMatrix', FILTRO_IMPACTO[el] ?? {});
			seq.play();
		} else {
			explosao(alvo.center, raio * p.escala, cor);
			if (p.nivel >= 2) setTimeout(() => explosao(alvo.center, raio * p.escala * 1.35, cor, 800), 160);
		}
		if (p.nivel >= 1) anel(alvo.center, raio * 0.8 * p.escala, cor, 700);
		if (p.tremor) tremer(alvo);
		if (som) tocar(`acerto:${el}`, { ritual: p.ritual, nivel: p.nivel, volume: p.volume });
	}, atraso);
}

/* --- efeitos sob medida --------------------------------------------------- */

/** Vários traços animados juntos: cada um nasce com sementes aleatórias e `passo` desenha todos a cada quadro. */
function particulas(n, ms, passo, semente = () => ({})) {
	const g = new PIXI.Graphics();
	const ps = Array.from({ length: n }, (_, i) => ({ i, a: Math.random() * Math.PI * 2, r: Math.random(), s: Math.random(), ...semente(i) }));
	animar(g, ms, (t) => { g.clear(); passo(g, ps, t); });
}

/** Linha quebrada de A até B, refeita a cada chamada (raio). */
function raio(g, a, b, desvio, cor, largura, alpha) {
	const dx = b.x - a.x, dy = b.y - a.y, n = Math.max(Math.round(Math.hypot(dx, dy) / 28), 3);
	const nx = -dy / Math.hypot(dx, dy || 1e-6), ny = dx / Math.hypot(dx || 1e-6, dy);
	g.lineStyle(largura, cor, alpha);
	g.moveTo(a.x, a.y);
	for (let i = 1; i < n; i++) {
		const k = i / n, d = (Math.random() - 0.5) * 2 * desvio;
		g.lineTo(a.x + dx * k + nx * d, a.y + dy * k + ny * d);
	}
	g.lineTo(b.x, b.y);
}

/** Tela de todos escurece e treme por um instante (Medo pesado). Só no nível completo. */
function telaDoMedo() {
	if (!completo() || document.body.classList.contains('op-medo')) return;
	document.body.classList.add('op-medo');
	setTimeout(() => document.body.classList.remove('op-medo'), 950);
}

/**
 * Cada efeito recebe { origem, alvos, p, cor, area } na hora do impacto. `alvos` são tokens; pode vir vazio.
 * Os que substituem o impacto do elemento tocam o próprio som.
 */
const PROPRIOS = {
	/** Três garras rasgam o alvo e o sangue espirra. */
	descarnar({ alvos, p, cor }) {
		alvos.forEach((a, i) => setTimeout(() => {
			if (a.destroyed) return;
			const R = Math.max(a.w, a.h) * 0.75 * p.escala, c = a.center;
			particulas(3, 520, (g, ps, t) => {
				const e = easeOut(Math.min(t / 0.45, 1)), some = t < 0.5 ? 1 : 1 - (t - 0.5) / 0.5;
				for (const q of ps) {
					const dx = (q.i - 1) * R * 0.42;
					g.lineStyle(7 * some + 1, 0xffffff, 0.9 * some);
					g.moveTo(c.x + dx + R * 0.55, c.y - R); g.lineTo(c.x + dx + R * 0.55 - R * 1.1 * e, c.y - R + R * 2 * e);
					g.lineStyle(3, cor, some);
					g.moveTo(c.x + dx + R * 0.55, c.y - R); g.lineTo(c.x + dx + R * 0.55 - R * 1.1 * e, c.y - R + R * 2 * e);
				}
			});
			setTimeout(() => particulas(22, 900, (g, ps, t) => {
				for (const q of ps) {
					const v = R * (0.6 + q.r * 1.4), x = c.x + Math.cos(q.a) * v * t, y = c.y + Math.sin(q.a) * v * t + R * 1.6 * t * t;
					g.beginFill(cor, 1 - t); g.drawCircle(x, y, (2 + q.s * 4) * (1 - t * 0.5)); g.endFill();
				}
			}), 180);
			tremer(a);
			if (i === 0) tocar('acerto:sangue', { ritual: p.ritual, nivel: p.nivel, volume: p.volume });
			if (i === 0) tocar('corte-acerto', { atraso: 90, volume: 0.35 });
		}, i * 140));
	},

	/** O sangue do alvo corre em gotas até quem conjura, que se fecha num anel de cura. */
	hemofagia({ origem, alvos, p, cor }) {
		const o = origem.center;
		for (const a of alvos) {
			const c = a.center;
			particulas(26, 1300, (g, ps, t) => {
				for (const q of ps) {
					const k = Math.min(Math.max((t - q.r * 0.45) / 0.55, 0), 1);
					if (k <= 0 || k >= 1) continue;
					const e = k * k, arco = Math.sin(k * Math.PI) * (q.s - 0.5) * 120;
					const dx = o.x - c.x, dy = o.y - c.y, L = Math.hypot(dx, dy) || 1;
					g.beginFill(cor, 0.9); g.drawCircle(c.x + dx * e - dy / L * arco, c.y + dy * e + dx / L * arco, 2.5 + q.s * 3.5); g.endFill();
				}
			});
			tremer(a);
		}
		tocar('acerto:sangue', { ritual: p.ritual, nivel: p.nivel, volume: p.volume });
		setTimeout(() => { if (!origem.destroyed) { anel(o, Math.max(origem.w, origem.h) * 0.8 * p.escala, cor, 800); anel(o, Math.max(origem.w, origem.h) * 0.6, COR_CURA, 900); tocar('cura'); } }, 1100);
	},

	/** A espiral da Morte se fecha sobre o alvo e ele solta cinzas. */
	decadencia({ alvos, p, cor }) {
		for (const a of alvos) {
			const c = a.center, R = Math.max(a.w, a.h) * 0.9 * p.escala;
			particulas(1, 1500, (g, ps, t) => {
				const some = t < 0.75 ? 1 : 1 - (t - 0.75) / 0.25, giro = t * Math.PI * 3;
				// Mais claro que o cinza da Morte, que some em mapa escuro.
				g.lineStyle(4, misturar(cor, 0xffffff, 0.5), 0.95 * some);
				for (let i = 0; i <= 90; i++) {
					const k = i / 90, r = R * k * (1.15 - 0.55 * easeOut(t)), ang = giro + k * Math.PI * 5;
					const x = c.x + Math.cos(ang) * r, y = c.y + Math.sin(ang) * r;
					if (i) g.lineTo(x, y); else g.moveTo(x, y);
				}
			});
			setTimeout(() => particulas(28, 1400, (g, ps, t) => {
				for (const q of ps) {
					const x = c.x + (q.r - 0.5) * R * 1.3 + Math.sin(t * 6 + q.a) * 6, y = c.y + R * 0.3 - (0.3 + q.s) * R * 1.3 * t;
					g.beginFill(q.i % 3 ? 0x8a8590 : 0x3a363d, (1 - t) * 0.85); g.drawRect(x, y, 2 + q.s * 3, 2 + q.s * 3); g.endFill();
				}
			}), 400);
		}
		tocar('acerto:morte', { ritual: p.ritual, nivel: p.nivel, volume: p.volume });
	},

	/** Um relógio se desenha em volta de quem conjura, os ponteiros disparam e travam. */
	'distorcao-temporal'({ origem, p, cor }) {
		const c = origem.center, R = Math.max(origem.w, origem.h) * 1.5 * p.escala;
		particulas(1, 2600, (g, ps, t) => {
			const some = t < 0.8 ? Math.min(t / 0.1, 1) : 1 - (t - 0.8) / 0.2;
			// Corre até 60% e trava: o tempo parou.
			const corre = t < 0.6 ? easeOut(t / 0.6) : 1;
			g.lineStyle(3, cor, 0.9 * some); g.drawCircle(c.x, c.y, R);
			g.lineStyle(1, cor, 0.5 * some); g.drawCircle(c.x, c.y, R * 0.82);
			for (let i = 0; i < 12; i++) {
				const ang = (i / 12) * Math.PI * 2;
				g.lineStyle(i % 3 ? 2 : 4, cor, 0.9 * some);
				g.moveTo(c.x + Math.cos(ang) * R * 0.86, c.y + Math.sin(ang) * R * 0.86); g.lineTo(c.x + Math.cos(ang) * R, c.y + Math.sin(ang) * R);
			}
			const h = -Math.PI / 2 + corre * Math.PI * 9, m = -Math.PI / 2 + corre * Math.PI * 2.6;
			g.lineStyle(3, 0xffffff, some); g.moveTo(c.x, c.y); g.lineTo(c.x + Math.cos(h) * R * 0.74, c.y + Math.sin(h) * R * 0.74);
			g.lineStyle(5, 0xffffff, some); g.moveTo(c.x, c.y); g.lineTo(c.x + Math.cos(m) * R * 0.48, c.y + Math.sin(m) * R * 0.48);
			if (t >= 0.6) { g.lineStyle(2, 0xffffff, (1 - (t - 0.6) / 0.4) * 0.8); g.drawCircle(c.x, c.y, R * (1 + (t - 0.6) * 0.5)); }
		});
		tocar('acerto:morte', { ritual: p.ritual, nivel: p.nivel, atraso: 1500, volume: p.volume });
	},

	/** Arcos elétricos correm pelo alvo e saltam faíscas (soma ao raio do elemento). */
	eletrocussao({ alvos, p, cor }) {
		// Espera o raio do elemento chegar ao alvo.
		for (const a of alvos) setTimeout(() => {
			if (a.destroyed) return;
			const c = a.center, R = Math.max(a.w, a.h) * 0.62 * p.escala;
			particulas(5, 1000, (g, ps, t) => {
				const some = 1 - t;
				for (const q of ps) {
					if (Math.random() < 0.35) continue;
					const a1 = q.a + t * 3, a2 = a1 + 1.4 + q.s * 2;
					const de = { x: c.x + Math.cos(a1) * R, y: c.y + Math.sin(a1) * R }, ate = { x: c.x + Math.cos(a2) * R, y: c.y + Math.sin(a2) * R };
					raio(g, de, ate, R * 0.35, cor, 4, 0.5 * some);
					raio(g, de, ate, R * 0.35, 0xffffff, 1.5, some);
				}
			});
			particulas(14, 700, (g, ps, t) => {
				for (const q of ps) { const d = R * (0.9 + q.r * 1.6 * easeOut(t)); g.beginFill(0xffffff, 1 - t); g.drawCircle(c.x + Math.cos(q.a) * d, c.y + Math.sin(q.a) * d, 1.5 + q.s * 2); g.endFill(); }
			});
		}, 600);
	},

	/** Quem conjura vira uma coluna de luz que se fecha num risco e some. */
	teletransporte({ origem, alvos, p, cor }) {
		const coluna = (c, R, atraso) => setTimeout(() => particulas(10, 900, (g, ps, t) => {
			const larg = R * (1 - easeOut(Math.min(t / 0.55, 1))) + 2, alt = R * (1 + 6 * easeOut(t)), some = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
			g.beginFill(cor, 0.35 * some); g.drawRect(c.x - larg, c.y - alt, larg * 2, alt + R * 0.5); g.endFill();
			g.beginFill(0xffffff, 0.85 * some); g.drawRect(c.x - larg * 0.35, c.y - alt, larg * 0.7, alt + R * 0.5); g.endFill();
			for (const q of ps) {
				if (Math.random() < 0.5) continue;
				const y = c.y - alt * q.r, w = R * (0.4 + q.s);
				g.beginFill(cor, 0.7 * some); g.drawRect(c.x - w + (Math.random() - 0.5) * R * 0.8, y, w * 2, 3); g.endFill();
			}
		}), atraso);
		const R = Math.max(origem.w, origem.h) * 0.6 * p.escala;
		coluna(origem.center, R, 0);
		// Quem vai junto (alvos marcados) some logo depois.
		alvos.filter(a => a !== origem).forEach((a, i) => coluna(a.center, Math.max(a.w, a.h) * 0.6, 120 + i * 90));
		tremer(origem);
		tocar('acerto:energia', { ritual: p.ritual, nivel: p.nivel, volume: p.volume });
	},

	/** Fios dourados se cruzam e formam uma trama cintilante sobre o alvo (ou diante de quem conjura). */
	'tecer-ilusao'({ origem, alvos, p, cor, area }) {
		const pontos = alvos.length ? alvos.map(a => ({ c: a.center, R: Math.max(a.w, a.h) })) : [{ c: area ? { x: area.x, y: area.y } : { x: origem.center.x + origem.w * 1.6, y: origem.center.y }, R: Math.max(origem.w, origem.h) * 1.2 }];
		for (const { c, R } of pontos) {
			const L = R * 1.1 * p.escala;
			particulas(9, 2200, (g, ps, t) => {
				const abre = easeOut(Math.min(t / 0.5, 1)), some = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
				for (const q of ps) {
					const horizontal = q.i % 2 === 0, base = ((q.i / 9) - 0.5) * 2 * L;
					g.lineStyle(1.5 + q.s, q.i % 3 ? cor : 0xffffff, (0.35 + 0.55 * Math.abs(Math.sin(t * 9 + q.a))) * some);
					for (let k = 0; k <= 24 * abre; k++) {
						const u = (k / 24 - 0.5) * 2 * L, onda = Math.sin(k * 0.7 + q.a + t * 5) * L * 0.09;
						const x = horizontal ? c.x + u : c.x + base + onda, y = horizontal ? c.y + base + onda : c.y + u;
						if (k) g.lineTo(x, y); else g.moveTo(x, y);
					}
				}
			});
		}
		tocar('acerto:conhecimento', { ritual: p.ritual, nivel: p.nivel, volume: p.volume });
	},

	/** Uma linha dourada varre o alvo de cima a baixo e o que fica atrás dela é apagado. */
	inexistir({ alvos, p, cor }) {
		for (const a of alvos) {
			const c = a.center, R = Math.max(a.w, a.h) * 0.62 * p.escala;
			particulas(16, 1900, (g, ps, t) => {
				const desce = easeOut(Math.min(t / 0.6, 1)), y = c.y - R + R * 2 * desce, some = t < 0.75 ? 1 : 1 - (t - 0.75) / 0.25;
				g.beginFill(0x0b0a0c, 0.82 * some); g.drawRect(c.x - R, c.y - R, R * 2, R * 2 * desce); g.endFill();
				g.lineStyle(2, cor, 0.8 * some); g.drawRect(c.x - R, c.y - R, R * 2, R * 2);
				if (t < 0.6) { g.lineStyle(4, 0xffffff, 1); g.moveTo(c.x - R * 1.25, y); g.lineTo(c.x + R * 1.25, y); g.lineStyle(10, cor, 0.35); g.moveTo(c.x - R * 1.25, y); g.lineTo(c.x + R * 1.25, y); }
				for (const q of ps) {
					const k = Math.min(Math.max((desce - q.r) * 3, 0), 1);
					if (k <= 0 || k >= 1) continue;
					g.beginFill(cor, 1 - k); g.drawRect(c.x - R + q.s * R * 2, c.y - R + q.r * R * 2 - k * R * 0.8, 3, 3); g.endFill();
				}
			});
		}
		tocar('acerto:conhecimento', { ritual: p.ritual, nivel: p.nivel, volume: p.volume });
	},

	/** Névoa pálida toma a área e fica um tempo. */
	cineraria({ origem, p, cor, area }) {
		const c = area ? { x: area.x, y: area.y } : origem.center, R = area?.tamanho ?? Math.max(origem.w, origem.h) * 3;
		particulas(34, 3600, (g, ps, t) => {
			const vida = Math.sin(Math.min(t / 0.25, 1) * Math.PI / 2) * (t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3);
			for (const q of ps) {
				const d = R * Math.sqrt(q.r) * 0.85, ang = q.a + t * (q.s - 0.5) * 1.6;
				g.beginFill(q.i % 4 ? cor : 0x9a9aa2, 0.07 * vida); g.drawCircle(c.x + Math.cos(ang) * d, c.y + Math.sin(ang) * d, R * (0.22 + q.s * 0.25));
				g.endFill();
			}
			g.lineStyle(2, cor, 0.35 * vida); g.drawCircle(c.x, c.y, R);
		});
		tocar('acerto:medo', { ritual: p.ritual, nivel: p.nivel, volume: p.volume * 0.7 });
	},

	/** Uma onda escura sai de quem conjura, a tela de todos escurece e quem está dentro estremece. */
	'presenca-do-medo'({ origem, alvos, p, cor, area }) {
		const c = origem.center, R = area?.tamanho ?? Math.max(origem.w, origem.h) * 5;
		particulas(18, 1700, (g, ps, t) => {
			const e = easeOut(t);
			g.beginFill(0x050406, 0.55 * (1 - t)); g.drawCircle(c.x, c.y, R * e); g.endFill();
			for (let i = 0; i < 3; i++) { const k = Math.max(e - i * 0.14, 0); g.lineStyle(Math.max(5 * (1 - t), 1), cor, (1 - t) * (0.9 - i * 0.25)); g.drawCircle(c.x, c.y, R * k); }
			for (const q of ps) {
				const d0 = R * e * 0.55, d1 = R * e * (0.7 + q.s * 0.3);
				g.lineStyle(2, cor, (1 - t) * 0.5); g.moveTo(c.x + Math.cos(q.a) * d0, c.y + Math.sin(q.a) * d0); g.lineTo(c.x + Math.cos(q.a + (q.r - 0.5) * 0.3) * d1, c.y + Math.sin(q.a + (q.r - 0.5) * 0.3) * d1);
			}
		});
		alvos.forEach((a, i) => setTimeout(() => { if (!a.destroyed) { tremer(a); anel(a.center, Math.max(a.w, a.h) * 0.7, cor, 600); } }, 250 + i * 80));
		tocar('acerto:medo', { ritual: p.ritual, nivel: p.nivel, volume: p.volume });
		tocar('coracao', { atraso: 350, volume: 0.6 });
	}
};

/**
 * Segunda fase: o efeito chega aos alvos, no formato do ritual.
 * Área toma a forma no mapa; pessoal fica em quem conjura; toque nasce no alvo; à distância vai um projétil;
 * sem alvo marcado, só uma onda.
 */
function impactoRitual(origem, item, forma, uuids, area = null) {
	if (origem.destroyed || !ligado()) return;
	const alvos = uuids.map(tokenDoAlvo).filter(Boolean);
	const p = planoDe(item, forma, alvos.length, area);
	const el = p.elemento;
	const cor = COR[el] ?? COR[''];
	const raio = Math.max(origem.w, origem.h);
	if (p.tela) telaDoMedo();
	if (p.proprio && PROPRIOS[p.proprio]) {
		// Efeito sob medida. Ritual pessoal sem alvo marcado acontece em quem conjura.
		PROPRIOS[p.proprio]({ origem, alvos: !alvos.length && p.formato === 'pessoal' ? [origem] : alvos, p, cor, area });
		if (p.substitui) return;
	}
	if (p.formato === 'area') {
		explosaoDeArea(area, cor, p);
		tocar(`acerto:${el}`, { ritual: p.ritual, nivel: p.nivel, volume: p.volume });
		// Quem está dentro leva um impacto menor, em sequência, sem repetir o som.
		alvos.forEach((a, i) => impactoEm(a, p, { escala: 1.2, atraso: 180 + i * 90, som: false }));
		return;
	}
	if (p.formato === 'pessoal') { impactoEm(origem, p, { escala: 1.4 }); return; }
	if (p.formato === 'pulso') { tocar('acerto:' + el, { ritual: p.ritual, nivel: p.nivel, volume: p.volume }); anel(origem.center, raio * 1.3 * p.escala, cor, 700); return; }
	const j = JB2A_RITUAL[el];
	const comJB2A = temJB2A() && completo() && j && jb2aExiste(j.projetil);
	alvos.forEach((a, i) => {
		const atraso = i * 120;
		if (p.formato === 'toque') { impactoEm(a, p, { atraso, som: i === 0 }); return; }
		for (let n = 0; n < p.projeteis; n++) {
			const saida = atraso + n * 150;
			if (comJB2A) {
				const seq = new Sequence();
				if (saida) seq.wait(saida);
				seq.effect().locally().file(j.projetil).atLocation(origem).stretchTo(a).filter('ColorMatrix', j.filtro);
				seq.play();
			} else setTimeout(() => { if (!origem.destroyed && !a.destroyed) feixe(origem.center, a.center, cor, 520); }, saida);
		}
		impactoEm(a, p, { som: i === 0, atraso: atraso + (comJB2A ? 550 : 330) });
	});
}

/** Cartão de ritual criado: primeira fase. */
function efeitoRitual(message, r) {
	const origem = tokenDoFalante(message);
	if (!origem) return;
	conjuracao(origem, origem.actor?.items.get(r.itemId), r.forma, r.alvos ?? [], { area: r.area ?? null });
}

/** O mestre repete o efeito de um cartão de ritual: toca aqui e avisa os outros clientes pelo socket do sistema. */
export function repetirEfeito(message) {
	const r = message?.flags?.[SYSTEM_ID]?.ritual;
	if (!r || !game.user.isGM) return;
	game.socket.emit(`system.${SYSTEM_ID}`, { acao: 'repetirEfeito', id: message.id });
	if (ligado()) efeitoRitual(message, r);
}

/* --- rituais ativos: marca no mapa ---------------------------------------- */

let auras = [], gAura = null;
const ritualAtivo = (e) => !e.disabled && e.flags?.[SYSTEM_ID]?.ritualAtivo;
/**
 * Refaz a lista de marcas a partir dos efeitos de ritual ativo (automation/ritual-ativo.mjs):
 * traços em volta de cada token cujo ator tem o efeito, e o contorno das áreas mantidas por quem conjurou.
 */
function recalcularAuras() {
	auras = [];
	if (!canvas?.ready) return;
	const o = { cenaId: canvas.scene?.id, gm: game.user.isGM };
	const porToken = new Map();
	for (const tk of canvas.tokens.placeables) {
		for (const e of tk.actor?.effects ?? []) {
			const ra = ritualAtivo(e), a = auraDoEfeito(ra, o);
			if (a?.token) porToken.set(`${tk.id}:${ra.card}`, { tokens: [tk.id], cor: COR[ra.elemento] ?? COR[''] });
		}
	}
	// A área vale mesmo sem o token de quem conjurou no mapa; cada efeito desenha uma vez só.
	const atores = new Set(game.actors);
	for (const tk of canvas.tokens.placeables) if (tk.actor) atores.add(tk.actor);
	const areas = new Map();
	for (const ator of atores) for (const e of ator.effects) {
		const ra = ritualAtivo(e), a = auraDoEfeito(ra, o);
		if (a?.area) areas.set(e.uuid, { area: a.area, cor: COR[ra.elemento] ?? COR[''] });
	}
	auras = [...porToken.values(), ...areas.values()];
}

/** A cada quadro: contorno suave na área, ou traços girando em volta de cada token marcado. */
function desenharAuras() {
	if (!canvas?.ready) return;
	if (!auras.length || !ligado()) { if (gAura && !gAura.destroyed) gAura.clear(); return; }
	if (!gAura || gAura.destroyed || gAura.parent !== canvas.interface) { gAura = new PIXI.Graphics(); canvas.interface.addChildAt(gAura, 0); }
	const t = performance.now() / 1000, vivo = completo();
	const pulso = vivo ? 0.5 + 0.5 * Math.sin(t * 1.6) : 0.6;
	gAura.clear();
	for (const a of auras) {
		if (a.area) {
			gAura.lineStyle(2, a.cor, 0.25 + 0.25 * pulso);
			gAura.beginFill(a.cor, 0.04 + 0.03 * pulso);
			tracarArea(gAura, a.area);
			gAura.endFill();
			continue;
		}
		for (const id of a.tokens) {
			const tk = canvas.tokens.get(id);
			if (!tk?.visible) continue;
			const c = tk.center, R = Math.max(tk.w, tk.h) * 0.76, giro = vivo ? t * 0.6 : 0;
			gAura.lineStyle(3, a.cor, 0.45 + 0.35 * pulso);
			for (let i = 0; i < 6; i++) {
				const a0 = giro + i * Math.PI / 3;
				gAura.moveTo(c.x + Math.cos(a0) * R, c.y + Math.sin(a0) * R);
				gAura.arc(c.x, c.y, R, a0, a0 + 0.55);
			}
		}
	}
}

function registrarAuras() {
	for (const h of ['createActiveEffect', 'updateActiveEffect', 'deleteActiveEffect', 'createToken', 'deleteToken', 'canvasReady']) Hooks.on(h, recalcularAuras);
	Hooks.on('canvasReady', () => { canvas.app.ticker.remove(desenharAuras); canvas.app.ticker.add(desenharAuras); });
	if (canvas?.ready) { recalcularAuras(); canvas.app.ticker.add(desenharAuras); }
}

/** Onda que se fecha sobre o token, com rachaduras: o ritual se desfazendo. */
function implosao(c, raio, cor, ms = 800) {
	const g = new PIXI.Graphics();
	g.position.set(c.x, c.y);
	const rachas = Array.from({ length: 7 }, (_, i) => ({ a: (i / 7) * Math.PI * 2 + Math.random() * 0.6, l: 0.5 + Math.random() * 0.5, q: (Math.random() - 0.5) * 0.5 }));
	animar(g, ms, (t) => {
		const e = easeOut(t);
		const pisca = Math.random() < 0.25 ? 0.35 : 1;
		g.clear();
		g.lineStyle(Math.max(5 * t, 1), misturar(cor, 0xffffff, t), (0.3 + 0.7 * t) * (t < 0.85 ? 1 : (1 - t) / 0.15) * pisca);
		g.drawCircle(0, 0, raio * (1.7 - 1.3 * e));
		g.lineStyle(2, 0xffffff, (1 - t) * 0.85 * pisca);
		for (const r of rachas) {
			const d0 = raio * 0.25, d1 = raio * (0.25 + r.l * (1 - e * 0.6));
			const meio = (d0 + d1) / 2;
			g.moveTo(Math.cos(r.a) * d0, Math.sin(r.a) * d0);
			g.lineTo(Math.cos(r.a + r.q) * meio, Math.sin(r.a + r.q) * meio);
			g.lineTo(Math.cos(r.a) * d1, Math.sin(r.a) * d1);
		}
	});
}

/** O sigilo do ritual falhando: pisca, racha ao meio e as duas metades caem, perdendo a cor. */
function sigiloQuebrando(centro, tamanho, textura, cor, ms = 1300) {
	const c = new PIXI.Container();
	c.position.set(centro.x, centro.y);
	const fundo = new PIXI.Graphics();
	c.addChild(fundo);
	const metades = [-1, 1].map((lado) => {
		const m = new PIXI.Container(), s = new PIXI.Sprite(textura), recorte = new PIXI.Graphics();
		s.anchor.set(0.5);
		s.scale.set(tamanho / textura.width);
		recorte.beginFill(0xffffff);
		recorte.drawRect(lado < 0 ? -tamanho : 0, -tamanho, tamanho, tamanho * 2);
		recorte.endFill();
		s.mask = recorte;
		m.addChild(s, recorte);
		c.addChild(m);
		return { m, s, lado };
	});
	animar(c, ms, (t) => {
		// 0–30%: inteiro, tremendo e piscando; depois racha e cai.
		const cai = t < 0.3 ? 0 : easeOut((t - 0.3) / 0.7);
		const treme = completo() && t < 0.3 ? 8 : 0;
		const some = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
		fundo.clear();
		fundo.beginFill(0x0b0a0c, 0.55 * some);
		fundo.lineStyle(2, misturar(cor, 0xffffff, cai), 0.7 * some);
		fundo.drawCircle(0, 0, tamanho * 0.62);
		fundo.endFill();
		for (const { m, s, lado } of metades) {
			m.position.set(lado * cai * tamanho * 0.16 + (Math.random() - 0.5) * treme, cai * cai * tamanho * 0.35 + (Math.random() - 0.5) * treme);
			m.rotation = lado * cai * 0.3;
			s.tint = misturar(cor, 0xd8d8d8, Math.min(t * 1.6, 1));
			s.alpha = some * (t < 0.3 && Math.random() < 0.35 ? 0.35 : 1);
		}
	});
}

/**
 * Custo do Paranormal resolvido. Passou: um anel discreto do elemento. Falhou: o ritual se desfaz sobre
 * quem conjurou; se levou Sanidade permanente, com mais força.
 */
function efeitoCusto(card, r, item = null) {
	const origem = tokenDoFalante(card);
	if (!origem || !r || r.medo) return;
	item ??= origem.actor?.items.get(card.flags?.[SYSTEM_ID]?.ritual?.itemId);
	const el = item?.system.elemento ?? '';
	const cor = COR[el] ?? COR[''];
	const raio = Math.max(origem.w, origem.h);
	if (r.ok) { anel(origem.center, raio * 0.6, cor, 500); return; }
	implosao(origem.center, raio, cor);
	if (r.permanente) setTimeout(() => { if (!origem.destroyed) implosao(origem.center, raio * 1.5, 0xffffff, 900); }, 260);
	tremer(origem);
	tocar('acerto:medo', { volume: r.permanente ? 0.9 : 0.6 });
	if (r.permanente) tocar('coracao', { atraso: 300, volume: 0.7 });
	texturaDoSigilo(item).then(tx => { if (tx && ligado() && !origem.destroyed) { const tam = raio * 0.8; sigiloQuebrando(pontoDoSigilo(origem, tam), tam, tx, cor); } });
}

/**
 * Teste pelo console (game.system.api.testarRitual): toca o efeito de um ritual no token selecionado,
 * nos alvos marcados com T (ou na área que você posicionar), sem gastar nada e só na sua tela.
 * Sem nome, lista os rituais do token. Opções: forma (normal, discente, verdadeiro) e falha (true ou 'permanente').
 */
export async function testarRitual(nome, { forma = 'normal', falha = false } = {}) {
	const origem = canvas.tokens?.controlled[0];
	if (!origem) return ui.notifications.warn('Selecione o token de quem conjura.');
	if (!ligado()) return ui.notifications.warn('Os efeitos visuais estão desligados neste computador.');
	const limpo = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
	const alvo = limpo(nome);
	const bate = (i) => i.type === 'ritual' && (limpo(i.name) === alvo || i.system?.fonte?.id === alvo);
	if (!alvo) {
		const nomes = origem.actor?.items.filter(i => i.type === 'ritual').map(i => i.name) ?? [];
		console.log(`${SYSTEM_ID} | rituais de ${origem.name}:`, nomes);
		return nomes;
	}
	let item = origem.actor?.items.find(bate) ?? game.items.find(bate);
	for (const pack of game.packs) {
		if (item) break;
		if (pack.documentName !== 'Item') continue;
		const e = pack.index.find(x => x.type === 'ritual' && limpo(x.name) === alvo);
		if (e) item = await pack.getDocument(e._id);
	}
	if (!item) return ui.notifications.warn(`Não achei o ritual "${nome}".`);
	let uuids = [...game.user.targets].map(t => t.document.uuid), area = null;
	const def = areaDoRitual(item);
	if (def) {
		const centrada = item.system.alcance.chave === 'pessoal';
		area = await escolherArea(origem, def, { cor: COR[item.system.elemento] ?? COR[''], centrada });
		if (!area) return null;
		uuids = alvosNaArea(area, origem, { incluirOrigem: !centrada }).map(t => t.document.uuid);
	}
	conjuracao(origem, item, forma, uuids, { semEsperar: true, area });
	// falha: true mostra também o Custo do Paranormal falhando; 'permanente', a falha por 5 ou mais.
	if (falha) setTimeout(() => efeitoCusto({ speaker: { scene: canvas.scene.id, token: origem.id } }, { ok: false, permanente: falha === 'permanente' ? 1 : 0 }, item), 2200);
	return planoDe(item, forma, uuids.length, area);
}

/** Um ritual de cada elemento, um depois do outro, na forma pedida. Para comparar as cinco identidades. */
export async function galeriaRituais(forma = 'normal') {
	const amostra = ['Descarnar', 'Decadência', 'Enfeitiçar', 'Eletrocussão', 'Cinerária'];
	for (const [i, nome] of amostra.entries()) setTimeout(() => testarRitual(nome, { forma }), i * 3200);
	return amostra;
}

/* --- reações ------------------------------------------------------------ */

/** Dano rolado a partir de um cartão: ritual dispara o impacto (segunda fase); arma mostra o impacto nos atingidos. */
function efeitoDano(message, d, cardId) {
	const card = game.messages.get(cardId);
	// Cartão que este usuário não vê (conjuração em segredo): o dano dele também não mostra efeito aqui.
	if (!card?.visible) return;
	const origem = tokenDoFalante(card);
	const f = card.flags?.[SYSTEM_ID] ?? {};
	if (f.ritual && origem) {
		const item = origem.actor?.items.get(f.ritual.itemId);
		if (d.tipo === 'cura') {
			const p = planoDe(item, f.ritual.forma, 0);
			tocar('acerto:' + p.elemento, { ritual: p.ritual, nivel: p.nivel, volume: p.volume });
			for (const a of (d.alvos ?? []).map(tokenDoAlvo).filter(Boolean)) anel(a.center, Math.max(a.w, a.h) * 0.7 * p.escala, COR_CURA, 800);
			return;
		}
		impactoRitual(origem, item, f.ritual.forma, d.alvos ?? [], f.ritual.area ?? null);
		return;
	}
	if (f.arma) {
		const alvos = (d.alvos ?? []).map(tokenDoAlvo).filter(Boolean);
		const arma = origem?.actor?.items.get(f.arma.itemId);
		if (alvos.length) tocar(somDoAcerto(arma, d.tipo));
		for (const a of alvos) {
			if (temJB2A() && completo() && jb2aExiste(JB2A_IMPACTO.arma)) new Sequence().effect().locally().file(JB2A_IMPACTO.arma).atLocation(a).scaleToObject(1.3).play();
			else explosao(a.center, Math.max(a.w, a.h) * 0.8, 0xffb347, 500);
		}
	}
}

function efeitoAtaque(message, at) {
	const origem = tokenDoFalante(message);
	if (!origem) return;
	const arma = origem.actor?.items.get(at.itemId);
	const total = at.total ?? message.rolls?.[0]?.total ?? 0;
	const tipo = arma?.system.tipo ?? 'corpo a corpo';
	tocar(arma ? somDaArma(arma) : 'golpe');
	const primeiro = at.alvos?.[0] ? tokenDoAlvo(at.alvos[0]) : null;
	if (tipo === 'fogo' && primeiro && temJB2A() && completo() && jb2aExiste(JB2A_CLARAO)) {
		new Sequence().effect().locally().file(JB2A_CLARAO).atLocation(origem).rotateTowards(primeiro).scaleToObject(1.2).play();
	}
	for (const uuid of at.alvos ?? []) {
		const alvo = tokenDoAlvo(uuid);
		if (!alvo) continue;
		const def = alvo.actor?.system.defesaTotal ?? alvo.actor?.system.defesa ?? 0;
		const acertou = total >= def;
		const k = tipo === 'corpo a corpo' ? JB2A_ATAQUE.corpo : JB2A_ATAQUE[tipo] ?? JB2A_ATAQUE.fogo;
		if (temJB2A() && completo() && jb2aExiste(k)) {
			new Sequence().effect().locally().file(k).atLocation(origem).stretchTo(alvo).missed(!acertou).play();
		} else if (tipo === 'corpo a corpo') corte(alvo.center, Math.max(alvo.w, alvo.h), acertou ? 0xffffff : 0x777777);
		else feixe(origem.center, acertou ? alvo.center : { x: alvo.center.x + alvo.w * 0.8, y: alvo.center.y - alvo.h * 0.6 }, acertou ? 0xffc36b : 0x8a8a8a, 380);
		if (!acertou) { setTimeout(() => texto(alvo, 'Errou', 0xbdbdbd), 300); tocar('errou', { atraso: 250 }); }
	}
}

function efeitoPoder(message, p) {
	const origem = tokenDoFalante(message);
	if (origem) assinatura(origem, { familia: ASSINATURAS[p.elemento] ?? 'luz', escala: .85, camadas: 1 }, COR[p.elemento] ?? 0xe8e2d6, false);
	if (origem) anel(origem.center, Math.max(origem.w, origem.h) * 0.8, COR[p.elemento] ?? 0xe8e2d6, 700);
	tocar('poder');
}

/** Antes de salvar: guarda quanto cada recurso mudou (vai junto para todos os clientes). */
function registrarDiferencas() {
	Hooks.on('preUpdateActor', (actor, changes, options) => {
		const s = actor.system;
		const delta = {};
		const ler = (path, atual) => {
			const novo = foundry.utils.getProperty(changes, path);
			if (novo !== undefined && Number(novo) !== Number(atual)) return Number(novo) - Number(atual);
			return 0;
		};
		if (actor.type === 'ameaca') delta.pv = ler('system.pv.valor', s.pv.valor);
		else {
			delta.pv = ler('system.recursos.pv.valor', s.recursos.pv.valor) + ler('system.recursos.pv.temp', s.recursos.pv.temp);
			delta.san = ler('system.recursos.san.valor', s.recursos.san.valor);
			delta.pd = ler('system.recursos.pd.valor', s.recursos.pd.valor);
		}
		if (Object.values(delta).some(Boolean)) options.opFx = delta;
	});
	Hooks.on('updateActor', (actor, changes, options) => {
		const d = options.opFx;
		// opSegredo: gasto de uma conjuração em segredo do mestre; os números não sobem na tela dos jogadores.
		if (d && !(options.opSegredo && !game.user.isGM)) mostrarDiferencas(actor, d, options);
		if (actor === game.user.character) atualizarTelaSanidade();
	});
}

function mostrarDiferencas(actor, d, options = {}) {
	if (!ativo()) return;
	const esconder = actor.type === 'ameaca' && !game.user.isGM && worldRules().automacao?.ocultarDanoAmeacas;
	for (const token of actor.getActiveTokens(true)) {
		if (token.document.hidden && !game.user.isGM) continue;
		let atraso = 0;
		const mostra = (txt, cor) => { setTimeout(() => texto(token, txt, cor), atraso); atraso += 260; };
		if (d.pv < 0) { mostra(esconder ? '−?' : `${d.pv}`.replace('-', '−'), COR_DANO); tremer(token); if (!options.opSemSom) tocar('impacto'); }
		if (d.pv > 0) {
			tocar('cura');
			mostra(esconder ? '+?' : `+${d.pv}`, COR_CURA);
			if (ligado()) assinatura(token, { familia: 'cura', escala: .8, camadas: 1 }, COR_CURA, false);
			if (ligado() && temJB2A() && completo() && jb2aExiste(JB2A_CURA)) new Sequence().effect().locally().file(JB2A_CURA).atLocation(token).scaleToObject(1.4).play();
		}
		if (d.san) mostra(`${d.san > 0 ? '+' : '−'}${Math.abs(d.san)} SAN`, COR_SAN);
		if (d.pd) mostra(`${d.pd > 0 ? '+' : '−'}${Math.abs(d.pd)} PD`, COR_PE);
	}
}

/* --- condições no token -------------------------------------------------- */

const TOM = { morrendo: { cor: 0xff2a2a, pulso: 1.4 }, sangrando: { cor: 0xff6b6b, pulso: 0 }, emChamas: { cor: 0xffa040, pulso: 6 }, enlouquecendo: { cor: 0xb27cff, pulso: 0.9 }, petrificado: { cor: 0x9a9a9a, pulso: 0 } };
const ORDEM_TOM = ['morrendo', 'emChamas', 'enlouquecendo', 'sangrando', 'petrificado'];

function misturar(c1, c2, t) {
	const r = ((c1 >> 16) & 255) + ((((c2 >> 16) & 255) - ((c1 >> 16) & 255)) * t);
	const g = ((c1 >> 8) & 255) + ((((c2 >> 8) & 255) - ((c1 >> 8) & 255)) * t);
	const b = (c1 & 255) + (((c2 & 255) - (c1 & 255)) * t);
	return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
}

function registrarTons() {
	const tingidos = new Set();
	canvas.app?.ticker.add(() => {
		if (!canvas.ready) return;
		const agora = performance.now() / 1000;
		const vivos = new Set();
		if (nivel() !== 'desligado') {
			for (const token of canvas.tokens.placeables) {
				const st = token.actor?.statuses;
				const id = st && ORDEM_TOM.find(k => st.has(k));
				if (!id || !token.mesh) continue;
				const { cor, pulso } = TOM[id];
				const t = completo() && pulso ? 0.25 + 0.3 * (0.5 + 0.5 * Math.sin(agora * pulso * Math.PI)) : 0.35;
				token.mesh.tint = misturar(0xffffff, cor, t);
				vivos.add(token);
			}
		}
		for (const token of tingidos) if (!vivos.has(token) && token.mesh && !token.destroyed) token.mesh.tint = Number(token.document.texture.tint ?? 0xffffff);
		tingidos.clear();
		for (const t of vivos) tingidos.add(t);
	});
}

/* --- tela do jogador com Sanidade baixa --------------------------------- */

let estadoSan = null;
export function atualizarTelaSanidade() {
	const a = game.user.character;
	document.body.classList.remove('op-san-baixa', 'op-san-zero', 'op-fx-reduzido');
	if (!a || game.user.isGM || a.type !== 'agente' || a.system.semSanidade || nivel() === 'desligado') return atualizarAlucinacoes(null);
	const san = a.system.recursos.san;
	if (!san.max) return atualizarAlucinacoes(null);
	if (!completo()) document.body.classList.add('op-fx-reduzido');
	let estado = '';
	if (san.valor <= 0) estado = 'op-san-zero';
	else if (san.valor <= Math.floor(san.max / 4)) estado = 'op-san-baixa';
	if (estado) document.body.classList.add(estado);
	// Som só ao entrar no estado (não ao abrir o mundo já nele).
	if (estadoSan !== null && estado && estado !== estadoSan) {
		if (estado === 'op-san-zero') { tocar('san-zero', { volume: 0.9 }); abafarAudio(3000); }
		else tocar('coracao');
	}
	estadoSan = estado;
	atualizarAlucinacoes(estado === 'op-san-zero' ? 'zero' : estado === 'op-san-baixa' ? 'baixa' : null, completo());
}

function montarCamadaSanidade() {
	if (document.getElementById('op-san-veu')) return;
	const veu = document.createElement('div');
	veu.id = 'op-san-veu';
	veu.setAttribute('aria-hidden', 'true');
	document.body.append(veu);
}

/* --- registro ------------------------------------------------------------ */

/**
 * Com o Dice So Nice, espera os dados 3D pararem antes do efeito (e do som).
 * Se a rolagem não for animada neste computador (cega, desligada, mensagem sem dados), segue logo;
 * o limite de 10 s evita esperar para sempre se o Dice So Nice não avisar.
 */
function esperarDados(message) {
	if (!message.rolls?.length || !game.dice3d?.waitFor3DAnimationByMessageID) return Promise.resolve();
	return Promise.race([
		game.dice3d.waitFor3DAnimationByMessageID(message.id).catch(() => null),
		new Promise(r => setTimeout(r, 10000))
	]);
}

export function registrarEfeitos() {
	Hooks.on('createChatMessage', async (message) => {
		// Mensagem que este usuário não vê (conjuração em segredo do mestre) não toca efeito aqui.
		if (!ligado() || !message.visible) return;
		const f = message.flags?.[SYSTEM_ID];
		if (!f || !(f.dano || f.ritual || f.ataque || f.poder || f.custoDe)) return;
		await esperarDados(message);
		try {
			if (f.custoDe) {
				// Custo do Paranormal rolado numa mensagem própria (sem mestre conectado para gravar no cartão).
				const card = game.messages.get(f.custoDe), total = message.rolls?.[0]?.total, dt = f.custoInfo?.dt;
				if (card?.visible && total != null && dt != null) efeitoCusto(card, { ok: total >= dt, permanente: total < dt && !f.custoInfo.semSan && dt - total >= 5 ? 1 : 0 });
			}
			else if (f.danoDe && f.dano) efeitoDano(message, f.dano, f.danoDe);
			else if (f.ritual) efeitoRitual(message, f.ritual);
			else if (f.ataque) efeitoAtaque(message, f.ataque);
			else if (f.poder) efeitoPoder(message, f.poder);
		} catch (err) { console.warn(`${SYSTEM_ID} | efeito visual`, err); }
	});
	// Resultado gravado no cartão (rolagem no próprio cartão): efeito na hora, os dados 3D já pararam.
	Hooks.on('updateChatMessage', (message, changes) => {
		if (!ligado() || !message.visible) return;
		const novo = changes?.flags?.[SYSTEM_ID]?.resultados;
		if (!novo) return;
		try {
			if (novo.custo) efeitoCusto(message, novo.custo);
			if (novo.ataque) efeitoAtaque(message, novo.ataque);
			for (const d of Object.values(novo.danos ?? {})) if (d?.total != null) efeitoDano(message, d, message.id);
		} catch (err) { console.warn(`${SYSTEM_ID} | efeito visual`, err); }
	});
	registrarDiferencas();
	registrarAuras();
	Hooks.once('ready', () => game.socket.on(`system.${SYSTEM_ID}`, (msg) => {
		if (msg?.acao !== 'repetirEfeito' || !ligado()) return;
		const m = game.messages.get(msg.id), r = m?.flags?.[SYSTEM_ID]?.ritual;
		if (r && m.visible) { try { efeitoRitual(m, r); } catch (err) { console.warn(`${SYSTEM_ID} | efeito visual`, err); } }
	}));
	Hooks.once('canvasReady', registrarTons);
	Hooks.once('ready', () => { montarCamadaSanidade(); atualizarTelaSanidade(); });
	Hooks.on('updateUser', (user) => { if (user === game.user) atualizarTelaSanidade(); });
}

export const _teste = { anel, feixe, corte, texto, tremer, explosao };
