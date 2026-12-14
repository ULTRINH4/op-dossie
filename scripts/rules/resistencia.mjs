/**
 * O que o teste de resistência de um alvo faz com o dano de um ritual. Sem dependência do Foundry.
 * efeito (system.resistencia.efeito do ritual): 'metade' | 'parcial' | 'anula' | 'desacredita' | ''.
 * "Parcial" nos rituais de dano do livro é metade do dano para quem passa; o resto do efeito parcial
 * (condição mais leve, duração menor) continua no texto do ritual.
 */
export function multiplicadorDaResistencia(efeito, resultado) {
	if (!resultado?.ok) return 1;
	if (efeito === 'metade' || efeito === 'parcial') return 0.5;
	if (efeito === 'anula') return 0;
	return 1;
}

/** Frase curta para o cartão: o que acontece com quem passa. Vazio quando a resistência não mexe no dano. */
export function avisoDaResistencia(efeito) {
	if (efeito === 'metade' || efeito === 'parcial') return 'quem passar na resistência sofre metade';
	if (efeito === 'anula') return 'quem passar na resistência não sofre dano';
	return '';
}

const semAcento = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z]/g, '').toLowerCase();

/**
 * Condições de um ritual como ids do sistema. As fontes trazem nomes ("vulnerável", "caído", "em chamas");
 * a tela do item grava ids. O que não for condição conhecida fica de fora. Sem repetição.
 */
export function idsDeCondicao(lista, validos) {
	const porNome = new Map(validos.map(id => [semAcento(id), id]));
	const out = [];
	for (const nome of lista ?? []) {
		const id = porNome.get(semAcento(nome));
		if (id && !out.includes(id)) out.push(id);
	}
	return out;
}

/**
 * Em quem a condição de um ritual entra: sem resistência, em todos os alvos; com resistência, só em quem
 * falhou. Quem ainda não rolou fica esperando (o ritual não deve aplicar antes do teste).
 * @returns {{ aplicar: string[], esperar: string[] }} uuids
 */
export function alvosDaCondicao({ alvos = [], temResistencia = false, resultado = () => null }) {
	if (!temResistencia) return { aplicar: [...alvos], esperar: [] };
	const aplicar = [], esperar = [];
	for (const u of alvos) {
		const r = resultado(u);
		if (!r) esperar.push(u);
		else if (!r.ok) aplicar.push(u);
	}
	return { aplicar, esperar };
}
