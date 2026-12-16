/**
 * Efeitos sonoros do Dossiê: gravações e efeitos CC0 editados por ação,
 * na pasta sounds/ e listados em sounds/cena/README.md. O mestre pode trocar qualquer som por um arquivo próprio
 * em "Sons da mesa". Tocam no canal de Interface do Foundry (o volume de Interface controla tudo)
 * e cada cliente toca na própria máquina, a partir dos mesmos eventos dos efeitos visuais.
 */
import { SYSTEM_ID } from '../config.mjs';

import { somExterno } from './banco-externo.mjs';
import { ASSINATURAS, RITUAIS_AUDIO } from './assinaturas.mjs';

const PASTA = `systems/${SYSTEM_ID}/sounds`;

/** Eventos sonoros: rótulo, grupo e quantas variantes padrão existem em sounds/. */
export const EVENTOS = {
	'tiro-pistola': { nome: 'Tiro de pistola ou revólver', grupo: 'Armas' },
	'tiro-fuzil': { nome: 'Tiro de fuzil ou metralhadora', grupo: 'Armas' },
	'tiro-espingarda': { nome: 'Tiro de espingarda', grupo: 'Armas' },
	flecha: { nome: 'Arco, besta ou arremesso', grupo: 'Armas' },
	golpe: { nome: 'Golpe corpo a corpo', grupo: 'Armas' },
	'golpe-acerto': { nome: 'Golpe acertando (impacto)', grupo: 'Armas' },
	'corte-acerto': { nome: 'Golpe acertando (corte)', grupo: 'Armas' },
	'perfuracao-acerto': { nome: 'Golpe ou flecha acertando (perfuração)', grupo: 'Armas' },
	'tiro-acerto': { nome: 'Tiro acertando', grupo: 'Armas' },
	errou: { nome: 'Ataque errado', grupo: 'Armas' },
	impacto: { nome: 'Dano sofrido (perigos, quedas, sem arma)', grupo: 'Combate' },
	cura: { nome: 'Cura', grupo: 'Combate' },
	poder: { nome: 'Uso de poder', grupo: 'Combate' },
	'sangue-conjurar': { nome: 'Sangue: conjurar', grupo: 'Rituais' },
	'sangue-acerto': { nome: 'Sangue: acerto', grupo: 'Rituais' },
	'morte-conjurar': { nome: 'Morte: conjurar', grupo: 'Rituais' },
	'morte-acerto': { nome: 'Morte: acerto', grupo: 'Rituais' },
	'conhecimento-conjurar': { nome: 'Conhecimento: conjurar', grupo: 'Rituais' },
	'conhecimento-acerto': { nome: 'Conhecimento: acerto', grupo: 'Rituais' },
	'energia-conjurar': { nome: 'Energia: conjurar', grupo: 'Rituais' },
	'energia-acerto': { nome: 'Energia: acerto', grupo: 'Rituais' },
	'medo-conjurar': { nome: 'Medo: conjurar', grupo: 'Rituais' },
	'medo-acerto': { nome: 'Medo: acerto', grupo: 'Rituais' },
	coracao: { nome: 'Sanidade baixa (batimento)', grupo: 'Sanidade' },
	'san-zero': { nome: 'Sanidade zerada (choque)', grupo: 'Sanidade' },
	loucura: { nome: 'Sussurros das alucinações', grupo: 'Sanidade' }
};

/** Variantes padrão em sounds/: um número (arquivos <evento>-1.ogg em diante) ou a lista dos nomes de arquivo. */
const VARIANTES = {
	'conhecimento-acerto': 1,
	'corte-acerto': 1,
	'perfuracao-acerto': 1,
	'tiro-acerto': 1,
	'conhecimento-conjurar': 1,
	'coracao': 3,
	'cura': 3,
	'energia-acerto': 1,
	'energia-conjurar': 1,
	'errou': 3,
	'flecha': 3,
	'golpe': 3,
	'golpe-acerto': 1,
	'impacto': 1,
	'loucura': 3,
	'medo-acerto': 1,
	'medo-conjurar': 1,
	'morte-acerto': 1,
	'morte-conjurar': 1,
	'poder': 3,
	'san-zero': 2,
	'sangue-acerto': 1,
	'sangue-conjurar': 1,
	'tiro-espingarda': 3,
	'tiro-fuzil': 3,
	'tiro-pistola': 3
};

