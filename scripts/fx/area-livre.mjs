/**
 * Área livre da tela: o vão entre as colunas da interface do Foundry (controles e cenas à esquerda,
 * chat e barra lateral à direita). O HUD de combate e a faixa de turnos se encaixam nele em vez de
 * usar distâncias fixas, então acompanham barra lateral aberta, janela estreita e escala da interface.
 * Publica --op-ui-esq e --op-ui-dir (px a partir de cada borda) no <html>.
 */
import { vaoLivre } from '../rules/ficha-visual.mjs';

function medir() {
	const raiz = document.documentElement.style;
	const vao = vaoLivre(
		document.getElementById('ui-middle')?.getBoundingClientRect(),
		document.getElementById('sidebar')?.getBoundingClientRect(),
		window.innerWidth
	);
	if (!vao) { raiz.removeProperty('--op-ui-esq'); raiz.removeProperty('--op-ui-dir'); return; }
	raiz.setProperty('--op-ui-esq', `${vao.esq}px`);
	raiz.setProperty('--op-ui-dir', `${vao.dir}px`);
}

export function observarAreaLivre() {
	medir();
	if (globalThis.ResizeObserver) {
		const olho = new ResizeObserver(medir);
		// A barra lateral abre por cima da coluna do meio, sem mudar o tamanho dela: precisa ser observada também.
		for (const id of ['ui-middle', 'sidebar']) { const el = document.getElementById(id); if (el) olho.observe(el); }
	}
	window.addEventListener('resize', medir);
	Hooks.on('collapseSidebar', () => requestAnimationFrame(medir));
}
