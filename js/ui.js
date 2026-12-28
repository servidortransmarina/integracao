/* Helpers de interface. NUNCA se usa innerHTML com dados: tudo entra por textContent (bloqueia XSS). */
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

function h(tag, attrs, ...filhos) {
  const el = document.createElement(tag);
  for (const k in (attrs || {})) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  filhos.flat(Infinity).forEach(f => { if (f == null || f === false) return; el.append(f.nodeType ? f : document.createTextNode(String(f))); });
  return el;
}
function limpar(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
/* Fundo do item selecionado que DESLIZA de um sistema para o outro (barra da esquerda e barra de baixo).
   Nas abas do topo é só a linha que corre, e só entre abas do mesmo sistema.
   As barras são refeitas a cada troca; o fundo é o único que fica, por isso o movimento não é cortado no meio. */
const Desliza = {
  /** Esvazia a barra sem tirar o fundo. */
  limpar(el) {
    if (!el._fundo) {
      el._fundo = h('i', { class: 'nav-fundo', 'aria-hidden': 'true' });
      if (window.ResizeObserver) new ResizeObserver(() => this.por(el)).observe(el);      // recolheu o menu, girou o celular: acompanha
    }
    limpar_(el, el._fundo); if (el._fundo.parentNode !== el) el.prepend(el._fundo);
    return el;
  },
  /** Leva o fundo até o item ativo. Só anima quando mudou de item; o resto é só acertar o lugar. */
  por(el, grupo) {
    const f = el._fundo, at = el.querySelector('.active'); if (!f) return;
    if (grupo !== undefined && grupo !== el._grupo) { el._grupo = grupo; el._alvo = null; if (el._anda) { el._anda.cancel(); el._anda = null; } }      // outro conjunto de abas: aparece direto no lugar
    if (!at || !at.offsetWidth) { f.style.opacity = 0; el._alvo = null; return; }
    const folga = el.id === 'bottombar' ? 4 : 0, alvo = at.dataset.aba, mudou = !!el._alvo && el._alvo !== alvo, antes = mudou ? f.getBoundingClientRect() : null;
    const g = { left: at.offsetLeft + folga, top: at.offsetTop + folga, width: at.offsetWidth - 2 * folga, height: at.offsetHeight - 2 * folga };
    if (el.id === 'subTabs') { const c = getComputedStyle(at), emCima = parseFloat(c.borderTopWidth) || 0, lin = emCima || parseFloat(c.borderBottomWidth) || 3; if (!emCima) g.top += g.height - lin; g.height = lin; }      // linha embaixo (PC) ou em cima (celular)
    for (const k in g) f.style[k] = g[k] + 'px';
    f.style.opacity = 1; el._alvo = alvo;
    if (!mudou || !f.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (el._anda) el._anda.cancel();      // clicou em outro no meio do caminho: sai de onde estava
    const b = f.getBoundingClientRect(), dx = antes.left + antes.width / 2 - b.left - b.width / 2, dy = antes.top + antes.height / 2 - b.top - b.height / 2;
    const linha = el.id === 'subTabs', vert = !linha && Math.abs(dy) >= Math.abs(dx), d = vert ? dy : dx, tam = vert ? b.height : b.width; if (Math.abs(d) < 2) return;
    const passa = -Math.sign(d) * Math.min(5, Math.abs(d) * .08), r = (vert ? antes.height : antes.width) / tam, estica = (r + 1) / 2 + Math.min(.8, Math.abs(d) / tam * .22);      // r: as abas têm larguras diferentes
    const t = (p, longo, fino) => 'translate(' + (vert ? '0,' + p + 'px' : p + 'px,0') + ') scale(' + (vert ? fino + ',' + longo : longo + ',' + fino) + ')';
    // arranca esticando, passa um pouquinho do ponto e assenta
    el._anda = f.animate([{ transform: t(d, r, 1), easing: 'cubic-bezier(.5,0,.8,.6)' }, { transform: t(d * .45, estica, linha ? 1 : .95), offset: .38, easing: 'cubic-bezier(.2,.5,.4,1)' },
      { transform: t(passa, .95, linha ? 1 : 1.01), offset: .76, easing: 'ease-in-out' }, { transform: t(0, 1, 1) }], { duration: 380 + Math.min(140, Math.abs(d) * .4) });
  }
};
function limpar_(el, menos) { Array.from(el.childNodes).forEach(n => { if (n !== menos) el.removeChild(n); }); }


/** Abre um modal; devolve {el, fechar}. conteudo = nó DOM. */
function abrirModal(titulo, conteudo, op) {
  op = op || {};
  const ov = h('div', { class: 'overlay show' + (op.centro ? ' center' : ''), dataset: op.fixo ? { fixo: '1' } : {} });
  const fechar = () => { ov.remove(); if (op.aoFechar) op.aoFechar(); };
  // podeFechar (opcional): ✕, toque fora e Esc perguntam antes quando há algo preenchido. m.fechar() continua fechando direto.
  const tentar = async () => { if (op.podeFechar && !(await op.podeFechar())) return; if (ov.isConnected) fechar(); };
  if (op.podeFechar) ov._tentarFechar = tentar;
  const x = op.fixo ? null : h('button', { class: 'modal-x', type: 'button', 'aria-label': 'Fechar', text: '✕', onclick: tentar });
  const caixa = h('div', { class: 'modal' + (op.largo ? ' wide' : '') + (op.cabFixo ? ' cab-fixo' : '') }, h('div', { class: 'modal-cab' }, titulo ? h('h3', { text: titulo }) : h('span'), x), conteudo);
  ov.append(caixa);
  ov.addEventListener('mousedown', e => { if (e.target === ov && !op.fixo) tentar(); });
  document.body.append(ov);
  return { el: caixa, fechar, overlay: ov };
}
/** Salvar sem fazer esperar: o modal some na hora e a gravação segue por trás. Deu erro, ele volta como estava (nada se perde).
    m = modal; gravar = função que devolve a promessa; deuCerto(resposta); deuErro(erro) roda com o modal já de volta na tela. */
const Atras = {
  n: 0,
  async gravar(m, gravar, deuCerto, deuErro) {
    m.overlay.classList.remove('show'); this.n++; let r;
    try { r = await gravar(); }
    catch (e) { this.n--; if (m.overlay.isConnected) { document.body.append(m.overlay); m.overlay.classList.add('show'); } deuErro(e); toast('Não salvou: ' + e.message, true); return; }
    this.n--; m.fechar(); deuCerto(r);
  }
};
window.addEventListener('beforeunload', e => { if (Atras.n > 0) { e.preventDefault(); e.returnValue = ''; } });      // ainda gravando: o navegador pergunta antes de sair
function mensagem(el, texto, tipo) { el.textContent = texto || ''; el.className = 'msg' + (texto ? ' show ' + (tipo || 'err') : ''); }
/** Campo de senha com o olhinho para mostrar/ocultar. */
const OLHO_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const OLHO_RISCADO_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7a10 10 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M3 3l18 18"/></svg>';
/** Campo de senha com o botão de mostrar/ocultar (ícone de olho desenhado, igual em todos os aparelhos). */
function comOlho(input) {
  const b = h('button', { type: 'button', class: 'senha-olho', title: 'Mostrar senha', 'aria-label': 'Mostrar senha', 'aria-pressed': 'false' });
  // os dois olhos ficam sempre no botão, um sobre o outro: a troca é só CSS (sem pulo e sem ficar no ícone errado com toques rápidos)
  b.innerHTML = '<span class="olho olho-aberto">' + OLHO_SVG + '</span><span class="olho olho-fechado">' + OLHO_RISCADO_SVG + '</span>';      // SVG fixo, sem dado de ninguém
  b.onclick = () => { const ver = input.type === 'password'; input.type = ver ? 'text' : 'password'; b.title = ver ? 'Ocultar senha' : 'Mostrar senha'; b.setAttribute('aria-label', b.title); b.setAttribute('aria-pressed', ver ? 'true' : 'false'); input.focus(); };
  return h('div', { class: 'senha-box' }, input, b);
}
function campo(rotulo, input, dica) { return h('div', { class: 'field' }, h('label', { text: rotulo }), input.type === 'password' ? comOlho(input) : input, dica ? h('div', { class: 'hint', text: dica }) : null); }
const REGRA_SENHA = 'Mínimo 8 caracteres, com maiúscula, minúscula, número e caractere especial.';

const NOME_PERFIL = { master: 'Master', chefe: 'Chefe (só visualiza)', admin: 'Administrador', mecanico: 'Mecânico', motorista: 'Motorista' };
const rotuloPerfil = S => S && S.chefe ? NOME_PERFIL.chefe : NOME_PERFIL[S && S.perfil] || '';
const fmtNum = n => Number(n || 0).toLocaleString('pt-BR');


/* Enquanto houver janela aberta: o fundo não rola; Esc fecha a de cima (menos as obrigatórias). */
(function () {
  const abertas = () => $$('.overlay.show');
  const travar = () => document.body.classList.toggle('sem-scroll', abertas().length > 0);
  new MutationObserver(travar).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const a = abertas(); if (!a.length) return;
    const topo = a[a.length - 1];
    if (topo.querySelector('[data-fixo]') || topo.dataset.fixo) return;
    if (topo._tentarFechar) { topo._tentarFechar(); return; }
    if (topo.id) topo.classList.remove('show'); else topo.remove();
  });
})();

