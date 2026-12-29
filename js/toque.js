/* Toque: a tela responde na hora a cada toque, mesmo quando o servidor leva 1–3 s (limite de Doherty: < 400 ms).
   - botão que chamou o servidor: fica "trabalhando" na hora e, quando grava, pulsa e mostra ✓ (troca com desfoque); se der erro, treme
   - janelas abrem crescendo a partir do que foi tocado e voltam para ele ao fechar; o fundo escurece antes (foco em etapas)
   - celular: puxar a tela para baixo no topo atualiza os dados, com elástico ao passar do limite
   Carregado no Hub e nas telas de dentro (Ponto, Escalas, Financeiro). Com "reduzir movimento" ligado no aparelho, nada se mexe. */
(function () {
  'use strict';
  const W = window, D = document;
  if (W.Toque) return;
  const calmo = () => !!(W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const toqueFino = () => !!(W.matchMedia && W.matchMedia('(pointer: coarse)').matches);
  const agora = () => Date.now();
  const CURVA = 'cubic-bezier(.2,.8,.2,1)';
  const T = W.Toque = { botao: null, origem: null };

  /* ---------- o que foi tocado por último ---------- */
  const BOTAO = 'button, .btn, [role=button], input[type=submit], input[type=button]';
  const CLICAVEL = BOTAO + ', a[href], [onclick], .placa-veiculo, .card-click, tr[data-id], .item, label';
  D.addEventListener('click', e => {
    const el = e.target && e.target.closest ? e.target : null; if (!el) return;
    const b = el.closest(BOTAO), o = el.closest(CLICAVEL) || b;
    const t = agora();
    if (b && !b.disabled) T.botao = { el: b, t };
    if (o) { const r = o.getBoundingClientRect(); if (r.width && r.height) T.origem = { el: o, r, t }; }
  }, true);

  /* ---------- ligação com o servidor ---------- */
  const LEITURA = /^(get|listar|carregar|ler|ver|consultar|estado|buscar|baixar|ping|presenca|me$|lote$)|(Carregar|Resumo|Versao|Versoes|Historico|Detalhe|Meses|Arquivos|Pdf|Pendentes)$/i;
  T.ehLeitura = nome => LEITURA.test(String(nome || ''));
  /** Chamado pela API do Hub em toda chamada que a pessoa está esperando. Procura o botão tocado há pouco
      no Hub ou dentro das telas de dentro (iframes da mesma origem) e mostra o andamento nele. */
  T.acao = function (p, nome) {
    let melhor = null;
    const ver = w => { try { const t = w && w.Toque; if (t && t.botao && agora() - t.botao.t < 800 && (!melhor || t.botao.t > melhor.botao.t)) melhor = t; } catch (e) { /* outra origem */ } };
    ver(W); D.querySelectorAll('iframe').forEach(f => { try { ver(f.contentWindow); } catch (e) { /* outra origem */ } });
    if (melhor) { const b = melhor.botao.el; melhor.botao = null; melhor.marcar(b, p, !T.ehLeitura(nome)); }
    return p;
  };
  T.marcar = function (b, p, escrita) {
    if (!b || !b.isConnected || !p || typeof p.then !== 'function') return;
    b._toqueN = (b._toqueN || 0) + 1;
    b.classList.add('toque-ocupado'); b.setAttribute('aria-busy', 'true');
    if (getComputedStyle(b).position === 'static') b.classList.add('toque-rel');     // a faixa de "trabalhando" se apoia no botão
    const fim = estado => {
      if (--b._toqueN > 0) return;
      b.classList.remove('toque-ocupado', 'toque-rel'); b.removeAttribute('aria-busy');
      if (estado) T.pulso(b, estado);
    };
    p.then(() => fim(escrita ? 'ok' : ''), () => fim('erro'));
  };
  /** Pulso de confirmação (ok) ou tremida (erro). Também pode ser chamado direto: Toque.pulso(botao, 'ok'). */
  T.pulso = function (b, estado) {
    if (!b || !b.isConnected || b.offsetParent === null) return;
    const cls = estado === 'erro' ? 'toque-erro' : 'toque-ok';
    b.classList.remove('toque-ok', 'toque-erro'); void b.offsetWidth; b.classList.add(cls);
    clearTimeout(b._toqueT); b._toqueT = setTimeout(() => b.classList.remove(cls), 900);
    if (estado === 'ok' && !calmo()) T.trocarPor(b, '✓');
  };
  /** Troca o conteúdo do botão por um símbolo (cruzando com desfoque) e volta. Só em botão com fundo próprio. */
  T.trocarPor = function (b, simbolo, ms) {
    const cs = getComputedStyle(b), fundo = cs.backgroundColor;
    if (!fundo || /rgba\(.*,\s*0\)$|transparent/.test(fundo) || b.offsetWidth < 28 || b.querySelector('.toque-simbolo')) return;
    const pos = cs.position === 'static'; if (pos) b.style.position = 'relative';
    const s = D.createElement('span'); s.className = 'toque-simbolo'; s.setAttribute('aria-hidden', 'true'); s.textContent = simbolo;
    s.style.background = fundo; s.style.color = cs.color; s.style.borderRadius = cs.borderRadius;
    b.appendChild(s);
    const quadros = [{ opacity: 0, filter: 'blur(6px)', transform: 'scale(.6)' }, { opacity: 1, filter: 'blur(0)', transform: 'scale(1)' }];
    s.animate(quadros, { duration: 180, easing: CURVA, fill: 'both' });
    setTimeout(() => { const a = s.animate(quadros.slice().reverse(), { duration: 200, easing: 'ease-in', fill: 'both' }); a.onfinish = () => { s.remove(); if (pos) b.style.position = ''; }; }, ms || 750);
  };
  /** Troca um ícone/texto com desfoque (ex.: olho da senha, ✓ depois de copiar). */
  T.cruzar = function (el, aplicar) {
    if (calmo() || !el.animate) { aplicar(); return; }
    // toque repetido no meio da troca: a anterior termina na hora (o último toque vale); usa "scale" e não "transform"
    // para não desfazer o posicionamento do elemento (o olho da senha é centralizado com transform e "pulava" para baixo)
    if (el._cruzar) { el._cruzar.forEach(a => a.cancel()); if (el._cruzarAplicar) el._cruzarAplicar(); }
    el._cruzarAplicar = aplicar;
    const sai = el.animate([{ opacity: 1, filter: 'blur(0)' }, { opacity: 0, filter: 'blur(4px)' }], { duration: 90, easing: 'ease-in', fill: 'forwards' });
    el._cruzar = [sai];
    sai.onfinish = () => {
      if (el._cruzarAplicar !== aplicar) return; el._cruzarAplicar = null; aplicar();
      const entra = el.animate([{ opacity: 0, filter: 'blur(4px)', scale: '.85' }, { opacity: 1, filter: 'blur(0)', scale: '1' }], { duration: 160, easing: CURVA });
      sai.cancel(); el._cruzar = [entra]; entra.onfinish = () => { el._cruzar = null; };
    };
  };

  /* ---------- janelas: crescem do que foi tocado, fundo primeiro, conteúdo em seguida ---------- */
  const JANELA = '.overlay, .modal-overlay';
  const visivel = el => el.isConnected && !el.hidden && getComputedStyle(el).display !== 'none';
  const caixaDe = ov => ov.tagName === 'DIALOG' ? ov : (ov.querySelector(':scope > .modal, :scope > .modal-box, :scope > [role=document]') || ov.firstElementChild);
  function abriu(ov) {
    if (ov.dataset.toque === 'nao') return;
    const cx = caixaDe(ov); if (!cx || !cx.animate) return;
    const o = T.origem && agora() - T.origem.t < 700 && T.origem.el !== cx && !cx.contains(T.origem.el) ? T.origem : null;
    ov._toqueDe = o ? o.el : null; ov._toqueFoco = D.activeElement;
    if (calmo()) return;
    ov.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
    // cresce a partir do ponto tocado (sem atravessar a tela): o conteúdo já vem junto, nada aparece depois
    const r = cx.getBoundingClientRect();
    const ox = o && r.width ? Math.max(0, Math.min(r.width, o.r.left + o.r.width / 2 - r.left)) : r.width / 2, oy = o && r.height ? Math.max(0, Math.min(r.height, o.r.top + o.r.height / 2 - r.top)) : r.height / 2;
    cx.animate([{ transform: 'scale(.9)', opacity: 0, transformOrigin: ox + 'px ' + oy + 'px' }, { transform: 'none', opacity: 1, transformOrigin: ox + 'px ' + oy + 'px' }], { duration: 200, easing: CURVA });
    // PC: o cursor já vai para o primeiro campo (no celular não, para o teclado não cobrir a janela)
    if (!toqueFino()) setTimeout(() => {
      if (!ov.isConnected || cx.contains(D.activeElement)) return;
      const c = cx.querySelector('input:not([type=hidden]):not([disabled]):not([readonly]), select:not([disabled]), textarea:not([disabled])');
      if (c && c.offsetParent !== null && !c.closest('[hidden]')) try { c.focus({ preventScroll: true }); } catch (e) { /* ok */ }
    }, 60);
  }
  function fechou(ov) {
    const de = ov._toqueDe, foco = ov._toqueFoco; ov._toqueDe = ov._toqueFoco = null;
    // o foco volta para o botão que abriu (teclado e leitores de tela não se perdem)
    if (foco && foco.isConnected && foco.focus && (!D.activeElement || D.activeElement === D.body || !D.activeElement.isConnected)) try { foco.focus({ preventScroll: true }); } catch (e) { /* ok */ }
    if (calmo() || ov.dataset.toque === 'nao') return;
    const cx = caixaDe(ov); if (!cx) return;
    const r0 = cx._toqueRect; if (!r0 || !r0.width) return;
    // a janela já saiu da página (o código segue normal); uma cópia só para a animação de saída
    const g = D.createElement('div'); g.className = 'toque-fantasma'; g.setAttribute('aria-hidden', 'true'); g.inert = true;
    const copia = cx.cloneNode(true); copia.removeAttribute('id'); copia.querySelectorAll('[id]').forEach(x => x.removeAttribute('id'));
    const orig = cx.querySelectorAll('input, textarea, select'), dup = copia.querySelectorAll('input, textarea, select');
    orig.forEach((x, i) => { const y = dup[i]; if (!y) return; if (x.type === 'checkbox' || x.type === 'radio') y.checked = x.checked; else if (x.type !== 'file') y.value = x.value; y.removeAttribute('name'); });
    Object.assign(copia.style, { position: 'fixed', left: r0.left + 'px', top: r0.top + 'px', width: r0.width + 'px', height: r0.height + 'px', margin: '0', maxHeight: 'none', pointerEvents: 'none' });
    // a cópia fica numa "sombra" fechada: nenhum código (nem busca por classe) enxerga os campos dela
    const folha = folhaDaPagina(); if (!folha) return;
    const raiz = g.attachShadow({ mode: 'closed' }); raiz.adoptedStyleSheets = [folha]; raiz.appendChild(copia); D.body.appendChild(g); copia.scrollTop = cx.scrollTop;
    const rd = de && de.isConnected && de.offsetParent !== null ? de.getBoundingClientRect() : null;
    const org = rd ? Math.max(0, Math.min(r0.width, rd.left + rd.width / 2 - r0.left)) + 'px ' + Math.max(0, Math.min(r0.height, rd.top + rd.height / 2 - r0.top)) + 'px' : 'center';
    copia.style.transformOrigin = org;
    g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-in', fill: 'forwards' });
    copia.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(.92)', opacity: 0 }], { duration: 160, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }).onfinish = () => g.remove();
    setTimeout(() => g.remove(), 600);
  }
  // estilos da página para a cópia de saída (montado uma vez só)
  let _folha = null;
  function folhaDaPagina() {
    if (_folha !== null) return _folha;
    try { const css = []; Array.from(D.styleSheets).forEach(sh => { try { Array.from(sh.cssRules).forEach(r => { if (!(r instanceof CSSImportRule)) css.push(r.cssText); }); } catch (e) { /* folha de outra origem */ } });
      _folha = new CSSStyleSheet(); _folha.replaceSync(css.join('\n')); } catch (e) { _folha = false; }
    return _folha;
  }
  W.addEventListener('load', () => setTimeout(() => (W.requestIdleCallback || setTimeout)(() => folhaDaPagina()), 3000));
  // guarda a posição da caixa enquanto está aberta (para a saída começar do lugar certo)
  function lembrar() { D.querySelectorAll(JANELA + ', dialog[open]').forEach(ov => { if (ov._toqueAberta) { const cx = caixaDe(ov); if (cx) cx._toqueRect = cx.getBoundingClientRect(); } }); }
  function conferir(ov, removido) {
    const v = !removido && visivel(ov);
    if (v && !ov._toqueAberta) { ov._toqueAberta = true; abriu(ov); setTimeout(lembrar, 340); }
    else if (!v && ov._toqueAberta) { ov._toqueAberta = false; fechou(ov, removido); }
  }
  const obs = new MutationObserver(ms => {
    ms.forEach(m => {
      if (m.type === 'attributes') { const t = m.target; if (t.matches && (t.matches(JANELA) || t.tagName === 'DIALOG')) conferir(t, false); return; }
      m.addedNodes.forEach(n => { if (n.nodeType !== 1 || n.classList.contains('toque-fantasma')) return; if (n.matches(JANELA)) conferir(n, false); else if (n.querySelectorAll) n.querySelectorAll(JANELA).forEach(x => conferir(x, false)); });
      m.removedNodes.forEach(n => { if (n.nodeType !== 1 || n.isConnected) return; if (n.matches && n.matches(JANELA)) conferir(n, true); else if (n.querySelectorAll) n.querySelectorAll(JANELA).forEach(x => conferir(x, true)); });
    });
  });
  const ligar = () => {
    obs.observe(D.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'open', 'style'] });
    D.querySelectorAll(JANELA).forEach(ov => { if (visivel(ov)) { ov._toqueAberta = true; } });
    // a posição é tirada logo antes de qualquer toque ou tecla (é quando uma janela pode fechar)
    W.addEventListener('resize', lembrar, { passive: true }); D.addEventListener('pointerdown', lembrar, true); D.addEventListener('keydown', e => { if (e.key === 'Escape' || e.key === 'Enter') lembrar(); }, true);
  };
  if (D.body) ligar(); else D.addEventListener('DOMContentLoaded', ligar);

  /** Menu que abre a partir do que foi tocado (ex.: menu do nome/foto). Chamado DEPOIS de posicionar o menu. */
  T.abrirMenu = function (menu, ancora) {
    if (calmo() || !menu.animate) return;
    const r = ancora.getBoundingClientRect(), m = menu.getBoundingClientRect();
    const org = Math.max(0, Math.min(m.width, r.left + r.width / 2 - m.left)) + 'px ' + Math.max(0, Math.min(m.height, (r.top + r.height / 2) - m.top)) + 'px';
    menu.animate([{ transform: 'scale(.94)', opacity: 0, transformOrigin: org }, { transform: 'none', opacity: 1, transformOrigin: org }], { duration: 160, easing: CURVA });
  };

  /* ---------- tela de dentro carregando (Ponto, Escalas, Financeiro): esqueleto na hora, some quando a tela chega ---------- */
  T.aguardarFrame = function (f) {
    const pai = f.parentNode; if (!pai) return;
    const sk = D.createElement('div'); sk.className = 'toque-esqueleto'; sk.setAttribute('aria-label', 'Carregando'); sk.setAttribute('role', 'status');
    for (let i = 0; i < 5; i++) { const b = D.createElement('i'); sk.appendChild(b); }
    pai.classList.add('toque-com-esqueleto'); pai.insertBefore(sk, f); f.classList.add('toque-frame-entrando');
    const sai = () => { if (!sk.isConnected) return; f.classList.remove('toque-frame-entrando'); if (calmo() || !sk.animate) { sk.remove(); return; } sk.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180 }).onfinish = () => sk.remove(); };
    // some assim que a página de dentro já tem o que mostrar (antes de terminar de baixar fontes e bibliotecas)
    const espia = setInterval(() => { let d = null; try { d = f.contentDocument; } catch (e) { /* outra origem */ }
      if (!sk.isConnected) return clearInterval(espia);
      if (d && d.URL !== 'about:blank' && d.readyState !== 'loading' && d.body && d.body.children.length) { clearInterval(espia); requestAnimationFrame(sai); } }, 50);
    f.addEventListener('load', () => { clearInterval(espia); setTimeout(sai, 30); }, { once: true });
    setTimeout(() => { clearInterval(espia); sai(); }, 15000);
  };

  /* ---------- celular: puxar para atualizar (com elástico) ---------- */
  T.puxarParaAtualizar = function (atualizar, pode, mover) {
    if (!('ontouchstart' in W)) return;
    const ind = D.createElement('div'); ind.className = 'toque-puxar'; ind.setAttribute('aria-hidden', 'true');
    const ic = D.createElement('span'); ic.className = 'toque-puxar-ic'; ic.textContent = '↓';
    const tx = D.createElement('span'); tx.className = 'toque-puxar-tx'; tx.textContent = 'Puxe para atualizar';
    ind.append(ic, tx); D.body.appendChild(ind);
    D.documentElement.classList.add('toque-ptr');
    const LIM = 72, MAX = 120;
    const elastico = d => MAX * (1 - 1 / (d / MAX * .9 + 1));     // quanto mais puxa, mais "duro" fica
    let y0 = null, x0 = 0, d = 0, ativo = false, ocupado = false;
    // a própria tela desce junto (elástico) — não mexe em nada fixo (barras, janelas)
    const desce = (dist, anim) => { if (calmo() || !mover) return; (mover() || []).forEach(el => { if (!el || el.hidden) return; el.style.transition = anim ? 'transform .25s ' + CURVA : 'none'; el.style.transform = dist > 0 ? `translateY(${Math.round(dist * .55)}px)` : ''; if (!dist) setTimeout(() => { el.style.transition = ''; }, 260); }); };
    const pinta = (dist, anim) => { desce(dist, anim); ind.style.transition = anim ? 'transform .25s ' + CURVA + ', opacity .2s' : 'none'; ind.style.transform = `translate(-50%, ${dist - 48}px)`; ind.style.opacity = dist > 6 ? 1 : 0; ic.style.transform = `rotate(${Math.min(180, dist / LIM * 180)}deg)`; };
    const rolavelAcima = el => { for (let n = el; n && n !== D.body && n !== D.documentElement; n = n.parentElement) { if (n.scrollTop > 0) return true; const cs = getComputedStyle(n); if (/(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 2 && n.scrollTop > 0) return true; } return false; };
    // O "segurar o toque" (touchmove que pode cancelar a rolagem) só existe enquanto o dedo começou no topo da tela.
    // No resto do tempo não há nada escutando: a rolagem do navegador nunca espera o JavaScript.
    let ouvindo = false;
    const ouvir = on => { if (on === ouvindo) return; ouvindo = on; if (on) D.addEventListener('touchmove', move, { passive: false }); else D.removeEventListener('touchmove', move, { passive: false }); };
    D.addEventListener('touchstart', e => {
      const alvo = e.target && e.target.closest ? e.target : null;
      if (ocupado || e.touches.length !== 1 || W.scrollY > 0 || !alvo || (pode && !pode()) || rolavelAcima(alvo) || alvo.closest('input, textarea, select, .overlay, .modal-overlay, .visor, iframe, .sub-tabs, .chips')) { y0 = null; ouvir(false); return; }
      y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; d = 0; ativo = false; ouvir(true);
    }, { passive: true });
    const move = e => {
      if (y0 == null) { ouvir(false); return; }
      const dy = e.touches[0].clientY - y0, dx = Math.abs(e.touches[0].clientX - x0);
      if (!ativo) { if (dy > 8 && dy > dx * 1.5 && W.scrollY <= 0) ativo = true; else if (dy < -4 || dx > 12) { y0 = null; ouvir(false); return; } else return; }
      d = elastico(Math.max(0, dy)); pinta(d, false);
      tx.textContent = d >= LIM ? 'Solte para atualizar' : 'Puxe para atualizar'; ind.classList.toggle('pronto', d >= LIM);
      if (e.cancelable) e.preventDefault();
    };
    const solta = async () => {
      ouvir(false);
      if (y0 == null) return; y0 = null; if (!ativo) return; ativo = false;
      if (d < LIM) { pinta(0, true); return; }
      ocupado = true; ind.classList.remove('pronto'); ind.classList.add('girando'); tx.textContent = 'Atualizando…'; ic.textContent = '↻'; pinta(56, true);
      let ok = true; try { await atualizar(); } catch (e) { ok = false; }
      ind.classList.remove('girando'); T.cruzar(ic, () => { ic.textContent = ok ? '✓' : '!'; }); tx.textContent = ok ? 'Atualizado' : 'Sem conexão';
      ind.classList.toggle('ok', ok); ind.classList.toggle('erro', !ok);
      setTimeout(() => { pinta(0, true); setTimeout(() => { ocupado = false; ic.textContent = '↓'; ind.classList.remove('ok', 'erro'); }, 260); }, 650);
    };
    D.addEventListener('touchend', solta, { passive: true }); D.addEventListener('touchcancel', solta, { passive: true });
  };

  /* ---------- confirmação pelo teclado: um botão já vem selecionado (Enter responde; Tab passa para o outro e não sai da janela) ---------- */
  const RISCO = /\bexclu|\bapag|remov|descart|recus|desfa[zc]|perd|sem salvar|sem lancar|sem valor|mesmo assim|substitu|limpar|fora do normal|nenhum deposito|(aviso de|atencao ao) km/;
  /** O texto fala de apagar, perder algo ou de um valor estranho? Então o botão selecionado deve ser o Cancelar. */
  T.risco = txt => RISCO.test(String(txt || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());
  /** caixa = a janela; cuidado = selecionar o Cancelar; campo = se a janela pede um dado, o cursor vai para ele. Devolve a função que solta o teclado. */
  T.pronto = function (caixa, confirmar, cancelar, cuidado, campo) {
    const antes = D.activeElement, alvo = campo || (cancelar && (cuidado || confirmar.disabled) ? cancelar : confirmar); let vivo = true;
    const focar = () => { if (vivo && alvo.isConnected && !caixa.contains(D.activeElement)) alvo.focus({ preventScroll: true }); };
    const tecla = e => {
      if (!caixa.isConnected || !caixa.getClientRects().length) return fim(true);
      if (e.key !== 'Tab') return;
      const l = [...caixa.querySelectorAll('button, input, select, textarea, a[href]')].filter(x => !x.disabled && x.getClientRects().length); if (!l.length) return;
      e.preventDefault(); e.stopImmediatePropagation(); const i = l.indexOf(D.activeElement); l[i < 0 ? 0 : (i + (e.shiftKey ? l.length - 1 : 1)) % l.length].focus();
    };
    const fim = sozinha => {
      if (!vivo) return; vivo = false; D.removeEventListener('keydown', tecla, true); caixa.classList.remove('toque-pronto'); if (sozinha === true) return;
      // devolve o cursor para onde estava (no celular não, para o teclado não subir sozinho)
      if (antes && antes !== D.body && antes.isConnected && !(toqueFino() && /^(INPUT|TEXTAREA|SELECT)$/.test(antes.tagName))) antes.focus({ preventScroll: true }); else if (caixa.contains(D.activeElement)) D.activeElement.blur();
    };
    caixa.classList.add('toque-pronto'); D.addEventListener('keydown', tecla, true); alvo.focus({ preventScroll: true }); setTimeout(focar, 60);
    return fim;
  };
  // Enter segurado não pode abrir a pergunta e já responder: em botão, só vale apertar de novo
  D.addEventListener('keydown', e => { if (e.key === 'Enter' && e.repeat && e.target && e.target.closest && e.target.closest('button')) { e.preventDefault(); e.stopPropagation(); } }, true);

  /* ---------- deslizar com elástico (ex.: fotos): segue o dedo; sem para onde ir, estica e volta ---------- */
  T.deslizar = function (el, alvo, op) {
    // op.temAnterior(), op.temProxima(), op.ir(n)  — alvo é o que se move junto com o dedo
    let x0 = null, y0 = 0, dx = 0, horiz = null;
    el.addEventListener('touchstart', e => { if (e.touches.length !== 1) { x0 = null; return; } x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; horiz = null; alvo.style.transition = 'none'; }, { passive: true });
    el.addEventListener('touchmove', e => {
      if (x0 == null) return;
      const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
      if (horiz === null) { if (Math.abs(mx) < 6 && Math.abs(my) < 6) return; horiz = Math.abs(mx) > Math.abs(my); }
      if (!horiz) return;
      const pode = mx < 0 ? op.temProxima() : op.temAnterior();
      dx = pode ? mx : Math.sign(mx) * 60 * (1 - 1 / (Math.abs(mx) / 60 * .6 + 1));     // na ponta: elástico
      if (!calmo()) alvo.style.transform = `translateX(${dx}px)`;
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
    el.addEventListener('touchend', () => {
      if (x0 == null) return; x0 = null;
      const vai = horiz && Math.abs(dx) > 60 && (dx < 0 ? op.temProxima() : op.temAnterior());
      if (vai) { const n = dx < 0 ? 1 : -1; alvo.style.transition = 'none'; alvo.style.transform = ''; op.ir(n); if (!calmo() && alvo.animate) alvo.animate([{ transform: `translateX(${n * 48}px)` }, { transform: 'none' }], { duration: 260, easing: CURVA }); }
      else { alvo.style.transition = 'transform .28s ' + CURVA; alvo.style.transform = ''; }
      setTimeout(() => { alvo.style.transition = ''; }, 300);
    }, { passive: true });
  };
})();