/** Se um evento não tem arquivo, usa o de um parecido. */
const RESERVA = { 'tiro-fuzil': 'tiro-pistola', 'tiro-espingarda': 'tiro-fuzil', 'golpe-acerto': 'impacto', 'corte-acerto': 'golpe-acerto', 'perfuracao-acerto': 'corte-acerto', 'tiro-acerto': 'impacto', flecha: 'golpe', errou: 'golpe' };

export function registrarConfigSons() {
	game.settings.register(SYSTEM_ID, 'sons', {
		name: 'Efeitos sonoros',
		hint: 'Só no seu computador. Tiros, golpes, rituais e impactos. O volume segue o volume de Interface do Foundry.',
		scope: 'client', config: true, type: Boolean, default: true
	});
	game.settings.register(SYSTEM_ID, 'sonsCinema', {
		name: 'Áudio cinematográfico', hint: 'Usa a biblioteca de Peri. Desmarque para ouvir o banco interno. Arquivos escolhidos pelo mestre têm prioridade.',
		scope: 'client', config: true, type: Boolean, default: true
	});
	game.settings.register(SYSTEM_ID, 'volumeCena', {
		name: 'Volume dos efeitos do Dossiê', hint: 'Ajuste individual para ações, rituais e sanidade, além do volume de Interface.',
		scope: 'client', config: true, type: Number, default: 0.8, range: { min: 0, max: 1, step: 0.05 }
	});
	game.settings.register(SYSTEM_ID, 'sonsMesa', { scope: 'world', config: false, type: Object, default: {} });
	game.settings.registerMenu(SYSTEM_ID, 'sonsMenu', {
		name: 'Sons da mesa', label: 'Escolher sons',
		hint: 'Troque qualquer efeito sonoro por um arquivo seu. Vale para todos na mesa.',
		icon: 'fa-solid fa-volume-high', type: SonsDaMesa, restricted: true
	});
}

const ligado = () => !game.settings.get(SYSTEM_ID, 'efeitosPausados') && game.settings.get(SYSTEM_ID, 'sons') && game.settings.get(SYSTEM_ID, 'efeitos') !== 'desligado';

/** Arquivos de um evento: o escolhido pelo mestre ou os padrões do sistema. */
function arquivos(chave, ritual, visitados = new Set()) {
	const proprio = game.settings.get(SYSTEM_ID, 'sonsMesa')?.[chave];
	if (proprio) return [proprio];
	const [el, fase] = chave.split('-');
	if (fase === 'conjurar' || (fase === 'acerto' && Object.hasOwn(ASSINATURAS, el))) {
		const id = Object.hasOwn(ASSINATURAS, ritual) ? ritual : Object.hasOwn(ASSINATURAS, el) ? el : 'medo';
		return [PASTA + '/cena/' + id + '-' + fase + '.ogg'];
	}
	const n = VARIANTES[chave] ?? 0;

	if (n) return Array.from({ length: n }, (_, i) => `${PASTA}/cena/${chave}-${i + 1}.ogg`);
	visitados.add(chave);
	const r = RESERVA[chave];
	return r && !visitados.has(r) ? arquivos(r, ritual, visitados) : [];
}