/** Ícone: emoji em texto, exceto o pneu 🛞 (emoji novo que o Windows 10 e celulares mais antigos não mostram): vira desenho. */
const PNEU_SVG = '<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true" style="vertical-align:-.15em"><circle cx="12" cy="12" r="10.5" fill="#2b2b2b"/><circle cx="12" cy="12" r="10.5" fill="none" stroke="#555" stroke-width="1.6" stroke-dasharray="2.2 1.6"/><circle cx="12" cy="12" r="5.2" fill="#c9cdd3"/><circle cx="12" cy="12" r="1.7" fill="#6b7280"/><g fill="#6b7280"><circle cx="12" cy="8.6" r=".8"/><circle cx="15.2" cy="13.1" r=".8"/><circle cx="8.8" cy="13.1" r=".8"/></g></svg>';
function icone(ic) {
  if (ic === '🛞') { const sp = document.createElement('span'); sp.className = 'ic-pneu'; sp.innerHTML = PNEU_SVG; return sp; }
  return document.createTextNode(ic || '');
}
/** Foto de perfil: emoji ou a logo da empresa ("logo:trm"). */
function avatarNo(av) {
  if (/^logo:/.test(av || '')) return h('img', { src: 'logotrm.png', alt: '', class: 'av-logo' });
  if (/^img:[a-z0-9_]{1,24}$/.test(av || '')) return h('img', { src: 'icons/avatares/' + av.slice(4) + '.png', alt: '', class: 'av-logo' });   // logos de marcas/empresas: coloque o PNG em icons/avatares/ e acrescente 'img:nome' em AVATARES (perfil.js)
  return icone(av || '🔧');
}

