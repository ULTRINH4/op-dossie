// Preferências temporárias de cada janela. Nenhum filtro é gravado no ator.
const listas = {
	rituals: ['Buscar ritual, elemento ou círculo', 'Discente', '.op-form:not(.op-form--v)'],
	abilities: ['Buscar habilidade ou grupo', 'Usos restantes', '.op-uses:not(.is-empty)'],
	inventory: ['Buscar equipamento', 'Em uso', '[data-action="equipar"].is-on'],
	combat: ['Buscar arma ou proteção', 'Em uso', '[data-action="equipar"].is-on'],
	effects: ['Buscar condição', 'Ativas', '.op-cond:is(.is-on,.is-implied)']
};

const normalizar = valor => valor.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function ligarListas(janela, estados) {
	for (const [id, [rotulo, filtro, seletor]] of Object.entries(listas)) {
		const aba = janela.querySelector('.op-tab-body[data-tab="' + id + '"]');
		if (!aba || aba.querySelector('.op-filtro-lista')) continue;
		const condicoes = id === 'effects';
		const linhas = [...aba.querySelectorAll(condicoes ? '.op-conds > li' : '.op-list > .op-row')];
		if (!linhas.length) { estados.delete(id); continue; }
		const grupos = new Map();
		const entradas = linhas.map(linha => {
			const grupo = linha.closest('.op-section');
			if (!grupos.has(grupo)) grupos.set(grupo, []);
			grupos.get(grupo).push(linha);
			const nome = linha.querySelector(condicoes ? '.op-cond span' : '.op-row__name').textContent;
			const categoria = condicoes ? '' : grupo.querySelector('h2').textContent;
			const texto = normalizar([nome, categoria, linha.dataset.elemento ?? ''].join(' '));
			return { linha, texto };
		});
		const estado = estados.get(id) ?? { busca: '', ativo: false };
		estados.set(id, estado);
		const barra = document.createElement('div');
		barra.className = 'op-indice op-filtro-lista';
		barra.innerHTML = '<label><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" autocomplete="off"></label>'
			+ '<button type="button" aria-pressed="false"><i class="fa-solid fa-check" aria-hidden="true"></i></button>'
			+ '<span role="status"></span>';
		const campo = barra.querySelector('input');
		campo.placeholder = rotulo;
		campo.setAttribute('aria-label', rotulo);
		campo.value = estado.busca;
		const botao = barra.querySelector('button');
		botao.append(filtro);
		const vazio = document.createElement('p');
		vazio.className = 'op-hint';
		vazio.textContent = 'Nenhum resultado. Revise a busca ou o filtro.';
		const alvo = condicoes ? aba.querySelector('.op-conds') : aba.querySelector('.op-section');
		alvo.before(barra, vazio);

		function atualizar() {
			const termos = normalizar(estado.busca).split(/\s+/);
			let total = 0;
			for (const { linha, texto } of entradas) {
				const atende = !estado.ativo || linha.querySelector(seletor);
				linha.hidden = !atende || !termos.every(t => texto.includes(t));
				if (!linha.hidden) total++;
			}
			// Mantenha os títulos e botões de criação acessíveis no modo de edição.
			for (const [grupo, itens] of grupos) {
				const ocultar = !condicoes && itens.every(i => i.hidden);
				grupo.classList.toggle('op-grupo-filtrado', ocultar);
			}
			botao.setAttribute('aria-pressed', String(estado.ativo));
			barra.querySelector('[role="status"]').textContent = total + ' de ' + linhas.length;
			vazio.hidden = total !== 0;
		}
		campo.addEventListener('input', () => { estado.busca = campo.value; atualizar(); });
		campo.addEventListener('change', ev => ev.stopPropagation());
		campo.addEventListener('keydown', ev => {
			if (ev.key === 'Enter') ev.preventDefault();
			if (ev.key === 'Escape' && campo.value) {
				ev.preventDefault();
				ev.stopPropagation();
				estado.busca = campo.value = '';
				atualizar();
			}
		});
		botao.addEventListener('click', () => { estado.ativo = !estado.ativo; atualizar(); });
		atualizar();
	}
}
