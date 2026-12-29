/* Controle MEI › Ordem de compra em PDF (o modelo que era feito no Word).
   Só é baixado quando a aba abre. O PDF é montado aqui no aparelho, sem biblioteca e sem servidor: sai na hora e não ocupa o sistema.
   No servidor ficam o cadastro de cada MEI e o histórico das ordens (só os dados, por 6 meses; o PDF é refeito aqui). */
const MeiOrdem = {
  d: null, raiz: null, agId: '', per: '', rasc: {}, hist: null, verTudo: false,
  CAMPOS: [['razao', 'Nome que sai na nota', 52, 'Ex.: JOÃO DA SILVA - M.E.I'], ['cnpj', 'CNPJ', 18], ['ie', 'Inscrição estadual', 25], ['endereco', 'Rua e número', 48], ['bairro', 'Bairro', 40], ['cep', 'CEP', 10], ['cidade', 'Cidade/UF', 32, 'Ex.: IBIRITÉ/MG'], ['fone', 'Telefone', 25], ['placa', 'Placa do veículo', 8]],
  br: iso => String(iso || '').split('-').reverse().join('/'),
  carregar(mudo) {
    if (this._car) return this._car; const s = App.sessao;
    return this._car = API.chamar('meiOrdemDados', {}, { mudo: !!mudo || !!this.d }).then(r => { if (App.sessao !== s) throw new Error('A conta mudou.'); this.d = r; if (!r.periodos.some(p => p.de === this.per)) this.per = r.atual; return r; }).finally(() => { this._car = null; });
  },
  reiniciar() { this._car = null; this.d = null; this.agId = ''; this.per = ''; this.rasc = {}; this.hist = null; this.verTudo = false; },
  feita(id) { return !!(this.hist && this.hist.some(o => o.agregadoId === id && o.de === this.per)); },

  // ---------- tela ----------
  tela() {
    const raiz = this.raiz = h('div', { class: 'mei' });
    if (this.d) { this.render(); return raiz; }
    raiz.append(h('div', { class: 'mei-box mei-carregando', text: 'Carregando…' }));
    this.carregar().then(() => { if (this.raiz === raiz) this.render(); }).catch(e => { limpar(raiz).append(h('div', { class: 'mei-box' }, h('b', { text: 'Não consegui abrir a ordem de compra.' }), h('p', { text: e.message }), h('button', { class: 'btn-action btn-blue', type: 'button', text: 'Tentar de novo', onclick: () => App.abrirAba(App.aba) }))); });
    return raiz;
  },
  get ag() { return this.d.agregados.find(a => a.id === this.agId) || null; },
  get periodo() { return this.d.periodos.find(p => p.de === this.per); },
  /** O que já foi digitado para este funcionário nesta quinzena (fica enquanto o painel estiver aberto). */
  rascunho() { const k = this.agId + '|' + this.per; return this.rasc[k] || (this.rasc[k] = { numero: '', emissao: this.periodo.pagamento, entregas: '', valor: '' }); },
  render() {
    const r = limpar(this.raiz), d = this.d, ag = this.ag, leitura = !!(App.sessao && App.sessao.chefe);
    const selP = h('select', { id: 'moPeriodo', onchange: () => { this.per = selP.value; this.render(); } }, ...d.periodos.map(p => h('option', { value: p.de, text: this.br(p.de).slice(0, 5) + ' a ' + this.br(p.ate) + ' · paga ' + this.br(p.pagamento).slice(0, 5) })));
    selP.value = this.per;
    const selA = h('select', { id: 'moAgregado', onchange: () => { this.agId = selA.value; this.render(); } }, h('option', { value: '', text: 'Escolha o funcionário' }),
      ...d.agregados.map(a => h('option', { value: a.id, text: this.rotulo(a) })));
    selA.value = this.agId;
    r.append(h('div', { class: 'control-panel' },
      h('div', { class: 'mei-titulo' }, h('h1', { text: '🧾 Ordem de compra' }), h('div', { class: 'subtitle', text: 'O período vale para todos. O resto é de cada funcionário.' })),
      h('div', { class: 'mei-filtros' }, h('label', { class: 'agregado-select-container' }, h('span', { text: 'Período:' }), selP), h('label', { class: 'agregado-select-container' }, h('span', { text: 'Funcionário:' }), selA))));
    const hist = this.caixaHist = h('div', { class: 'mei-box mo-hist' });
    if (!ag) { r.append(h('div', { class: 'mei-box' }, d.agregados.length ? 'Escolha o funcionário para preencher a ordem.' : 'Nenhum agregado cadastrado ainda. Cadastre na Visão Detalhada.'), hist); this.pintarHist(); return; }

    const cad = h('div', { class: 'mei-box mo-cad' }, h('h2', { text: 'Cadastro' }));
    if (ag.cnpj) cad.append(h('dl', {}, ...this.CAMPOS.filter(c => ag[c[0]]).map(c => [h('dt', { text: c[1] }), h('dd', { text: ag[c[0]] })])));
    else cad.append(h('p', { text: 'Falta o cadastro de ' + ag.nome + '. É feito uma vez só.' }));
    if (!leitura) cad.append(h('button', { class: 'btn-action ' + (ag.cnpj ? 'btn-blue' : 'btn-orange'), type: 'button', id: 'moCadastro', text: ag.cnpj ? 'Alterar cadastro' : 'Fazer o cadastro', onclick: () => this.cadastro(ag) }));

    const x = this.rascunho(), msg = h('div', { class: 'msg' }), pronto = h('div', { class: 'mo-pronto' });
    const campo = (k, rotulo, op) => h('label', { class: 'mo-campo' }, h('span', { text: rotulo }), h('input', Object.assign({ id: 'mo_' + k, value: x[k], autocomplete: 'off', oninput: e => { x[k] = e.target.value; limpar(pronto); } }, op)));
    const form = h('form', { class: 'mei-box mo-form', novalidate: true, onsubmit: e => { e.preventDefault(); this.gerar(ag, x, msg, pronto); } }, h('h2', { text: ag.nome }),
      h('div', { class: 'mo-campos' },
        campo('numero', 'Nº da ordem de compra', { type: 'text', maxlength: 20, placeholder: 'FR0007425', onblur: e => { x.numero = e.target.value = this.numero(e.target.value); } }),
        campo('emissao', 'Emissão', { type: 'date' }),
        campo('entregas', 'Total de entregas', { type: 'text', maxlength: 40, placeholder: '69 + EXTRA' }),
        campo('valor', 'Preço total (R$)', { type: 'text', inputmode: 'decimal', maxlength: 16, placeholder: '0,00', onblur: e => { const v = Mei.lerValor(e.target.value); if (v > 0) x.valor = e.target.value = Mei.num2(v); } })),
      msg, h('button', { class: 'btn-action', type: 'submit', id: 'moGerar', disabled: !ag.cnpj, text: 'Confirmar e gerar PDF' }), pronto);
    r.append(h('div', { class: 'mo-grade' }, form, cad), hist); this.pintarHist();
  },
  rotulo(a) { return (this.feita(a.id) ? '✓ ' : '') + a.nome + (a.cnpj ? '' : ' (sem cadastro)'); },
  /** "7425" vira "FR0007425"; o que já vem com letras fica como foi digitado. */
  numero(v) { v = String(v || '').trim().toUpperCase(); return /^\d{1,7}$/.test(v) ? 'FR' + v.padStart(7, '0') : v; },

  gerar(ag, x, msg, pronto) {
    const o = { numero: this.numero(x.numero), emissao: x.emissao, entregas: x.entregas.trim().toUpperCase().replace(/\s+/g, ' '), valor: Mei.r2(Mei.lerValor(x.valor)) }, erro = (t, id) => { mensagem(msg, t); $('#mo_' + id).focus(); };
    limpar(pronto); mensagem(msg, '');
    if (!o.numero) return erro('Digite o número da ordem de compra.', 'numero');
    if (!/^20\d\d-\d\d-\d\d$/.test(o.emissao)) return erro('Confira a data de emissão.', 'emissao');
    if (o.emissao < this.periodo.de) return erro('A emissão está antes da quinzena. Confira o mês e o ano.', 'emissao');
    if (!o.entregas) return erro('Digite o total de entregas.', 'entregas');
    if (!(o.valor > 0 && o.valor < 10000000)) return erro('Confira o preço total.', 'valor');
    const p = this.periodo, arq = this.arquivo(ag, o, p);
    this.entregar(pronto, arq);
    if (!(App.sessao && App.sessao.chefe)) this.guardar({ agregadoId: ag.id, numero: o.numero, emissao: o.emissao, entregas: o.entregas, valor: o.valor, de: p.de, ate: p.ate }, pronto);
  },
  /** Monta o PDF e o nome do arquivo. */
  arquivo(ag, o, p) {
    const limpo = t => t.replace(/[^\wÀ-ú .-]/g, '').trim(), nome = limpo('ORDEM ' + o.numero + ' - ' + ag.nome + ' - ' + this.br(p.de).slice(0, 5).replace('/', '-') + ' a ' + this.br(p.ate).replace(/\//g, '-')) + '.pdf';
    return { nome, blob: new Blob([this.pdf(this.linhas(ag, o, p, this.d.tomador), nome.slice(0, -4))], { type: 'application/pdf' }) };
  },
  /** Mostra os botões do PDF dentro de "onde" (no PC já baixa sozinho). */
  entregar(onde, arq) {
    const nome = arq.nome; limpar(onde); if (onde._url) URL.revokeObjectURL(onde._url);
    const url = onde._url = URL.createObjectURL(arq.blob), baixar = h('a', { class: 'btn-action btn-blue', href: url, download: nome, text: 'Baixar' });
    onde.append(h('b', { text: '✅ PDF pronto: ' + nome }), h('div', { class: 'actions-group' }, h('a', { class: 'btn-action btn-blue', href: url, target: '_blank', rel: 'noopener', text: 'Abrir o PDF' }), baixar));
    let f = null; try { f = new File([arq.blob], nome, { type: 'application/pdf' }); } catch (e) {}
    const toque = matchMedia('(pointer:coarse)').matches;
    if (toque && f && navigator.canShare && navigator.canShare({ files: [f] })) onde.lastChild.append(h('button', { class: 'btn-action', type: 'button', text: 'Enviar', onclick: () => navigator.share({ files: [f], title: nome }).catch(() => {}) }));
    if (!toque) baixar.click();                    // no PC já baixa; no celular a pessoa escolhe abrir, baixar ou enviar
  },

  // ---------- histórico (6 meses) ----------
  /** Guarda por trás, sem segurar o PDF. Se falhar, avisa e deixa tentar de novo. */
  guardar(dados, onde) {
    return API.chamar('meiOrdemGuardar', dados, { mudo: true }).then(r => { if (this.hist) this.hist = [r.ordem].concat(this.hist.filter(x => x.id !== r.ordem.id)); this.pintarHist(); this.naVisao(r, dados, onde); }).catch(e => {
      const b = h('button', { class: 'btn-action btn-orange', type: 'button', text: 'Guardar no histórico', onclick: () => { b.remove(); this.guardar(dados, onde); } });
      if (onde.isConnected && onde.lastChild) onde.lastChild.append(b); toast('O PDF saiu, mas não ficou no histórico: ' + e.message, true);
    });
  },
  /** O servidor já levou o valor para a quinzena na Visão Detalhada. Aqui: mostra o que aconteceu, ou pergunta se lá havia outro valor. */
  naVisao(r, dados, onde) {
    const v = r.visao; if (!v) return; const q = this.br(dados.de).slice(0, 5) + ' a ' + this.br(dados.ate), nome = r.ordem.ag.nome;
    if (v.situacao === 'conflito') return this.perguntar(v, dados, onde, q, nome);
    if (v.situacao === 'preenchido' || v.situacao === 'igual') {
      const M = Mei.d; if (M && !Mei.copia && M.ano === v.ano) { const x = Mei.valor(dados.agregadoId, v.n); if (x) x.valor = v.valor; else M.valores.push({ agregadoId: dados.agregadoId, n: v.n, cte: '', valor: v.valor }); Mei.guardar(); }
      MeiPainel.reiniciar();
    }
    const T = { preenchido: '✅ Visão Detalhada preenchida: ' + q + ' = ' + Mei.moeda(v.valor) + '.' + (v.temCte ? '' : ' Falta só o CTE/NF.'), igual: '✅ A Visão Detalhada já está com ' + Mei.moeda(v.valor) + ' em ' + q + '.', mantido: 'A Visão Detalhada ficou com ' + Mei.moeda(v.valor) + ' em ' + q + '.', futuro: '⚠️ ' + q + ' é do ano ' + v.ano + ', que ainda não foi aberto: o valor não foi para a Visão Detalhada. Lance quando ele abrir.', encerrado: '⚠️ O ano ' + v.ano + ' está encerrado: a Visão Detalhada não mudou.' }[v.situacao];
    if (!T) return; const a = $('.mo-visao', onde); if (a) a.remove(); if (onde.isConnected && onde.firstChild) onde.append(h('p', { class: 'mo-visao', role: 'status', text: T })); else toast(T);
  },
  perguntar(v, dados, onde, q, nome) {
    const ir = modo => { m.fechar(); this.guardar(Object.assign({}, dados, { modo, visto: v.atual }), onde); };
    const m = abrirModal('Essa quinzena já tem valor', h('div', { class: 'mei-modal' },
      h('p', {}, h('b', { text: nome }), ', ' + q + ':'), h('p', {}, 'Na Visão Detalhada está ', h('b', { text: Mei.moeda(v.atual) }), '. A ordem ' + dados.numero + ' é de ', h('b', { text: Mei.moeda(dados.valor) }), '.'),
      h('div', { class: 'modal-buttons mo-escolha' }, h('button', { class: 'btn-action', type: 'button', text: 'Trocar por ' + Mei.moeda(dados.valor), onclick: () => ir('trocar') }), h('button', { class: 'btn-action btn-blue', type: 'button', text: 'Somar: ' + Mei.moeda(v.soma), onclick: () => ir('somar') }), h('button', { class: 'btn-action btn-orange', type: 'button', text: 'Deixar ' + Mei.moeda(v.atual), onclick: () => ir('deixar') }))), { centro: true });
    if (window.Toque) { const b = m.el.querySelectorAll('.mo-escolha button'); Toque.pronto(m.el, b[0], b[2], true); }
  },
  carregarHist() {
    if (this._vindo) return; this._vindo = true; this._erroHist = '';
    API.chamar('meiOrdemHistorico', {}, { mudo: true }).then(r => { this.hist = r.ordens; }).catch(e => { this._erroHist = e.message; }).then(() => { this._vindo = false; this.pintarHist(); });
  },
  /** Com um funcionário escolhido, só as dele; sem escolher, de todos. */
  pintarHist() {
    const c = this.caixaHist; if (!c) return; const ag = this.ag; limpar(c).append(h('h2', { text: 'Histórico' + (ag ? ' de ' + ag.nome : '') }), h('p', { class: 'subtitle', text: 'As ordens ficam aqui por 6 meses e depois são apagadas.' }));
    if (!this.hist) {
      if (this._erroHist) c.append(h('p', { text: 'Não carregou: ' + this._erroHist }), h('button', { class: 'btn-action btn-blue', type: 'button', text: 'Tentar de novo', onclick: () => { this._erroHist = ''; this.pintarHist(); } }));
      else { c.append(h('p', { text: 'Carregando…' })); this.carregarHist(); }
      return;
    }
    const sel = $('#moAgregado', this.raiz), rot = () => Array.from(sel.options).forEach(op => { const a = this.d.agregados.find(x => x.id === op.value), t = a && this.rotulo(a); if (a && op.textContent !== t) op.textContent = t; });
    if (sel) { if (document.activeElement === sel) sel.addEventListener('blur', rot, { once: true }); else rot(); }      // com a lista aberta, os ✓ esperam: mexer nela por baixo embaralhava as opções
    const l = this.hist.filter(o => !ag || o.agregadoId === ag.id), mostra = this.verTudo ? l : l.slice(0, 20);
    if (!l.length) { c.append(h('p', { text: 'Nenhuma ordem gerada ainda.' })); return; }
    c.append(h('ul', {}, ...mostra.map(o => {
      const onde = h('div', { class: 'mo-pronto' });
      return h('li', {}, h('div', { class: 'mo-hl' },
        h('div', { class: 'mo-hq' }, h('b', { text: o.numero + (ag ? '' : ' · ' + o.ag.nome) }), h('span', { text: this.br(o.de).slice(0, 5) + ' a ' + this.br(o.ate) + ' · ' + o.entregas + ' entregas' }), h('small', { text: 'Gerada em ' + this.br(o.geradaEm.slice(0, 10)) + ' às ' + o.geradaEm.slice(11, 16) + (o.geradaPor ? ' por ' + o.geradaPor : '') })),
        h('b', { class: 'mo-hv', text: Mei.moeda(o.valor) }),
        h('button', { class: 'btn-action btn-blue', type: 'button', text: 'PDF', 'aria-label': 'Gerar de novo o PDF da ordem ' + o.numero, onclick: () => this.entregar(onde, this.arquivo(o.ag, o, o)) })), onde);
    })));
    if (l.length > mostra.length) c.append(h('button', { class: 'btn-action btn-blue', type: 'button', text: 'Mostrar todas (' + l.length + ')', onclick: () => { this.verTudo = true; this.pintarHist(); } }));
  },

  // ---------- cadastro (uma vez por funcionário) ----------
  cadastro(ag) {
    const inp = {}, msg = h('div', { class: 'msg' }), ok = h('button', { class: 'btn-action', type: 'submit', text: 'Salvar cadastro' });
    const arq = h('input', { type: 'file', accept: '.docx', hidden: true, id: 'moWord', onchange: async () => {
      const f = arq.files[0]; arq.value = ''; if (!f) return;
      try { const r = await this.lerWord(f); this.CAMPOS.forEach(c => { if (r[c[0]]) inp[c[0]].value = r[c[0]]; }); mensagem(msg, 'Li os dados de ' + r.razao + '. Confira e salve.', 'ok'); }
      catch (e) { mensagem(msg, e.message); }
    } });
    const m = abrirModal('Cadastro de ' + ag.nome, h('form', { class: 'mei-modal', novalidate: true, onsubmit: async e => {
      e.preventDefault(); ok.disabled = true; ok.textContent = 'Salvando…';
      const c = { id: ag.id }; this.CAMPOS.forEach(k => { c[k[0]] = inp[k[0]].value; });
      try { const r = await API.chamar('meiOrdemCadastro', c); Object.assign(ag, r.cadastro); m.fechar(); toast('Cadastro salvo.'); if (App.aba === 'mei-ordem') this.render(); }
      catch (er) { ok.disabled = false; ok.textContent = 'Salvar cadastro'; mensagem(msg, er.message); }
    } },
      h('button', { class: 'btn-action btn-blue', type: 'button', text: '📄 Preencher com a nota do Word', onclick: () => arq.click() }), arq,
      h('p', { class: 'hint', text: 'Escolha uma nota (.docx) deste funcionário e os campos se preenchem.' }),
      h('div', { class: 'mo-campos' }, ...this.CAMPOS.map(c => h('label', { class: c[2] > 30 ? 'mo-largo' : '' }, c[1], inp[c[0]] = h('input', { type: 'text', id: 'moc_' + c[0], maxlength: c[2], placeholder: c[3] || null, value: ag[c[0]] || '', autocomplete: 'off' })))),
      msg, h('div', { class: 'modal-buttons' }, h('button', { class: 'btn-action btn-orange', type: 'button', text: 'Cancelar', onclick: () => m.fechar() }), ok)), { centro: true });
  },
  /** Lê a nota do Word aqui mesmo (o arquivo não sai do aparelho) e separa os dados do prestador. */
  async lerWord(f) {
    const ruim = () => new Error('Não consegui ler esse arquivo. Use a nota em .docx ou digite os dados.');
    if (f.size > 5000000 || typeof DecompressionStream === 'undefined') throw ruim();
    let txt;
    try {
      const b = new Uint8Array(await f.arrayBuffer()), v = new DataView(b.buffer); let i = b.length - 22; while (i >= 0 && v.getUint32(i, true) !== 0x06054b50) i--;
      let p = v.getUint32(i + 16, true), n = v.getUint16(i + 10, true), xml = null;
      for (; n > 0 && !xml; n--) {
        const tn = v.getUint16(p + 28, true), nome = new TextDecoder().decode(b.subarray(p + 46, p + 46 + tn));
        if (nome === 'word/document.xml') {
          const l = v.getUint32(p + 42, true), ini = l + 30 + v.getUint16(l + 26, true) + v.getUint16(l + 28, true), dados = b.subarray(ini, ini + v.getUint32(p + 20, true));
          xml = v.getUint16(p + 10, true) ? await new Response(new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : new TextDecoder().decode(dados);
        }
        p += 46 + tn + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
      }
      const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', doc = new DOMParser().parseFromString(xml, 'application/xml');
      txt = Array.from(doc.getElementsByTagNameNS(W, 'p')).map(q => Array.from(q.getElementsByTagNameNS(W, '*')).map(t => t.localName === 't' ? t.textContent : t.localName === 'br' ? '\n' : t.localName === 'tab' ? ' ' : '').join('')).join('\n');
    } catch (e) { throw ruim(); }
    return this.separar(txt);
  },
  separar(txt) {
    const bloco = (txt.split(/DADOS DO PRESTADOR[^\n]*\n/i)[1] || '').split(/Tomador\s*:/i)[0], cel = bloco.split('\n').map(l => l.replace(/^\s*\|/, '').split('|')[0].replace(/[\s,]+$/, '').trim());
    const acha = re => { for (const l of cel) { const m = l.match(re); if (m) return m[1].trim(); } return ''; }, solto = re => (bloco.match(re) || ['', ''])[1].trim();
    const iIE = cel.findIndex(l => /INSCR/i.test(l)), rua = cel.slice(iIE + 1).find(l => l && !/^(BAIRRO|CEP|TELEFONE|CNPJ)/i.test(l)) || '';
    const r = { razao: (cel.find(l => l) || '').replace(/\s+/g, ' ').replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/, '').trim(), cnpj: solto(/CNPJ:?\s*([\d./-]*\d)/i), ie: solto(/INSCR[^:\n]*:\s*([\d./-]*\d)/i), endereco: rua, bairro: acha(/^BAIRRO:?\s+(.+)/i),
      cep: acha(/CEP:?\s*([\d.]+-?\d+)/i), cidade: acha(/CEP:?\s*[\d.-]+\s*,\s*(.+)/i).replace(/\.$/, ''), fone: solto(/TELEFONE:?\s*([\d() -]*\d)/i), placa: (txt.match(/PLACA DO VE[IÍ]CULO:?\s*([A-Z]{3}[ -]?\d[A-Z0-9]\d{2})/i) || ['', ''])[1] };
    if (!r.cnpj || !r.razao) throw new Error('Não achei os dados do prestador nesse arquivo. Digite os dados.');
    return r;
  },

  // ---------- o papel ----------
  /** Linhas da ordem. Cada trecho é [texto, estilo, tamanho, coluna]; estilo: N negrito, S sublinhado, A amarelo. */
  linhas(ag, o, p, t) {
    // a coluna do prestador acompanha o texto mais comprido (nome, rua, bairro ou CEP com cidade), senão a borda sai torta
    const maior = Math.max(ag.razao.length, ag.endereco.length + 1, ag.bairro.length + 8, ag.cep.length + ag.cidade.length + 7, ag.ie.length + 12, ag.fone.length + 10);
    const c1 = Math.min(56, Math.max(36, maior + 4)), c2 = 94 - c1, e = (s, n) => String(s).slice(0, n).padEnd(n), d = (s, n) => String(s).padStart(n), rep = (c, n) => c.repeat(n);
    const val = Mei.num2(o.valor), T1 = '+' + rep('-', 110) + '+', T2 = '+' + rep('-', 186) + '+', l = [];
    const cab = (a, est, meio, fim, extra) => { const x = [['|   '], [a, est], [e('', c1 - 3 - a.length) + '|']]; let col = c1 + 2; meio.forEach(m => { x.push(m); col += m[0].length; }); x.push([e('', c1 + 2 + c2 - col) + '|']); x.push(...(fim || [[e('', 14)]]), ['|']); if (extra) x.push(extra); l.push(x); };
    l.push([['VENDA A CLIENTE']], [[T1]]);
    cab('DADOS DO PRESTADOR DE SERVIÇO:', 'NS', [], [['   EMISSÃO    ']]);
    const rec = Math.min(7, c2 - 16 - o.numero.length);      // número comprido: come o recuo, não a borda
    cab(ag.razao, 'N', [[e('', rec)], ['ORDEM DE COMPRA', 'A'], [e('', Math.max(1, c2 - 17 - rec - o.numero.length))], [o.numero, 'A']], [[rep('-', 14)]], ['NF-S', 'NSA', 24, 113]);
    cab('CNPJ: ' + ag.cnpj, 'N', []);
    cab(ag.ie ? 'INSCR. EST: ' + ag.ie : '', 'N', []);
    cab(ag.endereco ? ag.endereco + ',' : '', 'N', []);
    cab(ag.bairro ? 'BAIRRO ' + ag.bairro + ',' : '', 'N', []);
    cab((ag.cep ? 'CEP ' + ag.cep + (ag.cidade ? ', ' : '') : '') + (ag.cidade ? ag.cidade + '.' : ''), 'N', [['       REFERENTE CONTRATO DE COMPRA']], [['  '], [this.br(o.emissao), 'A'], ['  ']], ['NOTA FISCAL DE SERVIÇO(MUNICIPAL)', 'NSA', 14, 113]);
    cab(ag.fone ? 'TELEFONE: ' + ag.fone : '', 'N', [['       Conhec. Transp. Rodoviário']]);
    l.push([[T1]], [[T2]]);
    const par = (a, b, meio) => l.push([['|' + e(a, 73) + e(meio || '', 51) + e(b, 62) + '|']]);
    l.push([['|Tomador     : ' + t.nome + ' – '], ['TOMADOR DO SERVIÇO', 'NS', 8], ['|', '', 6, 187]]);
    par('Fantasia    : ' + t.nome, 'CNPJ              : ' + t.cnpj); par('Endereço    : ' + t.endereco, 'Inscrição estadual: ' + t.ie);
    par('Bairro      : ' + t.bairro, 'CEP               : ' + t.cep, 'Cidade: ' + e(t.cidade, 30) + '-' + t.uf); par('Telefone    : ' + e(t.fone, 28) + 'Fax:', 'Contrato original :');
    l.push([[T2]], [[T2]]);
    const item = (a, un, q, pr, ab) => '|' + e(a, 82) + '|' + e(un, 8) + '|' + d(q, 14) + ' |' + d(pr, 14) + ' |' + e(ab, 8) + '|';
    const fecha = ['|', '', 6, 187];
    l.push([[item(rep(' ', 28) + 'Item', ' Unid.', 'Quantidade', 'Preço', '% Abat.') + '  Preço total do item'], fecha]);
    l.push([[item(' 000-000000000    16.01 - SERVIÇOS DE TRANSP. DE NATUR. MUNICIPAL', '  UN', '1', val, '   0,00') + '  '], [val, 'A'], fecha]);
    l.push([['| Total de Entregas '], ['=  ' + o.entregas + ' ', 'A'], ['|' + rep(' ', 8) + '|' + rep(' ', 15) + '|' + rep(' ', 15) + '|' + rep(' ', 8) + '|', '', 6, 83], fecha]);
    l.push([[T2]], [[T2]]);
    l.push([['| Observações: '], ['FAVOR RETER O IMPOSTO (ISS) NA NOTA FISCAL – LOCAL DE PRESTAÇÃO DE SERVIÇO LAGOA SANTA – MG.', 'NS', 11], fecha]);
    l.push([[T2]], [[T2]]);
    const imp = (a, v, c, i, vi, j, vj) => l.push([['|' + e(a, 15) + '|' + d(v, 17) + '  |' + e(c, 30) + '| ' + e(i, 5) + ':' + d(vi, 16) + '     ' + e(j, 7) + (j ? ':' : ' ')], vj === '*' ? ['    '] : [d(vj, 16)], ...(vj === '*' ? [['  A CALCULAR', 'A']] : []), ['  |', '', 6, 120], fecha]);
    l.push([['|' + e('           Valores', 35) + '|' + rep(' ', 30) + '|' + e(rep(' ', 18) + 'I M P O S T O S', 54) + '|'], fecha], [['|' + rep('-', 35) + '+' + rep('-', 30) + '+' + rep('-', 54) + '+' + rep('-', 64) + '|']]);
    imp('TOT. MERCAD.', val, '  CONDIÇÃO DE PAGAMENTO', 'INSS', '0,00', 'IR', '0,00'); imp('(-) VR.ABATM.', '0,00', '   10 E 25 DE CADA MÊS', 'ISS', '0,00', 'PIS', '*');
    imp('', '', '', 'CSLL', '0,00', 'COFINS', '*'); imp('TOTAL O.C.', val, '', 'ICMS', '0,00', '', '');
    l.push([[T2]], [[T2]]);
    const fim = (a, ...x) => l.push([['|' + e(a, 61) + '|'], ...x, fecha]);
    fim(rep(' ', 20) + 'LOCAL DE APRESENTAÇÃO', [rep(' ', 28) + '* * * INFORMAÇÕES IMPORTANTES * * *']); l.push([['|' + rep('-', 61) + '+' + rep('-', 124) + '|']]);
    fim(' DEPARTAMENTO FINANCEIRO TRANSMARINA', ['ATENÇÃO: NO CAMPO DE OBSERVAÇÃO DA NOTA FISCAL MENCIONAR O NÚMERO DA ORDEM DE COMPRA, O PERÍODO DE ' + this.br(p.de) + ' A ' + this.br(p.ate) + ',', 'NSA']);
    fim(' RUA. JOSÉ AMÉRICO DE ALMEIDA, 446, BAIRRO CAMARGOS', ['E A PLACA DO VEÍCULO: ' + ag.placa + '.', 'NSA'], [' EMITIR UMA NOTA PARA CADA PEDIDO']);
    fim(' BELO HORIZONTE - MG'); fim(' FONE: (31) 3333-6274'); l.push([[T2]]);
    return l;
  },
  /** Escreve o PDF: uma folha A4 deitada, letra Courier (já existe em todo leitor de PDF, não precisa embutir). */
  pdf(linhas, titulo) {
    const extra = { '–': 150, '—': 151, '’': 146, '”': 148, '“': 147, '•': 149 }, n = v => String(Math.round(v * 100) / 100);
    const hex = s => '<' + Array.from(s).map(c => { const k = c.charCodeAt(0), b = k < 128 || (k > 159 && k < 256) ? k : extra[c] || 63; return b.toString(16).padStart(2, '0'); }).join('') + '>';
    const X = 82, L = 0.6; let y = 595.28 - 128, fundo = '', texto = '';
    linhas.forEach(l => {
      const maior = Math.max(...l.map(t => t[2] || 6)), base = y - maior * 0.83; let x = X;
      l.forEach(([s, est, tam, col]) => {
        tam = tam || 6; est = est || ''; if (col != null) x = X + col * 6 * L; const w = s.length * tam * L;
        if (est.indexOf('A') >= 0) fundo += [n(x), n(base - tam * 0.28), n(w), n(tam * 1.12), 're f\n'].join(' ');
        if (est.indexOf('S') >= 0) texto += [n(x), n(base - tam * 0.16), n(w), n(tam * 0.06), 're f\n'].join(' ');
        if (s.trim()) texto += 'BT /' + (est.indexOf('N') >= 0 ? 'F2 ' : 'F1 ') + tam + ' Tf ' + n(x) + ' ' + n(base) + ' Td ' + hex(s) + ' Tj ET\n';
        x += w;
      });
      y -= maior * 1.14;
    });
    const logo = 'q 0.9114 0 0 -0.3566 304.3 527 cm 0.3 w ' + this.LOGO + ' Q\n', corpo = logo + '1 1 0 rg\n' + fundo + '0 g\n' + texto;
    const fonte = nome => '<</Type/Font/Subtype/Type1/BaseFont/' + nome + '/Encoding/WinAnsiEncoding>>', utf = 'FEFF' + Array.from({ length: titulo.length }, (_, i) => titulo.charCodeAt(i).toString(16).padStart(4, '0')).join('');
    const objs = ['<</Type/Catalog/Pages 2 0 R/Lang(pt-BR)/ViewerPreferences<</DisplayDocTitle true>>>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 841.89 595.28]/Resources<</Font<</F1 4 0 R/F2 5 0 R>>>>/Contents 6 0 R>>',
      fonte('Courier'), fonte('Courier-Bold'), '<</Length ' + corpo.length + '>>stream\n' + corpo + '\nendstream', '<</Title<' + utf + '>>>'];
    let s = '%PDF-1.4\n'; const pos = objs.map((o, i) => { const p = s.length; s += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; return p; }), ini = s.length;
    return s + 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + pos.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer<</Size ' + (objs.length + 1) + '/Root 1 0 R/Info 7 0 R>>\nstartxref\n' + ini + '\n%%EOF';
  },
  // logotipo do modelo, em traços (nítido em qualquer tamanho)
  LOGO: '1 1 1 rg 254 62 m 253 58 l 251 57 l 249 56 l 243 56 l 187 56 l 183 51 l 176 44 l 158 26 l 149 17 l 142 10 l 136 5 l 134 3 l 132 1 l 129 -1 l 127 -1 l 124 1 l 122 3 l 69 56 l 51 56 l 49 56 l 47 56 l 46 57 l 44 59 l 43 60 l 43 59 l 43 60 l 6 109 l 2 114 l 1 117 l 2 119 l 3 122 l 5 124 l 7 124 l 13 124 l 69 124 l 122 178 l 124 180 l 127 181 l 129 181 l 132 180 l 134 178 l 187 124 l 205 124 l 207 124 l 209 124 l 210 123 l 212 122 l 213 121 l 250 71 l 254 66 l 255 64 l h B* 249 60 m 243 60 l 186 60 l 131 6 l 129 4 l 127 4 l 125 6 l 70 60 l 51 60 l 49 60 l 47 61 l 46 62 l 9 112 l 5 117 l 7 120 l 13 120 l 70 120 l 125 175 l 127 177 l 129 177 l 131 175 l 186 120 l 205 120 l 207 120 l 209 119 l 210 118 l 247 69 l 251 64 l h B* 45 88 m 126 7 l 128 5 l 130 7 l 211 88 l 213 91 l 211 92 l 130 173 l 128 176 l 126 173 l 45 92 l 43 91 l h B* 1 0.125 0 rg 128 171 m 209 91 l 128 9 l 47 91 l h B* 1 1 1 rg 140 22 m 134 16 l 54 96 l 60 102 l h B* 153 35 m 147 29 l 66 109 l 73 115 l h B* 166 48 m 160 41 l 79 122 l 86 128 l h B* 179 61 m 173 54 l 92 135 l 98 141 l h B* 192 74 m 185 67 l 105 148 l 111 154 l h B* 205 87 m 198 80 l 118 161 l 124 167 l h B* 11 113 m 48 64 l 49 62 l 51 62 l 243 62 l 249 62 l 245 67 l 208 117 l 207 118 l 205 118 l 13 118 l 7 118 l h B* 0 0 0 rg 209 115 m 247 65 l 47 65 l 9 115 l h B* 1 1 1 rg 42 96 m 42 97 l 42 98 l 42 98 l 43 99 l 43 99 l 42 100 l 38 100 l 37 99 l 37 99 l 37 98 l 37 98 l 38 97 l 38 96 l 38 84 l 37 84 l 35 84 l 34 85 l 34 85 l 33 86 l 33 86 l 32 85 l 32 85 l 32 85 l 33 83 l 33 82 l 34 81 l 46 81 l 46 82 l 47 83 l 47 85 l 47 85 l 47 85 l 47 86 l 46 86 l 45 85 l 45 85 l 44 84 l 43 84 l 42 84 l h B* 54 85 m 55 84 l 57 83 l 59 84 l 60 86 l 59 89 l 54 90 l 54 85 l h 50 81 m 49 82 l 49 82 l 49 83 l 49 83 l 50 84 l 50 85 l 50 96 l 50 97 l 49 98 l 49 98 l 49 99 l 49 99 l 50 100 l 54 100 l 55 99 l 56 99 l 55 98 l 55 98 l 54 98 l 54 97 l 54 92 l 56 91 l 57 91 l 59 95 l 60 97 l 59 98 l 59 98 l 59 98 l 59 99 l 59 99 l 60 100 l 64 100 l 65 99 l 65 99 l 65 98 l 64 98 l 64 97 l 63 95 l 61 90 l 63 89 l 64 86 l 63 82 l 58 81 l 50 81 l h B* 74 88 m 75 85 l 76 88 l 77 91 l 73 91 l 74 88 l h 78 94 m 79 96 l 79 97 l 79 98 l 78 99 l 78 99 l 79 100 l 83 100 l 84 99 l 84 99 l 84 98 l 83 97 l 83 97 l 83 95 l 81 90 l 79 85 l 78 82 l 77 81 l 76 81 l 74 83 l 74 83 l 72 86 l 71 91 l 69 95 l 69 97 l 68 98 l 68 98 l 67 99 l 68 99 l 68 100 l 72 100 l 72 99 l 72 99 l 72 98 l 72 98 l 71 98 l 71 97 l 71 96 l 72 94 l 78 94 l h B* 91 86 m 91 96 l 91 98 l 92 98 l 92 98 l 93 99 l 92 100 l 92 100 l 88 100 l 87 100 l 87 99 l 87 98 l 88 98 l 89 97 l 89 96 l 89 85 l 89 84 l 88 83 l 88 83 l 87 82 l 87 82 l 88 81 l 91 81 l 93 83 l 94 83 l 97 88 l 101 93 l 101 85 l 101 84 l 100 83 l 100 83 l 99 82 l 99 82 l 100 81 l 104 81 l 104 82 l 104 82 l 104 83 l 104 83 l 103 84 l 103 85 l 103 98 l 103 100 l 102 100 l 100 100 l 100 99 l 99 98 l h B* 112 100 m 109 100 l 107 98 l 105 97 l 105 95 l 105 94 l 106 94 l 108 95 l 108 96 l 110 97 l 112 98 l 115 97 l 115 95 l 115 94 l 111 92 l 111 92 l 107 91 l 106 90 l 106 87 l 107 83 l 112 81 l 115 81 l 117 82 l 118 83 l 118 84 l 118 86 l 117 86 l 116 85 l 116 85 l 114 83 l 113 83 l 110 84 l 109 86 l 110 87 l 111 88 l 113 88 l 116 89 l 118 90 l 119 91 l 119 94 l 117 98 l h B* 124 86 m 124 95 l 124 97 l 124 97 l 125 98 l 126 99 l 126 99 l 125 100 l 121 100 l 120 99 l 120 99 l 121 98 l 121 97 l 121 97 l 122 94 l 122 85 l 121 84 l 121 84 l 121 83 l 120 82 l 120 82 l 121 81 l 125 81 l 126 82 l 127 83 l 129 91 l 133 83 l 133 82 l 134 81 l 138 81 l 139 82 l 139 82 l 138 83 l 138 84 l 138 84 l 138 85 l 138 96 l 138 97 l 138 98 l 138 98 l 139 99 l 139 99 l 138 100 l 133 100 l 132 99 l 132 99 l 133 98 l 133 98 l 133 97 l 133 96 l 133 86 l 130 96 l 129 97 l 128 97 l 128 97 l 128 96 l h B* 148 88 m 149 85 l 150 88 l 151 91 l 147 91 l 148 88 l h 152 94 m 153 96 l 153 97 l 153 98 l 152 99 l 152 99 l 153 100 l 157 100 l 158 99 l 158 99 l 158 98 l 157 97 l 157 97 l 157 95 l 155 90 l 153 85 l 152 82 l 151 81 l 150 81 l 148 83 l 148 83 l 146 86 l 145 91 l 143 95 l 143 97 l 142 98 l 142 98 l 141 99 l 142 99 l 142 100 l 146 100 l 146 99 l 146 99 l 146 98 l 146 98 l 145 98 l 145 97 l 145 96 l 146 94 l 152 94 l h B* 166 85 m 166 84 l 168 83 l 171 84 l 172 86 l 170 89 l 166 90 l 166 85 l h 161 81 m 161 82 l 160 82 l 161 83 l 161 83 l 162 84 l 162 85 l 162 96 l 162 97 l 161 98 l 161 98 l 160 99 l 161 99 l 161 100 l 166 100 l 167 99 l 167 99 l 167 98 l 166 98 l 166 98 l 166 97 l 166 92 l 167 91 l 169 91 l 170 95 l 171 97 l 171 98 l 171 98 l 170 98 l 170 99 l 171 99 l 171 100 l 176 100 l 177 99 l 177 99 l 176 98 l 176 98 l 176 97 l 175 95 l 173 90 l 175 89 l 176 86 l 174 82 l 170 81 l 161 81 l h B* 184 81 m 185 82 l 185 82 l 185 83 l 185 83 l 184 84 l 184 84 l 184 96 l 184 97 l 184 98 l 185 98 l 185 99 l 185 99 l 184 100 l 180 100 l 179 99 l 179 99 l 179 98 l 180 98 l 180 97 l 180 96 l 180 85 l 180 84 l 180 83 l 180 83 l 179 82 l 179 82 l 180 81 l h B* 191 86 m 191 96 l 192 98 l 192 98 l 192 98 l 193 99 l 193 100 l 192 100 l 188 100 l 188 100 l 187 99 l 188 98 l 189 98 l 189 97 l 189 96 l 189 85 l 189 84 l 189 83 l 188 83 l 188 82 l 188 82 l 188 81 l 192 81 l 194 83 l 194 83 l 197 88 l 201 93 l 201 85 l 201 84 l 201 83 l 200 83 l 200 82 l 200 82 l 201 81 l 204 81 l 205 82 l 205 82 l 204 83 l 204 83 l 204 84 l 204 85 l 204 98 l 203 100 l 202 100 l 201 100 l 200 99 l 200 98 l h B* 212 88 m 213 85 l 214 88 l 215 91 l 211 91 l 212 88 l h 216 94 m 217 96 l 217 97 l 217 98 l 216 99 l 216 99 l 217 100 l 221 100 l 222 99 l 222 99 l 222 98 l 221 97 l 221 97 l 221 95 l 219 90 l 217 85 l 216 82 l 215 81 l 214 81 l 212 83 l 212 83 l 210 86 l 209 91 l 207 95 l 207 97 l 206 98 l 206 98 l 205 99 l 206 99 l 206 100 l 210 100 l 210 99 l 210 99 l 210 98 l 210 98 l 209 98 l 209 97 l 209 96 l 210 94 l 216 94 l h B*'
};