/** Altura ocupada embaixo no celular: barra de sistemas + faixa de abas (quando ela fica fixa embaixo). Os iframes descontam isso. */
function alturaRodape() {
  const b = document.getElementById('bottombar'), a = document.getElementById('subTabs'); let t = 0;
  if (b && getComputedStyle(b).display !== 'none') t += b.offsetHeight;
  if (a && !a.hidden && getComputedStyle(a).position === 'fixed') t += a.offsetHeight;
  return t;
}

/** Visor de fotos dentro do próprio site (tela cheia, setas, deslizar, Esc para fechar). */
const Visor = {
  abrir(fotos, i) {
    if (!fotos || !fotos.length) return;
    let at = i || 0, x0 = null;
    const img = h('img', { class: 'vs-img', alt: '' }), leg = h('div', { class: 'vs-leg' }), cont = h('span', { class: 'vs-cont' }), carregando = h('div', { class: 'vs-carr', text: 'Carregando…' });
    const ir = n => { at = (n + fotos.length) % fotos.length; carregando.hidden = false; carregando.textContent = 'Carregando…'; img.classList.remove('ok'); tentativas = alternativas(fotos[at].src); img.src = fotos[at].src; img.alt = fotos[at].leg || ''; leg.textContent = fotos[at].leg || ''; cont.textContent = (at + 1) + ' / ' + fotos.length; };
    // foto do Drive: se a miniatura grande falhar, tenta outros endereços do próprio Google antes de desistir
    const alternativas = src => { const m = String(src).match(/[?&]id=([A-Za-z0-9_-]{15,})/) || String(src).match(/\/d\/([A-Za-z0-9_-]{15,})/); if (!m) return [];
      const id = m[1]; return ['https://lh3.googleusercontent.com/d/' + id + '=w1600', 'https://drive.google.com/thumbnail?id=' + id + '&sz=w800', 'https://drive.google.com/uc?export=view&id=' + id]; };
    let tentativas = [];
    img.onload = () => { carregando.hidden = true; img.classList.add('ok'); };
    img.onerror = () => {
      if (tentativas.length) { img.src = tentativas.shift(); return; }
      limpar(carregando).append('Não consegui abrir esta foto aqui. ', (() => { const m = String(fotos[at].src).match(/[?&]id=([A-Za-z0-9_-]{15,})/); return m ? h('a', { href: 'https://drive.google.com/file/d/' + m[1] + '/view', target: '_blank', rel: 'noopener', text: 'Abrir no Drive' }) : ''; })());
    };
    const fechar = () => { ov.remove(); window.removeEventListener('keydown', tecla, true); };
    // captura antes do modal de baixo: Esc fecha só o visor, não a janela do checklist
    const tecla = e => { if (!['Escape', 'ArrowRight', 'ArrowLeft'].includes(e.key)) return; e.stopImmediatePropagation(); e.preventDefault(); if (e.key === 'Escape') fechar(); else ir(at + (e.key === 'ArrowRight' ? 1 : -1)); };
    const seta = (lado, n) => fotos.length > 1 ? h('button', { class: 'vs-seta ' + lado, type: 'button', 'aria-label': lado === 'esq' ? 'Foto anterior' : 'Próxima foto', text: lado === 'esq' ? '‹' : '›', onclick: e => { e.stopPropagation(); ir(at + n); } }) : null;
    const ov = h('div', { class: 'visor', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Fotos', onclick: e => { if (e.target === ov || e.target.classList.contains('vs-palco')) fechar(); } },
      h('div', { class: 'vs-topo' }, cont, leg, h('button', { class: 'vs-x', type: 'button', 'aria-label': 'Fechar', text: '✕', onclick: fechar })),
      h('div', { class: 'vs-palco' }, carregando, img), seta('esq', -1), seta('dir', 1));
    // deslizar: a foto segue o dedo; com uma foto só, estica e volta (elástico)
    if (window.Toque) Toque.deslizar(ov, img, { temAnterior: () => fotos.length > 1, temProxima: () => fotos.length > 1, ir: n => ir(at + n) });
    else { ov.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true }); ov.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) ir(at + (dx < 0 ? 1 : -1)); x0 = null; }); }
    window.addEventListener('keydown', tecla, true); document.body.append(ov); ir(at);
  }
};

