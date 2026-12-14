/**
 * Fontes de luz: dados e cálculos sem Foundry (testados em tests/regras.test.mjs).
 * Quem acende, apaga e ofusca é automation/luz.mjs.
 */

/**
 * Distâncias em metros (unidade da cena). `angulo` < 360 = cone para onde o token olha.
 * A ordem da lista é a preferência da tecla de atalho: a primeira fonte que o agente tem é a que acende.
 */
export const FONTES = [
	{ id: 'lanterna', nome: 'Lanterna tática', icone: 'fa-lightbulb', teste: /lanterna/i, luz: { dim: 9, bright: 4.5, angle: 60, color: '#fff1cc', alpha: 0.35, attenuation: 0.6 }, ofusca: true },
	{ id: 'holofote', nome: 'Holofote', icone: 'fa-lightbulb', teste: /holofote/i, luz: { dim: 18, bright: 9, angle: 60, color: '#f4f8ff', alpha: 0.4, attenuation: 0.5 } },
	{ id: 'sinalizador', nome: 'Sinalizador', icone: 'fa-fire', teste: /sinalizador/i, luz: { dim: 12, bright: 6, angle: 360, color: '#ff3b2f', alpha: 0.55, animation: { type: 'torch', speed: 4, intensity: 4 } } },
	// Sobrevivendo ao Horror, p. 39: a tela do notebook (e do tablet) ilumina um cone de 4,5 m.
	{ id: 'notebook', nome: 'Notebook', icone: 'fa-laptop', teste: /notebook|tablet/i, luz: { dim: 4.5, bright: 0, angle: 70, color: '#cfe0ff', alpha: 0.22, attenuation: 0.8 } },
	// Sobrevivendo ao Horror, p. 39: lanterna fraca do celular, cone de 4,5 m.
	{ id: 'celular', nome: 'Celular', icone: 'fa-mobile-screen', teste: /celular|smartphone/i, luz: { dim: 4.5, bright: 0, angle: 70, color: '#dce9ff', alpha: 0.25, attenuation: 0.8 } },
	{ id: 'vela', nome: 'Vela', icone: 'fa-fire-flame-simple', teste: /\bvela\b/i, luz: { dim: 3, bright: 1, angle: 360, color: '#ffb35c', alpha: 0.45, animation: { type: 'flame', speed: 3, intensity: 3 } } }
];

/** Fonte de luz de um item pelo nome. Armas (a pistola sinalizadora, por exemplo) não contam. */
export const fonteDe = (nome, tipo) => (tipo === 'arma' ? null : FONTES.find(f => f.teste.test(nome ?? '')) ?? null);

/** Itens em ordem de preferência (a da lista FONTES); empate fica na ordem recebida. */
export function ordenarPorPreferencia(itens) {
	const pos = (i) => FONTES.indexOf(fonteDe(i?.name, i?.type));
	return itens.map((i, n) => ({ i, n, p: pos(i) })).filter(x => x.p >= 0)
		.sort((a, b) => a.p - b.p || a.n - b.n).map(x => x.i);
}

/**
 * Rotação do token (graus, 0–359) para o cone apontar de `origem` para `alvo`.
 * No Foundry, rotação 0 aponta para baixo (sul) e cresce no sentido horário.
 */
export function rotacaoPara(origem, alvo) {
	const graus = Math.atan2(alvo.y - origem.y, alvo.x - origem.x) * 180 / Math.PI - 90;
	return Math.round(((graus % 360) + 360) % 360);
}
