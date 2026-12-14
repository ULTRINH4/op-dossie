/**
 * Enfeite de documento das fichas: a etiqueta de arquivo na barra da janela e a camada de marcas
 * atrás do conteúdo. O desenho, a cor e o tamanho vêm de styles/detalhes.css; aqui só entram as peças.
 */
import { numeroDeArquivo } from '../rules/ficha-visual.mjs';

const peca = (...classes) => `<i class="${classes.join(' ')}"></i>`;
const marca = (nome, ...lados) => peca('op-m', `op-m--${nome}`, ...lados.map(l => `op-m--${l}`));
const FUROS = peca('op-e', 'op-e--furo').repeat(2);

/** As marcas de cada formato de janela. */
const CAMADAS = {
	/* ficha do agente: a coluna lateral e a página ao lado dela */
	coluna: `<i class="op-marcas__coluna">${marca('fundo')}${marca('canto')}${marca('canto', 'cima')}${marca('borda', 'esq')}${FUROS}${peca('op-e', 'op-e--grampo')}</i>`
		+ `<i class="op-marcas__pagina">${marca('fundo', 'dir')}${marca('borda')}${marca('borda', 'dir')}${marca('canto', 'dir')}</i>`,
	/* folha solta, sem coluna: ameaça e item */
	folha: `<i class="op-marcas__pagina">${marca('fundo', 'dir')}${marca('borda')}${marca('borda', 'dir')}${marca('canto')}${marca('canto', 'dir')}${marca('canto', 'dir', 'cima')}${FUROS}</i>`
};

/**
 * Põe a camada de marcas na janela (uma vez só) e diz quanto e de que elemento ela é.
 * @param {HTMLElement} janela @param {{degrau: number, elemento: string}} marcas @param {'coluna'|'folha'} formato
 */
export function porMarcas(janela, { degrau, elemento }, formato = 'folha') {
	janela.dataset.marcas = String(degrau);
	janela.dataset.elemento = elemento;
	const conteudo = janela.querySelector('.window-content');
	if (conteudo && !conteudo.querySelector(':scope > .op-marcas')) {
		conteudo.insertAdjacentHTML('afterbegin', `<div class="op-marcas" aria-hidden="true">${CAMADAS[formato]}</div>`);
	}
}

/**
 * A barra da janela é a etiqueta da pasta: o tipo de documento e, se houver, o número de arquivo. Não muda o título.
 * @param {HTMLElement} janela @param {{texto: string, id?: string, sigilo?: boolean}} etiqueta
 */
export function porEtiqueta(janela, { texto, id = '', sigilo = false }) {
	const span = document.createElement('span');
	span.className = 'op-pasta';
	span.setAttribute('aria-hidden', 'true');
	if (sigilo) span.append(Object.assign(document.createElement('b'), { textContent: 'Confidencial' }));
	span.append(Object.assign(document.createElement('span'), { textContent: id ? `${texto} nº ${numeroDeArquivo(id)}` : texto }));
	janela.querySelector('.window-title')?.after(span);
}
