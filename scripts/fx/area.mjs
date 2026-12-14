/**
 * Área de ritual no mapa: quem conjura escolhe onde ela cai e os tokens dentro viram os alvos.
 * A área não vira documento da cena (os modelos de medição saíram do Foundry na v14): é só um desenho
 * de mira, e a posição escolhida vai nas flags do cartão para todos verem o efeito no mesmo lugar.
 * A leitura do texto e a geometria ficam em fx/rituais-fx.mjs (puro, com teste).
 */
import { interpretarArea, tokensNaArea, ANGULO_CONE, LARGURA_LINHA } from './rituais-fx.mjs';

/** Metros do livro em pixels do mapa. Cenas em pés (1,5 m = 5 pés) são convertidas. */
function metrosEmPixels(metros) {
	const emPes = /^(ft|pe|pes|feet|foot)\b/i.test(String(canvas.scene?.grid?.units ?? '').normalize('NFD').replace(/[̀-ͯ]/g, ''));
	return (emPes ? metros / 0.3 : metros) * canvas.dimensions.distancePixels;
}

/** Área do ritual em pixels, ainda sem posição. null se o ritual não tem uma área única. */
export function areaDoRitual(item) {
	const a = interpretarArea(item?.system?.area);
	if (!a || !canvas?.ready) return null;
	return { tipo: a.tipo, tamanho: metrosEmPixels(a.metros), largura: a.tipo === 'linha' ? metrosEmPixels(LARGURA_LINHA) : 0 };
}

/** Traça o contorno da área num PIXI.Graphics (quem chama escolhe linha e preenchimento). */
export function tracarArea(g, a) {
	if (a.tipo === 'esfera') g.drawCircle(a.x, a.y, a.tamanho);
	else if (a.tipo === 'quadrado') g.drawRect(a.x - a.tamanho / 2, a.y - a.tamanho / 2, a.tamanho, a.tamanho);
	else if (a.tipo === 'cone') {
		const d = a.direcao ?? 0;
		g.moveTo(a.x, a.y);
		g.arc(a.x, a.y, a.tamanho, d - ANGULO_CONE / 2, d + ANGULO_CONE / 2);
		g.lineTo(a.x, a.y);
	} else if (a.tipo === 'linha') {
		const d = a.direcao ?? 0, m = (a.largura ?? 0) / 2;
		const ax = Math.cos(d), ay = Math.sin(d), nx = -ay * m, ny = ax * m;
		g.drawPolygon([
			a.x + nx, a.y + ny, a.x + ax * a.tamanho + nx, a.y + ay * a.tamanho + ny,
			a.x + ax * a.tamanho - nx, a.y + ay * a.tamanho - ny, a.x - nx, a.y - ny
		]);
	}
}

/** Tokens dentro da área que este usuário enxerga (para não revelar quem está escondido). */
export function alvosNaArea(a, origem, { incluirOrigem = true } = {}) {
	const visiveis = canvas.tokens.placeables.filter(t => t.visible && (game.user.isGM || !t.document.hidden));
	const dentro = tokensNaArea(a, visiveis.map(t => ({ id: t.id, x: t.center.x, y: t.center.y })), { excluir: incluirOrigem ? null : origem?.id });
	return dentro.map(d => canvas.tokens.get(d.id)).filter(Boolean);
}

/**
 * Mira: a área acompanha o mouse; clique confirma, botão direito ou Esc cancela.
 * Esfera e quadrado caem onde o mouse está; cone e linha saem de quem conjura na direção do mouse.
 * Com `centrada`, a área nasce em volta de quem conjura, sem perguntar (emanações de alcance pessoal).
 * `marcarAlvos: false` (rituais de zona) não desenha o anel em quem está dentro.
 * Enquanto a mira está aberta, o HUD, a faixa de turnos e a barra de atalhos deixam o clique passar para o mapa.
 * @returns {Promise<object|null>} a área com posição, ou null se cancelou
 */
export function escolherArea(origem, forma, { cor = 0xb3261e, centrada = false, marcarAlvos = true } = {}) {
	const c = origem.center;
	const daOrigem = forma.tipo === 'cone' || forma.tipo === 'linha';
	const arredonda = (a) => ({ ...a, x: Math.round(a.x), y: Math.round(a.y), tamanho: Math.round(a.tamanho), largura: Math.round(a.largura ?? 0), direcao: Math.round((a.direcao ?? 0) * 1000) / 1000 });
	if (centrada && !daOrigem) return Promise.resolve(arredonda({ ...forma, x: c.x, y: c.y, direcao: 0 }));

	return new Promise((resolve) => {
		const g = new PIXI.Graphics();
		canvas.interface.addChild(g);
		const tela = canvas.app.view;
		let atual = null;
		const aviso = ui.notifications.info('Posicione a área do ritual: clique para confirmar, botão direito ou Esc para cancelar.', { permanent: true });

		const desenhar = () => {
			const m = canvas.mousePosition;
			atual = daOrigem
				? { ...forma, x: c.x, y: c.y, direcao: Math.atan2(m.y - c.y, m.x - c.x) }
				: { ...forma, x: m.x, y: m.y, direcao: 0 };
			const pulso = 0.5 + 0.5 * Math.sin(performance.now() / 260);
			g.clear();
			g.lineStyle(3, cor, 0.9);
			g.beginFill(cor, 0.12 + 0.08 * pulso);
			tracarArea(g, atual);
			g.endFill();
			// Quem está dentro ganha um anel, para a pessoa ver quem será alvo antes de confirmar.
			g.lineStyle(3, 0xffffff, 0.85);
			if (marcarAlvos) for (const t of alvosNaArea(atual, origem)) g.drawCircle(t.center.x, t.center.y, Math.max(t.w, t.h) * 0.55);
		};
		const fim = (resultado) => {
			canvas.app.ticker.remove(desenhar);
			document.body.classList.remove('op-mirando');
			tela.removeEventListener('pointerdown', aoClicar, true);
			tela.removeEventListener('contextmenu', aoMenu, true);
			window.removeEventListener('keydown', aoTeclar, true);
			if (!g.destroyed) g.destroy();
			try { ui.notifications.remove?.(aviso); } catch { /* aviso já saiu */ }
			resolve(resultado);
		};
		// Captura antes do mapa: o clique da mira não seleciona nem solta tokens.
		const aoClicar = (ev) => {
			if (ev.button !== 0 && ev.button !== 2) return;
			ev.preventDefault();
			ev.stopImmediatePropagation();
			fim(ev.button === 0 && atual ? arredonda(atual) : null);
		};
		const aoMenu = (ev) => { ev.preventDefault(); ev.stopImmediatePropagation(); };
		const aoTeclar = (ev) => {
			if (ev.key !== 'Escape') return;
			ev.preventDefault();
			ev.stopImmediatePropagation();
			fim(null);
		};
		tela.addEventListener('pointerdown', aoClicar, true);
		tela.addEventListener('contextmenu', aoMenu, true);
		window.addEventListener('keydown', aoTeclar, true);
		document.body.classList.add('op-mirando');
		canvas.app.ticker.add(desenhar);
	});
}
