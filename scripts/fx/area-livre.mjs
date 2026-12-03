/**
 * Área livre da tela: o vão entre as colunas da interface do Foundry (controles e cenas à esquerda,
 * chat e barra lateral à direita). O HUD de combate e a faixa de turnos se encaixam nele em vez de
 * usar distâncias fixas, então acompanham barra lateral aberta, janela estreita e escala da interface.
 * Publica --op-ui-esq e --op-ui-dir (px a partir de cada borda) no <html>.
 */
function medir() {
	const meio = document.getElementById('ui-middle')?.getBoundingClientRect();
	const raiz = document.documentElement.style;
	if (!meio || !meio.width) { raiz.removeProperty('--op-ui-esq'); raiz.removeProperty('--op-ui-dir'); return; }
	raiz.setProperty('--op-ui-esq', `${Math.max(Math.round(meio.left), 0)}px`);
	raiz.setProperty('--op-ui-dir', `${Math.max(Math.round(window.innerWidth - meio.right), 0)}px`);
}

export function observarAreaLivre() {
	medir();
	const meio = document.getElementById('ui-middle');
	if (meio && globalThis.ResizeObserver) new ResizeObserver(medir).observe(meio);
	window.addEventListener('resize', medir);
	Hooks.on('collapseSidebar', () => requestAnimationFrame(medir));
}