/** Sugestões enquanto digita (o mesmo jeito do campo de nomes das cartas do Ponto): lista bonita embaixo do campo,
    setas escolhem, Enter confirma, Esc fecha. fonte() devolve textos ou {v, d (detalhe), busca (texto extra para achar)}.
    op.enterPrimeiro: Enter sem nada marcado pega a primeira sugestão. op.aoEscolher(item). op.nome: nome de peça, serviço, marca ou loja, mostrado como no histórico (maiúsculas em destaque, só na tela). Devolve o embrulho do campo
    (se o campo já está na página, ele é embrulhado no mesmo lugar). */
/** Campo de texto que não é dado de pessoa (peça, serviço, loja). O Chrome ignora autocomplete="off" e oferece nome/endereço salvos no Google;
    um valor que ele não conhece desliga isso, e o name sorteado evita o histórico de digitação. Não usar "Nome" no rótulo: ele também lê o texto. */
const SEM_AUTOFILL = "item-oficina";
function semAutofill(input) { input.setAttribute("autocomplete", SEM_AUTOFILL); if (!input.name) input.name = "cp_" + Math.random().toString(36).slice(2, 9); return input; }
/** Nome de marca, loja ou peça na tela: em maiúsculas, como no histórico. Na planilha fica como a pessoa escreveu. */
const nomeAlto = t => String(t == null ? '' : t).toLocaleUpperCase('pt-BR');
/** Junta o mesmo nome escrito de jeitos diferentes ("Auto Peças Sul" / "autopeças sul"): fica o jeito mais usado, em ordem alfabética. */
function nomesUnicos(lista) {
  const g = {};
  (lista || []).forEach(n => { n = String(n || '').replace(/\s+/g, ' ').trim(); const k = n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!k) return; const x = g[k] = g[k] || {}; x[n] = (x[n] || 0) + 1; });
  return Object.keys(g).map(k => Object.keys(g[k]).reduce((a, b) => g[k][b] > g[k][a] ? b : a)).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}