/** Som do acerto: arma de fogo, ou o tipo de dano da arma (impacto, corte, perfuração). */
export function somDoAcerto(arma, tipoDano) {
	const s = arma?.system ?? {};
	if (s.tipo === 'fogo') return 'tiro-acerto';
	const t = String(tipoDano || s.dano?.tipo || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
	if (t.startsWith('corte')) return 'corte-acerto';
	if (t.startsWith('perfura')) return 'perfuracao-acerto';
	if (s.tipo === 'disparo' || s.tipo === 'arremesso') return 'perfuracao-acerto';
	return 'golpe-acerto';
}

/** Qual tiro: pelo nome da arma. */
export function somDaArma(arma) {
	const s = arma?.system ?? {};
	if (s.tipo === 'corpo a corpo') return 'golpe';
	if (s.tipo === 'disparo' || s.tipo === 'arremesso') return 'flecha';
	const n = String(arma?.name ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
	if (/espingarda|escopeta|shotgun/.test(n)) return 'tiro-espingarda';
	if (/fuzil|metralhadora|rifle|carabina/.test(n)) return 'tiro-fuzil';
	return 'tiro-pistola';
}

// A memória de áudio é compartilhada entre prévias e jogadas. Limite em bytes de PCM.
const cache = new Map();
let bytes = 0;
async function carregar(ctx, src) {
	if (cache.has(src)) return cache.get(src);
	const resp = await fetch(foundry.utils.getRoute?.(src) ?? src);
	if (!resp.ok) throw new Error('Áudio indisponível: ' + src);
	const buffer = await ctx.decodeAudioData(await resp.arrayBuffer());
	if (!cache.has(src)) {
		cache.set(src, buffer);
		bytes += buffer.length * buffer.numberOfChannels * 4;
		while (bytes > 32 * 1024 * 1024 && cache.size) {
			const k = cache.keys().next().value, b = cache.get(k);
			bytes -= b.length * b.numberOfChannels * 4;
			cache.delete(k);
		}
	}
	return buffer;
}

async function reproduzir(faixa, volume, limite, previa = false) {
	const ctx = game.audio.interface;
	const buffer = await carregar(ctx, faixa.src);
	if (!previa && !ligado()) return;
	if (ctx.state === 'suspended') await ctx.resume();
	if (!previa && !ligado()) return;
	const fonte = ctx.createBufferSource();
	fonte.buffer = buffer;
	const saida = ctx.createGain();
	const t = ctx.currentTime, fim = t + Math.min(buffer.duration, limite);
	const intensidade = volume * faixa.ganho;
	saida.gain.setValueAtTime(intensidade, t);
	if (buffer.duration > limite) {
		saida.gain.setValueAtTime(intensidade, fim - Math.min(.65, limite * .32));
		saida.gain.linearRampToValueAtTime(0, fim);
	}
	fonte.connect(saida).connect(ctx.gainNode ?? ctx.destination);
	fonte.onended = () => { fonte.disconnect(); saida.disconnect(); };
	fonte.start(t);
	fonte.stop(fim);
}

async function tocarBanco(chave, ritual, nivel, volume, previa = false) {
	const faixa = somExterno(chave, ritual, nivel);
	if (!faixa) return false;
	const preparando = chave.endsWith('-conjurar');
	const limite = preparando ? 1.85 + nivel * .2 : 4.4;
	try {
		await reproduzir(faixa, volume, limite, previa);
		if (faixa.acento) {
			reproduzir(faixa.acento, volume * (nivel === 2 ? .36 : .24), .86, previa)
				.catch(err => console.warn(SYSTEM_ID, 'Acento sonoro indisponível', err));
		}
		return true;
	} catch (err) {
		console.warn(SYSTEM_ID, 'Usando o banco interno', err);
		return false;
	}
}


const ultimos = new Map();
/**
 * Toca um evento. Repetições do mesmo som em menos de 80 ms viram uma só (vários alvos no mesmo golpe).
 * Aceita também os nomes curtos "conjurar:<elemento>" e "acerto:<elemento>".
 */
export function tocar(nome, { atraso = 0, volume = 0.8, ritual = null, nivel = 0 } = {}) {
	if (!ligado() || !game.audio?.interface) return;
	const [base, el] = nome.split(':');
	const chave = el ? `${el}-${base}` : nome;
	const lista = arquivos(chave, ritual);
	if (!lista.length) return;
	const src = lista[Math.floor(Math.random() * lista.length)];
	const toca = async () => {
		if (!ligado() || !game.audio?.interface) return;
		const agora = performance.now();
		const grupo = ritual ? chave + ':' + ritual : chave;
		if (agora - (ultimos.get(grupo) ?? -Infinity) < 80) return;
		ultimos.set(grupo, agora);
		const ganho = Math.min(1, volume * (game.settings.get(SYSTEM_ID, 'volumeCena') ?? 1));
		if (!ganho) return;
		if (!game.settings.get(SYSTEM_ID, 'sonsMesa')?.[chave] && await tocarBanco(chave, ritual, nivel, ganho)) return;
		if (!ligado()) return;
		try {
			await game.audio.play(src, { context: game.audio.interface, volume: ganho });
		} catch (err) {
			console.warn(SYSTEM_ID, src, err);
			if (ritual && src.includes('/cena/')) {
				const reserva = arquivos(chave)[0];
				if (reserva && reserva !== src && ligado()) {
					try { await game.audio.play(reserva, { context: game.audio.interface, volume: ganho }); }
					catch (erro) { console.warn(SYSTEM_ID, reserva, erro); }
				}
			}
		}
	};
	if (atraso) setTimeout(toca, atraso); else return toca();
}

/* --- Sons da mesa (mestre) -------------------------------------------------- */

const { ApplicationV2 } = foundry.applications.api;
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ''));

