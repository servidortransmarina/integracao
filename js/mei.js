/* Controle MEI — faturamento dos agregados (Gerenciamento financeiro e controle de notas fiscais dos agregados).
   Mesmo visual e nomes do sistema antigo; agora salva sozinho no servidor (sem Salvar/Importar/Exportar).
   Ano MEI = 24 quinzenas de 16/12 do ano anterior a 15/12. "Encerrar ano" abre o seguinte; os anos encerrados ficam para consulta. */
const Mei = {
  d: null, t: 0, ano: null, agId: null, aba: 'detalhes', raiz: null, copia: null, _ini: null, _erro: '',      // copia = data dos dados guardados no aparelho que estão na tela (null = dados de agora)
  fila: Promise.resolve(), salvando: 0,
  LIMITE: 251000, ALERTA: 230000,

  // ---------- dados ----------
  carregar(ano) {
    const s = App.sessao;
    return API.chamar('meiCarregar', ano ? { ano } : {}, { mudo: !!this.d }).then(r => {
      if (App.sessao !== s) throw new Error('A conta mudou.');
      return this.receber(r);
    });
  },
  receber(r) {
    this.d = r; this.copia = null; this.t = Date.now(); this.guardar(); this.ano = r.ano; this.LIMITE = r.limite || this.LIMITE; this.ALERTA = r.alerta || this.ALERTA;
    if (!r.agregados.some(a => a.id === this.agId)) this.agId = r.agregados.length ? r.agregados[0].id : null;
    return r;
  },
  /** Guarda no aparelho o ano aberto (o que a tela mostra ao abrir). */
  guardar() { const d = this.d; if (d && !this.copia && !d.vazio && d.ano === d.aberto) Telas.gravar('mei', d); },
  get editavel() { return !!(this.d && !this.copia && this.d.aberto === this.d.ano) && !(App.sessao && App.sessao.chefe); },
  valor(agId, n) { return this.d.valores.find(v => v.agregadoId === agId && v.n === n) || null; },
  total(agId) { return this.r2(this.d.valores.filter(v => v.agregadoId === agId).reduce((t, v) => t + (Number(v.valor) || 0), 0)); },
  notas(agId) { return this.d.valores.filter(v => v.agregadoId === agId && v.cte && v.cte.trim() && v.cte !== '0').length; },
  r2: v => Math.round((Number(v) || 0) * 100) / 100,
  moeda: v => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }),
  num2: v => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  lerValor(s) { s = String(s || '').replace(/[R$\s]/g, ''); if (!s) return 0; if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); const n = Number(s); return isFinite(n) ? n : NaN; },
  status(total) {
    if (total > this.LIMITE) return { texto: '🔴 EXCEDIDO (> R$ 251k)', classe: 'badge-danger', msg: '⚠️ ATENÇÃO: Este agregado EXCEDEU o limite de R$ 251.000,00!', caixa: 'alert-danger-box' };
    if (total >= this.ALERTA) return { texto: '⚠️ PRÓXIMO AO LIMITE', classe: 'badge-warning', msg: '⚠️ ALERTA: Este agregado atingiu R$ 230.000,00 ou mais (Próximo ao teto de R$ 251.000,00).', caixa: 'alert-warning-box' };
    return { texto: '✅ Regular', classe: 'badge-ok', msg: 'ℹ️ Situação regular (Disponível restante: ' + this.moeda(this.LIMITE - total) + ')', caixa: 'alert-normal' };
  },

  // ---------- tela ----------
  tela(aba) {
    this.aba = aba || this.aba; this.adiantarOrdem();
    this.raiz = h('div', { class: 'mei' });
    const velho = this.d && Date.now() - this.t > 60000, raiz = this.raiz;
    if (this.d && !this.copia) { this.render(); if (velho) this.carregar(this.ano).then(() => { if (this.raiz === raiz && raiz.isConnected && !this.ocupado()) this.repintar(); }).catch(() => {}); return raiz; }
    if (this.d) this.render(); else raiz.append(h('div', { class: 'mei-box mei-carregando', text: 'Carregando…' }));
    this.abrir(); return raiz;
  },
  /** Primeira abertura: a cópia do aparelho aparece na hora (só para olhar) e o servidor é consultado ao mesmo tempo. */
  abrir() {
    if (this._ini) return; const s = App.sessao; this._erro = '';
    if (this.copia) this.render();
    const ini = this._ini = this.carregar();
    const lida = this.d ? Promise.resolve() : Telas.ler('mei').then(c => {
      if (!c || this.d || this._ini !== ini || App.sessao !== s) return;
      this.d = c.d; this.copia = c.em; this.ano = c.d.ano; this.LIMITE = c.d.limite || this.LIMITE; this.ALERTA = c.d.alerta || this.ALERTA;
      if (!c.d.agregados.some(a => a.id === this.agId)) this.agId = c.d.agregados.length ? c.d.agregados[0].id : null;
      this.render();
    });
    ini.then(() => { this._ini = null; this.repintar(); }).catch(async e => {
      await lida;      // sem internet o erro vem antes da cópia: espera por ela
      if (this._ini !== ini || App.sessao !== s) return; this._ini = null;
      if (this.copia && Telas.semRede(e)) { this._erro = e.message; this.render(); return; }
      this.d = null; this.copia = null; limpar(this.raiz).append(h('div', { class: 'mei-box' }, h('b', { text: 'Não consegui abrir o Controle MEI.' }), h('p', { text: API.explicar ? API.explicar(e.message) : e.message }), h('button', { class: 'btn-action btn-blue', type: 'button', text: 'Tentar de novo', onclick: () => App.abrirAba(App.aba) }))); });
  },
  /** Ordem de compra (PDF): o arquivo dela só é baixado na primeira vez que a aba abre. */
  telaOrdem() {
    if (typeof MeiOrdem !== 'undefined') return MeiOrdem.tela();
    const raiz = h('div', { class: 'mei' }, h('div', { class: 'mei-box mei-carregando', text: 'Carregando…' }));
    this.baixarOrdem().then(() => { if (raiz.isConnected) raiz.replaceWith(MeiOrdem.tela()); }, () => { limpar(raiz).append(h('div', { class: 'mei-box' }, h('p', { text: 'Não carregou. Confira a internet.' }), h('button', { class: 'btn-action btn-blue', type: 'button', text: 'Tentar de novo', onclick: () => App.abrirAba(App.aba) }))); });
    return raiz;
  },
  /** A pessoa está digitando num campo da tabela: não redesenha por baixo dela. */
  ocupado() { const a = document.activeElement; return !!(a && this.raiz && this.raiz.contains(a) && a.tagName === 'INPUT') || !!$('.overlay.show'); },
  /** Chegaram dados novos. Se a pessoa está com uma lista (ano ou agregado) aberta, espera ela escolher ou sair: redesenhar por baixo fechava a lista na cara dela. */
  repintar() {
    const a = document.activeElement; if (!(a && a.tagName === 'SELECT' && this.raiz.contains(a))) return this.render();
    if (this._espera === a) return; this._espera = a;
    a.addEventListener('blur', () => { if (this._espera !== a) return; this._espera = null; if (this.raiz.contains(a)) setTimeout(() => { if (this.raiz.contains(a)) this.render(); }, 0); }, { once: true });
  },
  /** Com o MEI aberto, a Ordem de compra já vem por trás (só na memória): a aba abre na hora. */
  adiantarOrdem() {
    if (this._adiantou) return; this._adiantou = true;
    setTimeout(() => { const s = App.sessao; if (!s) return; this.baixarOrdem().then(() => { if (App.sessao === s && !MeiOrdem.d) return MeiOrdem.carregar(true); }).catch(() => { this._adiantou = false; }); }, 1200);
  },
  baixarOrdem() {
    if (typeof MeiOrdem !== 'undefined') return Promise.resolve();
    return this._arqOrdem || (this._arqOrdem = new Promise((ok, ruim) => { const el = document.createElement('script'); el.src = 'js/mei-ordem.js?v=' + Online.VERSAO; el.onload = ok; el.onerror = () => { el.remove(); this._arqOrdem = null; ruim(new Error('Não carregou. Confira a internet.')); }; document.head.appendChild(el); }));
  },
  render() {
    this._espera = null; const r = limpar(this.raiz), d = this.d;
    if (d.vazio) { r.append(this.telaVazia()); return; }
    r.append(this.cabecalho());
    if (this.aba === 'resumo') r.append(this.telaResumo()); else r.append(this.telaDetalhes());
    if (this.copia) r.append(Telas.faixa(this.copia, this._erro, () => this.abrir()));
  },

  cabecalho() {
    const d = this.d, anoInfo = d.anos.find(a => a.ano === d.ano) || {};
    const selAno = h('select', { id: 'meiAno', 'aria-label': 'Ano', disabled: this.copia ? true : null, onchange: () => { this.carregar(Number(selAno.value)).then(() => this.render()).catch(e => toast(e.message, true)); } },
      ...d.anos.map(a => h('option', { value: a.ano, text: a.ano + (a.status === 'ABERTO' ? ' (aberto)' : ' (encerrado)') })));
    selAno.value = d.ano;
    const ags = d.agregados, sel = h('select', { id: 'agregadoSelect', onchange: () => { this.agId = sel.value; this.render(); } }, ...ags.map(a => h('option', { value: a.id, text: a.nome })));
    if (this.agId) sel.value = this.agId;
    const acoes = h('div', { class: 'actions-group' });
    if (this.editavel) {
      acoes.append(h('button', { class: 'btn-action btn-purple', type: 'button', onclick: () => this.novoAgregado() }, '➕ Novo Agregado'));
      acoes.append(h('button', { class: 'btn-action btn-orange', type: 'button', id: 'meiEncerrar', onclick: () => this.encerrar() }, '🔒 Encerrar ano ' + d.ano));
    } else if (!this.copia && App.sessao.perfil === 'master' && anoInfo.status === 'ENCERRADO' && d.aberto === d.ano + 1) {
      acoes.append(h('button', { class: 'btn-action btn-blue', type: 'button', onclick: () => this.reabrir() }, '↩️ Reabrir ' + d.ano));
    }
    const painel = h('div', { class: 'control-panel' },
      h('div', { class: 'mei-titulo' }, h('h1', { text: '🚛 Controle MEI - Agregados ' + d.ano }), h('div', { class: 'subtitle', text: 'Gerenciamento financeiro e controle de notas fiscais dos agregados' })),
      h('div', { class: 'mei-filtros' },
        h('label', { class: 'agregado-select-container mei-ano' }, h('span', { text: 'Ano:' }), selAno),
        this.aba === 'detalhes' ? h('label', { class: 'agregado-select-container', id: 'agregadoSelectArea' }, h('span', { text: 'Agregado:' }), sel) : null),
      acoes);
    const out = h('div', {}, painel);
    if (anoInfo.status === 'ENCERRADO') out.append(h('div', { class: 'mei-encerrado' }, '📁 Ano ' + d.ano + ' encerrado' + (anoInfo.encerradoEm ? ' em ' + String(anoInfo.encerradoEm).slice(0, 10).split('-').reverse().join('/') : '') + (anoInfo.encerradoPor ? ' por ' + anoInfo.encerradoPor : '') + ' — somente consulta.'));
    return out;
  },

  /* ---- 📋 Visão Detalhada: 24 quinzenas em 2 colunas de 12, total ao lado ---- */
  telaDetalhes() {
    const d = this.d, ag = d.agregados.find(a => a.id === this.agId);
    if (!ag) return h('div', { class: 'mei-box' }, h('p', { text: 'Nenhum agregado cadastrado ainda.' }), this.editavel ? h('button', { class: 'btn-action btn-purple', type: 'button', onclick: () => this.novoAgregado() }, '➕ Novo Agregado') : null);
    const tabela = (lista) => h('div', { class: 'table-responsive' }, h('table', { class: 'mei-tab' },
      h('thead', {}, h('tr', {}, h('th', { class: 'c-n', text: 'Nº' }), h('th', { text: 'Período' }), h('th', { class: 'c-pag', text: 'Pagamento' }), h('th', { class: 'c-cte', text: 'CTE / NF' }), h('th', { class: 'c-val', text: 'Valor (R$)' }))),
      h('tbody', {}, ...lista.map(p => this.linha(ag, p)))));
    const ps = d.periodos;
    const total = this.total(ag.id), st = this.status(total);
    const card = h('div', { class: 'total-card', id: 'meiTotal' },
      h('h3', { id: 'totalLabelAgregado', text: 'VALOR TOTAL ACUMULADO EM ' + d.ano + ' - ' + ag.nome }),
      h('div', { class: 'amount', id: 'valorTotalDisplay', text: this.moeda(total) }),
      h('div', { class: 'mei-mini' }, h('span', {}, h('b', { text: String(this.notas(ag.id)) }), ' notas emitidas'), h('span', {}, h('b', { text: Math.min(999, Math.round(total / this.LIMITE * 100)) + '%' }), ' do teto')),
      h('div', { class: 'mei-barra', 'aria-hidden': 'true' }, h('i', { style: 'width:' + Math.min(100, total / this.LIMITE * 100) + '%', class: st.classe })),
      h('div', { id: 'alertaDetalheContainer' }, h('div', { class: 'alert-box-detalhe ' + st.caixa, text: st.msg })));
    return h('div', { class: 'mei-det' }, h('div', { class: 'mei-cols' }, tabela(ps.slice(0, 12)), tabela(ps.slice(12))), h('div', { class: 'mei-lado' }, card));
  },
  linha(ag, p) {
    const v = this.valor(ag.id, p.n) || { cte: '', valor: 0 }, ed = this.editavel;
    const cte = h('input', { type: 'text', class: 'mei-cte', value: v.cte || '', maxlength: 40, placeholder: 'CTE / NF', 'aria-label': 'CTE / NF da quinzena ' + p.n, disabled: ed ? null : true });
    const val = h('input', { type: 'text', inputmode: 'decimal', class: 'mei-val', value: this.num2(v.valor), 'aria-label': 'Valor da quinzena ' + p.n, disabled: ed ? null : true });
    const tr = h('tr', { dataset: { n: p.n } },
      h('td', { class: 'c-n' }, h('strong', { text: String(p.n) })),
      h('td', { class: 'c-per', text: p.periodo, dataset: { pag: p.pagamento } }), h('td', { class: 'c-pag', text: p.pagamento }),
      h('td', { class: 'c-cte' }, cte), h('td', { class: 'c-val' }, val));
    cte.onchange = () => this.salvar(ag.id, p.n, { cte: cte.value.trim() }, tr);
    val.onfocus = () => { if (!this.lerValor(val.value)) val.value = ''; setTimeout(() => { try { val.select(); } catch (e) {} }, 0); };
    val.onblur = () => { const n = this.lerValor(val.value); val.value = this.num2(isNaN(n) ? (this.valor(ag.id, p.n) || {}).valor : n); };
    val.onchange = () => { const n = this.lerValor(val.value); if (isNaN(n) || n < 0) { toast('Valor inválido. Use só números, ex.: 8317,60', true); val.value = this.num2((this.valor(ag.id, p.n) || {}).valor); return; } this.salvar(ag.id, p.n, { valor: this.r2(n) }, tr); };
    [cte, val].forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const todos = $$('input.mei-cte, input.mei-val', this.raiz), k = todos.indexOf(i); i.blur(); const prox = todos[k + 2] || null; if (prox) prox.focus(); } }));
    return tr;
  },
  /** Salva na hora (fila: um de cada vez, na ordem em que foram digitados). O total e o alerta mudam sem esperar o servidor. */
  salvar(agId, n, campos, tr) {
    const d = this.d, ano = d.ano; let v = this.valor(agId, n);
    const antes = v ? Object.assign({}, v) : null;
    if (!v) { v = { agregadoId: agId, n, cte: '', valor: 0 }; d.valores.push(v); }
    Object.assign(v, campos); this.atualizarTotais();
    if (tr) { tr.classList.remove('mei-ok', 'mei-erro'); tr.classList.add('mei-salvando'); }
    this.salvando++;
    this.fila = this.fila.then(() => API.chamar('meiSalvar', Object.assign({ ano, agregadoId: agId, n }, campos), { mudo: true }))
      .then(() => { if (tr) { tr.classList.remove('mei-salvando'); tr.classList.add('mei-ok'); setTimeout(() => tr.classList.remove('mei-ok'), 1600); } if (typeof MeiPainel !== 'undefined') MeiPainel.reiniciar(); this.guardar(); })
      .catch(e => { if (antes) Object.assign(v, antes); else d.valores.splice(d.valores.indexOf(v), 1); this.atualizarTotais(); if (tr) { tr.classList.remove('mei-salvando'); tr.classList.add('mei-erro'); }
        toast('Não salvou a quinzena ' + n + ': ' + (e.message || e), true); if (!this.ocupado()) this.render(); })
      .then(() => { this.salvando--; });
    return this.fila;
  },
  atualizarTotais() {
    const ag = this.d.agregados.find(a => a.id === this.agId), card = $('#meiTotal', this.raiz); if (!ag || !card) return;
    const total = this.total(ag.id), st = this.status(total);
    $('#valorTotalDisplay', card).textContent = this.moeda(total);
    const mini = $$('.mei-mini b', card); if (mini[0]) mini[0].textContent = String(this.notas(ag.id)); if (mini[1]) mini[1].textContent = Math.min(999, Math.round(total / this.LIMITE * 100)) + '%';
    const bar = $('.mei-barra i', card); if (bar) { bar.style.width = Math.min(100, total / this.LIMITE * 100) + '%'; bar.className = st.classe; }
    const al = $('#alertaDetalheContainer', card); limpar(al).append(h('div', { class: 'alert-box-detalhe ' + st.caixa, text: st.msg }));
  },

  /* ---- 📊 Lista Geral & Totais ---- */
  telaResumo() {
    const d = this.d; let totalGeral = 0;
    const linhas = d.agregados.map((a, i) => {
      const tot = this.total(a.id), st = this.status(tot); totalGeral += tot;
      return h('tr', { class: 'mei-clicavel', tabindex: 0, title: 'Abrir a visão detalhada', onclick: () => this.abrirAgregado(a.id), onkeydown: e => { if (e.key === 'Enter') this.abrirAgregado(a.id); } },
        h('td', {}, h('strong', { text: String(i + 1) })), h('td', { class: 'c-nome', text: a.nome }), h('td', { text: String(this.notas(a.id)) }),
        h('td', { class: 'c-tot', text: this.moeda(tot) }), h('td', {}, h('span', { class: 'badge-status ' + st.classe, text: st.texto })));
    });
    return h('div', { class: 'mei-res' },
      h('div', { class: 'table-responsive' }, h('table', { class: 'mei-tab mei-tab-res' },
        h('thead', {}, h('tr', {}, h('th', { class: 'c-n', text: '#' }), h('th', { class: 'c-nome', text: 'Nome do Agregado' }), h('th', { text: 'Qtd. Notas Emitidas' }), h('th', { text: 'Total Faturado (R$)' }), h('th', { text: 'Status / Limite MEI (R$ 251k)' }))),
        h('tbody', { id: 'tabelaResumoBody' }, ...linhas))),
      h('div', { class: 'mei-lado' }, h('div', { class: 'total-card' }, h('h3', { text: 'TOTAL GERAL DE TODOS OS AGREGADOS EM ' + d.ano }), h('div', { class: 'amount', id: 'valorTotalGeralDisplay', text: this.moeda(totalGeral) }),
        h('div', { class: 'mei-mini' }, h('span', {}, h('b', { text: String(d.agregados.length) }), ' agregados'), h('span', {}, h('b', { text: String(d.agregados.filter(a => this.total(a.id) >= this.ALERTA).length) }), ' perto do teto')))));
  },
  abrirAgregado(id) { this.agId = id; App.abrirAba('mei-detalhes'); window.scrollTo(0, 0); },

  /* ---- ações ---- */
  novoAgregado() {
    const inp = h('input', { type: 'text', id: 'nomeNovoAgregado', placeholder: 'Ex: JOÃO DA SILVA', maxlength: 60, autocomplete: 'off' }), msg = h('div', { class: 'msg' });
    const ok = h('button', { class: 'btn-action', type: 'button', text: 'Cadastrar' });
    const m = abrirModal('Cadastrar Novo Agregado', h('div', { class: 'mei-modal' }, h('label', { for: 'nomeNovoAgregado', text: 'Nome do Agregado / MEI:' }), inp, msg,
      h('div', { class: 'modal-buttons' }, h('button', { class: 'btn-action btn-orange', type: 'button', text: 'Cancelar', onclick: () => m.fechar() }), ok)), { centro: true });
    const ir = async () => {
      const nome = inp.value.trim().toUpperCase(); if (!nome) return mensagem(msg, 'Por favor, digite o nome do agregado.');
      if (this.d.agregados.some(a => a.nome === nome)) return mensagem(msg, 'Este agregado já está cadastrado no sistema.');
      ok.disabled = true; ok.textContent = 'Cadastrando…';
      try { const r = await API.chamar('meiNovoAgregado', { nome }); this.agId = r.id; await this.carregar(this.ano); m.fechar(); toast('Agregado "' + r.nome + '" cadastrado com sucesso!'); App.abrirAba('mei-detalhes'); }
      catch (e) { ok.disabled = false; ok.textContent = 'Cadastrar'; mensagem(msg, e.message); }
    };
    ok.onclick = ir; inp.addEventListener('keydown', e => { if (e.key === 'Enter') ir(); });
    setTimeout(() => inp.focus(), 50);
  },
  async encerrar() {
    const d = this.d, ano = d.ano, prox = ano + 1;
    if (this.salvando) { toast('Espere terminar de salvar…'); await this.fila; }
    const ok = h('button', { class: 'btn-action btn-orange', type: 'button', text: 'Encerrar ' + ano }), msg = h('div', { class: 'msg' });
    const m = abrirModal('Encerrar o ano ' + ano + '?', h('div', { class: 'mei-modal' },
      h('p', {}, 'Os valores de ', h('b', { text: String(ano) }), ' ficam guardados para consulta e não podem mais ser alterados.'),
      h('p', {}, 'Abre o ano ', h('b', { text: String(prox) }), ': de ', h('b', { text: '16/12/' + ano }), ' a ', h('b', { text: '15/12/' + prox }), ', com todos os agregados zerados.'),
      msg, h('div', { class: 'modal-buttons' }, h('button', { class: 'btn-action btn-blue', type: 'button', text: 'Cancelar', onclick: () => m.fechar() }), ok)), { centro: true });
    if (window.Toque) Toque.pronto(m.el, ok, m.el.querySelector('.modal-buttons .btn-blue'), true);
    ok.onclick = async () => {
      ok.disabled = true; ok.textContent = 'Encerrando…';
      try { await API.chamar('meiEncerrarAno', { ano }); await this.carregar(prox); m.fechar(); if (typeof MeiPainel !== 'undefined') MeiPainel.reiniciar(); toast('Ano ' + ano + ' encerrado. Agora é ' + prox + '.'); this.render(); }
      catch (e) { ok.disabled = false; ok.textContent = 'Encerrar ' + ano; mensagem(msg, e.message); }
    };
  },
  async reabrir() {
    const ano = this.d.ano;
    try { await API.chamar('meiReabrirAno', { ano }); await this.carregar(ano); if (typeof MeiPainel !== 'undefined') MeiPainel.reiniciar(); toast('Ano ' + ano + ' reaberto.'); this.render(); }
    catch (e) { toast(e.message, true); }
  },

  /* ---- vazio: importar o backup do sistema antigo (uma vez) ---- */
  telaVazia() {
    const inp = h('input', { type: 'file', accept: '.json,application/json', hidden: true }), msg = h('div', { class: 'msg' });
    const bt = h('button', { class: 'btn-action btn-orange', type: 'button', onclick: () => inp.click() }, '📤 Importar Backup do sistema antigo');
    inp.onchange = () => {
      const f = inp.files && inp.files[0]; inp.value = ''; if (!f) return;
      if (f.size > 1500000) return mensagem(msg, 'Arquivo grande demais para ser o backup do Controle MEI.');
      const fr = new FileReader();
      fr.onload = async () => {
        let dados; try { dados = JSON.parse(fr.result); } catch (e) { return mensagem(msg, 'Esse arquivo não é um backup do Controle MEI.'); }
        bt.disabled = true; bt.textContent = 'Importando…';
        try { const r = await API.chamar('meiImportar', { dados }); this.agId = null; await this.carregar(); toast('Backup importado: ' + r.agregados + ' agregados.'); this.render(); }
        catch (e) { bt.disabled = false; bt.textContent = '📤 Importar Backup do sistema antigo'; mensagem(msg, e.message); }
      };
      fr.readAsText(f);
    };
    return h('div', { class: 'mei-box mei-vazio' },
      h('h1', { text: '🚛 Controle MEI - Agregados' }),
      h('p', { text: 'O Controle MEI ainda está vazio. Traga os dados do sistema antigo:' }),
      h('ol', {}, h('li', {}, 'No sistema antigo, clique em ', h('b', { text: '📥 Exportar Backup' }), '.'), h('li', {}, 'Aqui, clique no botão abaixo e escolha o arquivo ', h('b', { text: 'controle_mei_2026_backup.json' }), '.')),
      h('p', { class: 'hint', text: 'O backup só pode ser importado uma vez. Depois disso tudo salva sozinho.' }),
      msg, h('div', { class: 'actions-group' }, bt, this.editavel ? h('button', { class: 'btn-action btn-purple', type: 'button', onclick: () => this.novoAgregado() }, '➕ Começar do zero (Novo Agregado)') : null), inp);
  },
  reiniciar() { this.d = null; this.copia = null; this._ini = null; this._erro = ''; this.agId = null; this._espera = null; this._adiantou = false; if (typeof MeiOrdem !== 'undefined') MeiOrdem.reiniciar(); }
};