function sugestoes(input, fonte, op) {
  op = op || {};
  const k = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list'); input.setAttribute('aria-expanded', 'false'); semAutofill(input); input.removeAttribute('list');
  const box = h('div', { class: 'ax-ac-lista' + (op.nome ? ' ax-ac-nome' : ''), role: 'listbox', hidden: true }), wrap = h('div', { class: 'ax-ac' });
  if (input.parentNode) input.parentNode.insertBefore(wrap, input);
  wrap.append(input, box);
  let itens = [], ativo = -1;
  const fechar = () => { box.hidden = true; input.setAttribute('aria-expanded', 'false'); ativo = -1; };
  const escolher = it => { input.value = it.v; fechar(); input.dispatchEvent(new Event('input', { bubbles: true })); fechar(); if (op.aoEscolher) op.aoEscolher(it); };
  // destaca o trecho digitado dentro da sugestão
  const realce = (txt, q) => { if (!q) return [txt]; const n = String(txt).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase(), i = n.indexOf(String(q).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim());
    return i < 0 || !String(q).trim() ? [txt] : [txt.slice(0, i), h('mark', { text: txt.slice(i, i + String(q).trim().length) }), txt.slice(i + String(q).trim().length)]; };
  const abrir = () => {
    const q = k(input.value), todos = (fonte() || []).map(x => typeof x === 'string' ? { v: x } : x);
    const alvo = x => k(x.v + ' ' + (x.busca || ''));
    itens = (q ? todos.filter(x => alvo(x).includes(q)).sort((a, b) => (k(b.v).startsWith(q) - k(a.v).startsWith(q)) || String(a.v).localeCompare(String(b.v), 'pt-BR')) : todos).slice(0, 8);
    if (itens.length === 1 && k(itens[0].v) === q) itens = [];
    limpar(box); ativo = -1;
    if (!itens.length) return fechar();
    itens.forEach(it => box.append(h('div', { class: 'ax-ac-item', role: 'option', onmousedown: e => { e.preventDefault(); escolher(it); } }, h('span', {}, realce(String(it.v), input.value)), it.d ? h('small', { text: it.d }) : null)));
    box.hidden = false; input.setAttribute('aria-expanded', 'true');
    if (op.enterPrimeiro) marcar(0);
  };
  const marcar = n => { const els = Array.from(box.children); if (!els.length) return; ativo = (n + els.length) % els.length; els.forEach((e, i) => e.classList.toggle('ativa', i === ativo)); els[ativo].scrollIntoView({ block: 'nearest' }); };
  input.addEventListener('input', e => { if (e.isTrusted) abrir(); }); input.addEventListener('click', abrir);     // não abre sozinho quando a janela coloca o cursor no campo
  input.addEventListener('blur', () => setTimeout(fechar, 120));
  input.addEventListener('keydown', e => {
    if (box.hidden) { if (e.key === 'ArrowDown') { abrir(); marcar(0); e.preventDefault(); } return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); marcar(ativo + 1); } else if (e.key === 'ArrowUp') { e.preventDefault(); marcar(ativo - 1); }
    else if ((e.key === 'Enter' || (e.key === 'Tab' && op.enterPrimeiro)) && ativo >= 0) { if (e.key === 'Enter') e.preventDefault(); escolher(itens[ativo]); }
    else if (e.key === 'Escape') { e.stopPropagation(); fechar(); }
  });
  return wrap;
}
