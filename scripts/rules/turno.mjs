/**
 * Cálculos das condições que agem no início do turno e do socorro (Livro de Regras, Apêndice, pp. 310–311).
 * Puro: sem game, foundry nem ui. Quem mexe em ficha e chat é automation/turno.mjs.
 */

/** Sangrando: Vigor contra esta DT no início do turno. */
export const DT_SANGRANDO = 20;

/**
 * Socorro que encerra uma condição: perícia, DT base e se a DT sobe a cada vez que já deu certo na cena.
 * Morrendo e enlouquecendo sobem +5 por vez que o personagem já foi estabilizado ou acalmado na cena;
 * sangrando é sempre DT 20.
 */
export const SOCORRO = {
	morrendo: { pericia: 'medicina', dt: 20, sobe: 5, verbo: 'Estabilizar', feito: 'estabilizado' },
	enlouquecendo: { pericia: 'diplomacia', dt: 20, sobe: 5, verbo: 'Acalmar', feito: 'acalmado' },
	sangrando: { pericia: 'medicina', dt: 20, sobe: 0, verbo: 'Estancar', feito: 'estancado' }
};

/** DT do socorro, dado quantas vezes ele já deu certo nesta cena. */
export function dtSocorro(tipo, vezes = 0) {
	const s = SOCORRO[tipo];
	if (!s) return null;
	return s.dt + s.sobe * Math.max(Number(vezes) || 0, 0);
}

/** Confuso: o que o 1d6 do início do turno manda fazer. */
export function resultadoConfuso(d6) {
	if (d6 === 1) return { id: 'andar', direcao: true, termina: false, texto: 'Movimenta-se numa direção aleatória.' };
	if (d6 === 2 || d6 === 3) return { id: 'nada', direcao: false, termina: false, texto: 'Não pode fazer ações: fica balbuciando.' };
	if (d6 === 4 || d6 === 5) return { id: 'atacar', direcao: false, termina: false, texto: 'Ataca o ser mais próximo com a arma que empunha (sozinho, ataca a si mesmo: só role o dano).' };
	if (d6 === 6) return { id: 'fim', direcao: false, termina: true, texto: 'A condição termina e o personagem age normalmente.' };
	return null;
}

const DIRECOES = ['norte', 'nordeste', 'leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste'];
/** Direção do 1d8 do confuso. */
export const direcaoConfuso = (d8) => DIRECOES[d8 - 1] ?? null;

/**
 * Asfixiado no início de um turno.
 * rodadas = turnos já iniciados asfixiado nesta cena, contando este; testes = testes de Fortitude já feitos.
 * - fôlego: ainda prende a respiração (rodadas até o Vigor);
 * - teste: Fortitude DT 5 +5 por teste anterior;
 * - dano: já falhou, perde 1d6 PV por rodada.
 */
export function passoAsfixia({ rodadas = 1, vigor = 0, testes = 0, caiu = false } = {}) {
	if (caiu) return { fase: 'dano' };
	const folego = Math.max(Number(vigor) || 0, 0);
	if (rodadas <= folego) return { fase: 'folego', resta: folego - rodadas };
	return { fase: 'teste', dt: 5 + 5 * Math.max(Number(testes) || 0, 0) };
}

/**
 * Condição que impede a ação, ou null. Atordoado ainda reage (p. 83); inconsciente não age nem reage;
 * paralisado só faz ações puramente mentais, que o sistema não distingue: avisa também.
 * Ação livre não é conferida (mostrar um item no chat é "livre" para o sistema).
 */
export function condicaoQueImpede(statuses, execucao) {
	const ex = execucao || 'livre';
	if (ex === 'livre') return null;
	const tem = (id) => statuses?.has?.(id);
	if (tem('inconsciente')) return 'inconsciente';
	if (ex === 'reacao') return null;
	for (const id of ['atordoado', 'pasmo', 'surpreendido', 'paralisado']) if (tem(id)) return id;
	return null;
}
