/**
 * Animações da interface do Dossiê: entrada dos cartões no chat, destaque de resultado novo (teste, crítico),
 * barras de recurso que deslizam em vez de pular e resposta visual ao conjurar.
 * Tudo curto e só no nível "completo" dos efeitos, sem prefers-reduced-motion. O movimento em si é CSS
 * (styles/efeitos.css); aqui só se decide quando pôr cada classe, porque o Foundry redesenha o HTML inteiro
 * a cada mudança e a animação não pode repetir a cada redesenho.
 */
import { SYSTEM_ID } from '../config.mjs';

const semMovimento = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
/** As animações de interface estão ligadas neste computador? Também marca o <body> para o CSS. */
function animado() {
	const sim = game.settings.get(SYSTEM_ID, 'efeitos') === 'completo' && !semMovimento();
	document.body.classList.toggle('op-anima', sim);
	return sim;
}

/* --- cartões ---------------------------------------------------------------- */

/** O que já foi mostrado de cada mensagem: quantos resultados e se já tinha crítico. */
const vistos = new Map();

function aoDesenharMensagem(message, html) {
	const card = html.querySelector('.op-chatcard');
	if (!card) return;
	const testes = [...html.querySelectorAll('.op-card__test')];
	const critico = !!message.flags?.[SYSTEM_ID]?.resultados?.ataque?.critico;
	const agora = Date.now();
	let antes = vistos.get(message.id);
	// O mesmo estado desenhado duas vezes seguidas (chat e aviso flutuante): os dois animam igual.
	if (antes && agora - antes.t < 400 && antes.testes === testes.length && antes.critico === critico) antes = antes.base;
	else vistos.set(message.id, { testes: testes.length, critico, t: agora, base: antes ?? null });
	if (!animado()) return;
	if (!antes) {
		// Primeira vez: só as mensagens recém-criadas entram animadas, não o histórico ao abrir o mundo.
		if (agora - message.timestamp < 5000) card.classList.add('op-chatcard--entra');
		return;
	}
	for (const t of testes.slice(antes.testes)) t.classList.add('is-novo');
	if (critico && !antes.critico) card.classList.add('op-chatcard--critico');
}

/* --- barras de recurso ------------------------------------------------------ */

const larguras = new Map();
/**
 * Barras de PV, PE, SAN e PD: o HTML novo já chega com a largura final, então a barra volta à largura
 * anterior e desliza até a nova. A barra pisca em vermelho ao perder e na própria cor ao ganhar.
 * @param {string} chave    identifica o dono das barras (ficha ou HUD de um token)
 * @param {Element} raiz
 * @param {string} seletor  o <span> que tem a largura
 */
export function animarBarras(chave, raiz, seletor) {
	const sim = animado();
	raiz.querySelectorAll(seletor).forEach((span, i) => {
		const k = `${chave}:${i}`, nova = span.style.width, antiga = larguras.get(k);
		larguras.set(k, nova);
		if (!sim || !antiga || antiga === nova) return;
		span.style.transition = 'none';
		span.style.width = antiga;
		void span.offsetWidth;
		span.style.transition = '';
		span.style.width = nova;
		const barra = span.closest('.op-bar, .op-hud__bar');
		const classe = parseFloat(nova) < parseFloat(antiga) ? 'is-perda' : 'is-ganho';
		barra?.classList.add(classe);
		setTimeout(() => barra?.classList.remove(classe), 700);
	});
}

/* --- conjurar ---------------------------------------------------------------- */

/** Quem conjurou vê a linha do ritual acender na ficha e no HUD de combate. */
function aoConjurar(message) {
	const r = message.flags?.[SYSTEM_ID]?.ritual;
	if (!r?.itemId || !message.isAuthor || !animado()) return;
	// Espera a ficha se redesenhar com o custo já descontado.
	setTimeout(() => {
		for (const el of document.querySelectorAll(`.op-row[data-item-id="${r.itemId}"], .op-hud__item[data-item="${r.itemId}"]`)) {
			el.classList.add('op-conjurou');
			setTimeout(() => el.classList.remove('op-conjurou'), 950);
		}
	}, 220);
}

export function registrarAnimacoesInterface() {
	Hooks.on('renderChatMessageHTML', aoDesenharMensagem);
	Hooks.on('deleteChatMessage', (m) => vistos.delete(m.id));
	Hooks.on('renderApplicationV2', (app, el) => { if (el?.querySelector?.('.op-bar__track')) animarBarras(app.id, el, '.op-bar__track span'); });
	Hooks.on('createChatMessage', aoConjurar);
	Hooks.once('ready', animado);
}