/* Painel: aviso de agregado perto do teto do MEI (a partir de R$ 230 mil no ano aberto). Carrega sob demanda, em segundo plano. */
const MeiPainel = {
  item: null, estado: '',
  garantir() {
    if (!(App.sessao && (App.sessao.sistemas || []).indexOf('mei') >= 0) || this.estado) return;
    this.estado = 'carregando';
    const S = App.sessao, d0 = Mei.d && !Mei.copia && Mei.d.ano === Mei.d.aberto ? Mei.d : null;
    (d0 ? Promise.resolve(d0) : API.chamar('meiCarregar', {}, { fundo: true })).then(c => {
      if (App.sessao !== S) return; if (!d0 && !Mei.d && !Mei._ini) Mei.receber(c);
      const lim = c.limite || Mei.LIMITE, tot = {}; if (c.ano === c.aberto) c.valores.forEach(v => { tot[v.agregadoId] = Mei.r2((tot[v.agregadoId] || 0) + (Number(v.valor) || 0)); });
      const r = { ano: c.aberto, lista: c.agregados.filter(a => tot[a.id] >= (c.alerta || Mei.ALERTA)).map(a => ({ id: a.id, nome: a.nome, total: tot[a.id], excedido: tot[a.id] > lim })).sort((a, b) => b.total - a.total) };
      const l = r.lista, exc = l.filter(x => x.excedido).length;
      this.item = l.length ? {
        nivel: exc ? 'bad' : 'warn', sis: 'mei', ic: '🚛', origem: 'Controle MEI', ordem: 4, k: 'mei:teto:' + r.ano, ids: [].concat(...l.map(x => x.excedido ? [String(x.id), x.id + '!'] : [String(x.id)])),
        t: l.length + (l.length > 1 ? ' agregados perto do teto do MEI' : ' agregado perto do teto do MEI') + (exc ? ' (' + exc + (exc > 1 ? ' excederam)' : ' excedeu)') : ''),
        p: l.slice(0, 4).map(x => x.nome + ': ' + Mei.moeda(x.total)).join(' · ') + (l.length > 4 ? ' e mais ' + (l.length - 4) + '.' : '.') + ' Teto: R$ 251.000,00.',
        acao: () => { if (Mei.d && Mei.d.ano !== r.ano) Mei.reiniciar(); if (l.length === 1) { Mei.agId = l[0].id; App.abrirAba('mei-detalhes'); } else App.abrirAba('mei-resumo'); }
      } : null;
      this.estado = 'ok'; if (this.item && App.aba === 'inicio') App.abrirAba('inicio');      // sem aviso, não redesenha o Painel à toa
    }).catch(() => { this.estado = 'ok'; });
  },
  reiniciar() { this.item = null; this.estado = ''; }
};