export class SonsDaMesa extends ApplicationV2 {
	static DEFAULT_OPTIONS = {
		id: 'op-sons-mesa', tag: 'form', classes: ['op-dossie', 'op-sons'],
		window: { title: 'Sons da mesa', icon: 'fa-solid fa-volume-high', resizable: true },
		position: { width: 560, height: 640 },
		form: { handler: SonsDaMesa.#salvar, closeOnSubmit: true },
		actions: { amostra: SonsDaMesa.#amostra, ouvir: SonsDaMesa.#ouvir, procurar: SonsDaMesa.#procurar, limpar: SonsDaMesa.#limpar }
	};

	async _renderHTML() {
		const atuais = game.settings.get(SYSTEM_ID, 'sonsMesa') ?? {};
		const grupos = {};
		for (const [k, e] of Object.entries(EVENTOS)) (grupos[e.grupo] ??= []).push([k, e]);
		const secoes = Object.entries(grupos).map(([g, itens]) => `<section class="op-sons__grupo"><h3>${g}</h3>
			${itens.map(([k, e]) => `<div class="op-sons__row">
				<label for="op-som-${k}">${esc(e.nome)}</label>
				<input id="op-som-${k}" type="text" name="${k}" value="${esc(atuais[k] ?? '')}" placeholder="${arquivos(k).length && !atuais[k] ? 'som do sistema' : 'sem som'}">
				<button type="button" data-action="procurar" data-chave="${k}" aria-label="Escolher arquivo para ${esc(e.nome)}" title="Escolher arquivo"><i class="fa-solid fa-folder-open"></i></button>
				<button type="button" data-action="ouvir" data-chave="${k}" aria-label="Ouvir ${esc(e.nome)}" title="Ouvir"><i class="fa-solid fa-play"></i></button>
				<button type="button" data-action="limpar" data-chave="${k}" aria-label="Voltar ao som do sistema" title="Voltar ao som do sistema"><i class="fa-solid fa-rotate-left"></i></button>
			</div>`).join('')}</section>`).join('');
		const div = document.createElement('div');
		div.className = 'op-sons__body';
		div.innerHTML = `<label class="op-sons__pausa"><input type="checkbox" name="__pausar" ${game.settings.get(SYSTEM_ID, 'efeitosPausados') ? 'checked' : ''}>
			<span><strong>Pausar efeitos e sons da mesa</strong><small>Suspende novos efeitos e sons do Dossiê para todos. Os números de dano continuam visíveis.</small></span></label>
			<p class="op-sons__intro">Deixe em branco para usar o som do sistema. Os arquivos escolhidos precisam estar na pasta de dados do Foundry para que os jogadores também ouçam.</p>
			<section class="op-sons__grupo">
				<h3>Ouvir rituais do sistema</h3>
				<label>Forma <select class="op-forma-audio"><option value="0">Normal</option><option value="1">Discente</option><option value="2">Verdadeira</option></select></label>
				<div class="op-amostra">
					<select aria-label="Ritual da prévia">${Object.entries(RITUAIS_AUDIO).map(([id, nome]) => '<option value="' + esc(id) + '">' + esc(nome) + '</option>').join('')}</select>
					<button type="button" data-action="amostra" data-fase="conjurar">Conjuração</button>
					<button type="button" data-action="amostra" data-fase="acerto">Impacto</button>
				</div>
				<small>Só você ouve a prévia. Um arquivo personalizado por elemento substitui os sons dessa fase em todos os rituais do elemento.</small>
			</section>
			${secoes}
			<footer class="op-sons__footer"><button type="submit"><i class="fa-solid fa-floppy-disk"></i> Salvar</button></footer>`;
		return div;
	}

	_replaceHTML(result, content) { content.replaceChildren(result); }

	static #campo(app, target) { return app.element.querySelector(`input[name="${target.dataset.chave}"]`); }

	static async #amostra(event, target) {
		const id = target.closest('.op-amostra').querySelector('select').value;
		const fase = target.dataset.fase;
		if (!Object.hasOwn(RITUAIS_AUDIO, id) || !['conjurar', 'acerto'].includes(fase)) return;
		const nivel = Number(target.closest('.op-sons__grupo').querySelector('.op-forma-audio').value);
		if (await tocarBanco('ritual-' + fase, id, nivel, game.settings.get(SYSTEM_ID, 'volumeCena'), true)) return;
		const src = PASTA + '/cena/' + id + '-' + fase + '.ogg';
		return game.audio.play(src, { context: game.audio.interface, volume: game.settings.get(SYSTEM_ID, 'volumeCena') })
			.catch(() => ui.notifications.warn('Não foi possível ouvir a prévia.'));
	}

	static async #ouvir(event, target) {
		const k = target.dataset.chave;
		const v = SonsDaMesa.#campo(this, target)?.value.trim();
		if (!v && await tocarBanco(k, null, 0, game.settings.get(SYSTEM_ID, 'volumeCena'), true)) return;
		const src = v || arquivos(k)[0];
		if (!src) return ui.notifications.info('Este evento não tem som.');
		game.audio.play(src, { context: game.audio.interface, volume: game.settings.get(SYSTEM_ID, 'volumeCena') }).catch(() => ui.notifications.warn(`Não consegui tocar ${src}.`));
	}

	static #procurar(event, target) {
		const input = SonsDaMesa.#campo(this, target);
		const FP = foundry.applications.apps.FilePicker.implementation;
		new FP({ type: 'audio', current: input.value, callback: (path) => { input.value = path; } }).render(true);
	}

	static #limpar(event, target) { SonsDaMesa.#campo(this, target).value = ''; }

	static async #salvar(event, form, formData) {
		const dados = {};
		for (const [k, v] of Object.entries(formData.object)) if (EVENTOS[k] && String(v).trim()) dados[k] = String(v).trim();
		await game.settings.set(SYSTEM_ID, 'sonsMesa', dados);
		await game.settings.set(SYSTEM_ID, 'efeitosPausados', !!formData.object.__pausar);
		ui.notifications.info('Sons da mesa salvos.');
	}
}
