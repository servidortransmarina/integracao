/* Cartas de ponto: horários no lançamento, justificativa automática, impressão e o Word na pasta.
   O papel e o .docx são montados aqui no aparelho; o servidor só guarda os horários, conta as vias e recebe o arquivo pronto. */
const CP = {
  CAMPOS: ['re', 'rs', 'ce', 'cs', 'ra1', 'ra2', 'ca1', 'ca2'],
  MOTIVOS: ['FALTA NÃO JUSTIFICADA', 'CONSUMO DE BEBIDAS ALCOÓLICAS DURANTE O EXPEDIENTE DE TRABALHO'],
  almocos: {}, sel: new Set(), ancora: null, pessoas: new Map(), justManual: false, pessoa: null,

  // ---------- regras ----------
  adv(funcionario) { return /^(FALTA|ADV)/.test(norm(separarNomeCarta(funcionario).tag || '')); },
  /** "628", "6:28", "06h28" → "06:28". Vazio continua vazio; o que não é hora devolve null. */
  hora(v) {
    v = String(v || '').trim(); if (!v) return ''; const m = v.match(/^(\d{1,2})\s*[:;.,hH]\s*(\d{2})$/) || v.match(/^(\d{1,2})(\d{2})$/); if (!m) return null;
    const h = Number(m[1]), n = Number(m[2]); return h < 24 && n < 60 ? String(h).padStart(2, '0') + ':' + String(n).padStart(2, '0') : null;
  },
  /** Registrado depois (APÓS) ou antes (ANTES) do correto. Vale também para quem sai depois da meia-noite. */
  lado(reg, certo) { if (!reg || !certo || reg === certo) return ''; const m = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3)), d = (m(reg) - m(certo) + 1440) % 1440; return d < 720 ? 'APÓS O' : 'ANTES DO'; },
  justificativa(d) {
    const sE = !d.re, sS = !d.rs, sA = !d.ra1 || !d.ra2, e = this.lado(d.re, d.ce), s = this.lado(d.rs, d.cs), a = d.ra1 !== d.ca1 || d.ra2 !== d.ca2, ini = ' HORÁRIO REAL DE INÍCIO', fim = ' HORÁRIO REAL DE TÉRMINO DO EXPEDIENTE';
    if (sE && s) return 'ESQUECEU DE REGISTRAR O PONTO DE ENTRADA E O DE SAÍDA FOI REGISTRADO ' + s + fim;
    if (sS && e) return 'ESQUECEU DE REGISTRAR O PONTO DE SAÍDA E O DE ENTRADA FOI REGISTRADO ' + e + ini + ' DO EXPEDIENTE';
    if (e && s) return 'PONTO DE ENTRADA REGISTRADO ' + e + ini + ' E O DE SAÍDA ' + s + fim;
    if (s) return 'PONTO REGISTRADO ' + s + fim;
    if (e) return 'PONTO REGISTRADO ' + e + ini + ' DO EXPEDIENTE';
    return sE || sS || sA || a ? 'ESQUECEU DE REGISTRAR O PONTO' : '';
  },
  /** Já dá para imprimir? */
  pronta(c) { const i = c.imp || {}; return this.adv(c.funcionario) ? !!this.motivoDe(c) : !!(i.just && i.ce && i.cs); },
  motivoDe(c) { const i = c.imp || {}; return i.motivo || (/^FALTA/.test(norm(separarNomeCarta(c.funcionario).tag || '')) ? this.MOTIVOS[0] : ''); },
  almocoDe(nome) { return this.almocos[norm(separarNomeCarta(nome || '').nomeBase).replace(/\s+/g, ' ')] || ['11:00', '12:00']; },

  // ---------- formulário de lançamento ----------
  el(k) { return $('cp-' + k); },
  /** Trocou o nome: mostra horários ou motivo, e traz o almoço da pessoa. */
  aoTrocarNome() {
    const valor = $('carta-funcionario').value, adv = this.adv(valor), id = identificarFuncionarioCarta(valor), nome = id.nomeOficial || '';
    $('cp-horarios').hidden = adv; $('cp-adv').hidden = !adv;
    if (adv && !$('cp-motivo').value) { $('cp-motivo').value = /^FALTA/.test(norm(separarNomeCarta(valor).tag)) ? this.MOTIVOS[0] : ''; this.aoTrocarMotivo(); }
    if (nome !== this.pessoa) { this.pessoa = nome; if (!this.editandoAlmoco) this.porAlmoco(this.almocoDe(nome)); this.recalcular(); }
  },
  porAlmoco(a) { this.el('ra1').value = this.el('ca1').value = a[0]; this.el('ra2').value = this.el('ca2').value = a[1]; },
  aoTrocarMotivo() { const o = $('cp-motivo').value === 'OUTRO'; $('cp-outro-l').hidden = !o; if (!o) $('cp-outro').value = ''; },
  valores() { const d = {}; this.CAMPOS.forEach(k => { const v = this.hora(this.el(k).value); d[k] = v === null ? '' : v; }); if (!d.ce) d.ce = d.re; if (!d.cs) d.cs = d.rs; return d; },
  recalcular() {
    const d = this.valores(), algum = d.re || d.rs || d.ce || d.cs; this.el('ce').placeholder = d.re || 'igual'; this.el('cs').placeholder = d.rs || 'igual';
    if (!this.justManual) this.el('just').value = algum ? this.justificativa(d) : '';
  },
  /** O que vai junto com a carta. null = carta sem horários (dá para preencher depois). */
  ler() {
    if (this.adv($('carta-funcionario').value)) {
      const m = $('cp-motivo').value === 'OUTRO' ? $('cp-outro').value.trim().toUpperCase() : $('cp-motivo').value;
      if (!m) throw Error($('cp-motivo').value === 'OUTRO' ? 'Escreva o motivo da advertência.' : 'Escolha o motivo da advertência.'); return { motivo: m };
    }
    for (const k of this.CAMPOS) if (this.hora(this.el(k).value) === null) { this.el(k).focus(); throw Error('Confira o horário "' + this.el(k).value + '". Exemplo: 06:28 (ou só 628).'); }
    const d = this.valores(); if (!(d.re || d.rs || d.ce || d.cs)) return null;
    if (!d.ce) { this.el('ce').focus(); throw Error('Falta o horário correto de entrada.'); } if (!d.cs) { this.el('cs').focus(); throw Error('Falta o horário correto de saída.'); }
    if (!d.ca1 || !d.ca2) { this.el('ca1').focus(); throw Error('Informe o horário correto do almoço.'); }
    d.just = this.el('just').value.trim().toUpperCase(); if (!d.just) { this.el('just').focus(); throw Error('Os horários registrados e corretos estão iguais. Confira os horários ou escreva a justificativa.'); }
    return d;
  },
  preencher(c) {
    const i = (c && c.imp) || {}; this.pessoa = c ? identificarFuncionarioCarta(c.funcionario).nomeOficial || '' : null;
    this.CAMPOS.forEach(k => { this.el(k).value = i[k] || ''; });
    if (!i.just) this.porAlmoco(this.almocoDe(c ? c.funcionario : ''));
    ['ce', 'cs'].forEach(k => { if (i[k] && i[k] === i['r' + k[1]]) this.el(k).value = ''; });      // igual ao registrado: fica em branco, como foi digitado
    this.justManual = !!i.just && i.just !== this.justificativa(this.valores()); this.el('just').value = i.just || '';
    const m = c ? this.motivoDe(c) : ''; $('cp-motivo').value = !m ? '' : this.MOTIVOS.indexOf(m) >= 0 ? m : 'OUTRO'; this.aoTrocarMotivo(); if ($('cp-motivo').value === 'OUTRO') $('cp-outro').value = m;
    const adv = !!c && this.adv(c.funcionario); $('cp-horarios').hidden = adv; $('cp-adv').hidden = !adv; this.recalcular();
  },
  ligar() {
    this.CAMPOS.forEach(k => { const e = this.el(k); e.addEventListener('input', () => this.recalcular()); e.addEventListener('blur', () => { const v = this.hora(e.value); e.classList.toggle('cp-ruim', v === null); if (v) e.value = v; this.recalcular(); }); e.addEventListener('focus', () => e.select()); });
    this.el('just').addEventListener('input', () => { this.justManual = !!this.el('just').value.trim(); if (!this.justManual) this.recalcular(); });
    // mudou o almoço correto: o registrado acompanha, até a pessoa mexer nele
    [['ca1', 'ra1'], ['ca2', 'ra2']].forEach(([c, r]) => { let antes = ''; this.el(c).addEventListener('focus', () => { antes = this.el(c).value; }); this.el(c).addEventListener('change', () => { if (this.el(r).value === antes) this.el(r).value = this.hora(this.el(c).value) || this.el(c).value; this.recalcular(); }); });
    $('cp-motivo').addEventListener('change', () => this.aoTrocarMotivo());
    ['cp-busca', 'cp-mes', 'cp-mostrar'].forEach(i => $(i).addEventListener('input', () => this.render()));
    $('tbody-cp').addEventListener('click', e => {
      const b = e.target.closest('[data-cp-editar]'); if (b) { escolherSubaba('controle'); const c = APP.cartas.find(x => x.id === b.dataset.cpEditar); if (c) definirModoCarta(c); return; }
      const ck = e.target.closest('input[data-id]'); if (ck) this.marcar(ck.dataset.id, ck.checked, e.shiftKey);
    });
    $('cp-todas').addEventListener('change', e => { this.lista().filter(c => this.pronta(c)).slice(0, 250).forEach(c => e.target.checked ? this.sel.add(c.id) : this.sel.delete(c.id)); this.ancora = null; this.render(); });
    $('cp-imprimir').addEventListener('click', () => this.imprimir());
  },

  // ---------- lista para imprimir ----------
  lista() {
    const m = $('cp-mostrar').value;
    return filtroDeCartas({ texto: $('cp-busca').value, mes: $('cp-mes').value }).filter(c => m === 'todas' || (norm(c.status) === 'NAO' && (m === 'abertas' || !(c.imp && c.imp.vezes))));
  },
  /** Marca uma carta; com Shift, todas entre a última clicada e esta (como na capa). Carta sem horários no meio fica de fora. */
  marcar(id, liga, comShift) {
    const l = this.lista().slice(0, 250), b = l.findIndex(c => c.id === id), a = comShift ? l.findIndex(c => c.id === this.ancora) : -1, faixa = a >= 0 && b >= 0 ? l.slice(Math.min(a, b), Math.max(a, b) + 1).filter(c => this.pronta(c)).map(c => c.id) : [id];
    faixa.forEach(i => liga ? this.sel.add(i) : this.sel.delete(i)); this.ancora = id;
    $('tbody-cp').querySelectorAll('input[data-id]').forEach(i => { i.checked = this.sel.has(i.dataset.id); }); this.todasMarcadas(l); this.total();
  },
  todasMarcadas(arr) { const pr = arr.filter(c => this.pronta(c)); $('cp-todas').checked = pr.length > 0 && pr.every(c => this.sel.has(c.id)); },
  total() { const v = new Set(APP.cartas.filter(c => this.pronta(c)).map(c => c.id)); this.sel.forEach(i => { if (!v.has(i)) this.sel.delete(i); }); $('cp-total').textContent = this.sel.size; $('cp-imprimir').disabled = !this.sel.size; this.adiantar(); },
  render() {
    if (!$('tbody-cp')) return; const l = this.lista(), arr = l.slice(0, 250), quando = t => String(t || '').slice(0, 16).split(' ').map((x, i) => i ? x : x.split('-').reverse().slice(0, 2).join('/')).join(' ');
    $('tbody-cp').innerHTML = arr.length ? arr.map(c => {
      const i = c.imp || {}, ok = this.pronta(c), adv = this.adv(c.funcionario), v = i.vezes || 0;
      return `<tr><td><input type="checkbox" data-id="${esc(c.id)}" ${this.sel.has(c.id) ? 'checked' : ''} ${ok ? '' : 'disabled'} aria-label="Imprimir a carta de ${esc(c.funcionario)}" title="Shift + clique: selecionar intervalo"></td><td class="mono">${fmtData(c.dataOcorrencia)}</td><td><strong>${esc(c.funcionario)}</strong></td>
        <td class="cp-diz">${ok ? esc(adv ? this.motivoDe(c) : i.just) : '<span class="cp-falta">' + (adv ? 'Falta o motivo' : 'Faltam os horários') + '</span>'}</td>
        <td>${v ? v + (v > 1 ? ' vezes' : ' vez') + '<small class="cp-quando">' + esc(quando(i.ultima)) + '</small>' : '—'}</td><td>${i.arq ? '<a href="https://drive.google.com/file/d/' + encodeURIComponent(i.arq) + '/view" target="_blank" rel="noopener">Abrir</a>' : '—'}</td>
        <td><button type="button" class="btn tiny ${ok ? 'subtle' : 'secondary'}" data-cp-editar="${esc(c.id)}">${ok ? 'Editar' : 'Preencher'}</button></td></tr>`; }).join('')
      : '<tr><td colspan="7" class="empty">Nenhuma carta aqui. Troque o filtro para ver as outras.</td></tr>';
    if (l.length > arr.length) $('tbody-cp').innerHTML += `<tr><td colspan="7" class="empty">Exibindo ${arr.length} de ${l.length}. Filtre por mês ou nome.</td></tr>`;
    this.todasMarcadas(arr); this.total();
  },

  // ---------- impressão ----------
  /** Uma folha por carta; faltas da mesma pessoa pelo mesmo motivo podem sair numa folha só. */
  grupos(l, juntar) {
    const g = new Map(); l.forEach(x => { const k = x.advertencia && juntar ? [norm(x.nome), x.empresa, x.motivo].join('|') : x.id; if (!g.has(k)) g.set(k, Object.assign({}, x, { ids: [], datas: [] })); const y = g.get(k); y.ids.push(x.id); if (y.datas.indexOf(x.data) < 0) y.datas.push(x.data); });
    return [...g.values()].map(x => { x.datas.sort(); return x; });      // na ordem em que as cartas chegam aqui
  },
  chavePessoa(c) { return norm(separarNomeCarta(c.funcionario).nomeBase).replace(/\s+/g, ' ') + '|' + norm(c.empresa); },
  /** CPF, função e cabeçalho já buscados nesta tela (só na memória, por 15 minutos). O resto da carta a tela já tem. */
  pessoaDe(c) { const p = this.pessoas.get(this.chavePessoa(c)); return p && Date.now() - p.em < 9e5 ? p : null; },
  faltam(cs) { const v = {}; return cs.filter(c => { const k = this.chavePessoa(c); return !this.pessoaDe(c) && !v[k] && (v[k] = 1); }).map(c => c.id); },
  guardar(r) {
    if (!Array.isArray(r.dados)) throw Error('Resposta incompleta do servidor.');
    r.dados.forEach(x => { const c = APP.cartas.find(y => y.id === x.id); if (c) this.pessoas.set(this.chavePessoa(c), { em: Date.now(), nome: x.nome, cpf: x.cpf, funcao: x.funcao, empresa: x.empresa, cabecalho: x.cabecalho }); });
    return r.dados;
  },
  /** Marcou a carta: já busca o que só o servidor sabe, para o papel abrir na hora ao clicar em Imprimir. */
  adiantar() {
    clearTimeout(this._tAd); if (!this.sel.size || this.sel.size > 60 || (window.parent.HubPonto.sessao() || {}).chefe) return;
    this._tAd = setTimeout(() => {
      if (this._prep) return; const ids = this.faltam(APP.cartas.filter(c => this.sel.has(c.id))).slice(0, 60); if (!ids.length) return;
      this._prep = window.parent.HubPonto.chamar('cartasParaImprimir', { ids }, { mudo: true }).then(r => this.guardar(r)).then(() => { this._prep = null; this.adiantar(); }, () => { this._prep = null; });      // deu errado: o Imprimir busca de novo e mostra o motivo
    }, 200);
  },
  /** fresco = lê tudo de novo no servidor (Word de uma carta que acabou de ser corrigida). */
  async buscar(ids, fresco) {
    const comMotivo = x => { const c = APP.cartas.find(y => y.id === x.id); return Object.assign(x, { motivo: this.motivoDe(Object.assign({}, c, { imp: x.imp })) }); };
    if (fresco) return this.guardar(await api('cartasParaImprimir', { ids })).map(comMotivo);
    const cs = ids.map(i => APP.cartas.find(c => c.id === i)).filter(Boolean); if (this._prep && this.faltam(cs).length) await this._prep;
    const falta = this.faltam(cs); if (falta.length) this.guardar(await api('cartasParaImprimir', { ids: falta }));
    return cs.map(c => { const p = this.pessoaDe(c); if (!p) throw Error('Uma das cartas não existe mais. Atualize a lista.');
      return comMotivo({ id: c.id, nome: p.nome, cpf: p.cpf, funcao: p.funcao, empresa: p.empresa, cabecalho: p.cabecalho, data: c.dataOcorrencia, advertencia: this.adv(c.funcionario), imp: c.imp }); });
  },
  async imprimir() {
    // a mesma ordem da capa: a de lançamento, com as cartas da mesma pessoa juntas e por data
    const ids = agruparCartasCapaPorLancamento(APP.cartas.slice().reverse().filter(c => this.sel.has(c.id))).map(c => c.id); if (!ids.length) return; if (ids.length > 60) return showMessage('Imprima no máximo 60 cartas de cada vez.', 'Impressão', true);
    const win = window.open('', '_blank'); if (!win) return showMessage('Seu navegador bloqueou a janela de impressão. Libere pop-ups para este site.', 'Impressão bloqueada', true);
    win.document.write('<!doctype html><title>Cartas</title><p style="font:16px Arial;padding:40px">Montando as cartas…</p>');
    let gs; try { gs = this.grupos(await this.buscar(ids), $('cp-juntar').checked); } catch (e) { win.close(); return showMessage(e.message, 'Não consegui montar as cartas', true); }
    const semDados = gs.filter(g => !g.cpf || !g.funcao).map(g => g.nome), chave = (crypto.randomUUID && crypto.randomUUID()) || 'cp-' + Date.now() + '-' + Math.random().toString(36).slice(2, 12);
    const ouvir = ev => { if (ev.source !== win || ev.origin !== location.origin || !ev.data || ev.data.tipo !== 'CP_IMPRIMIU' || ev.data.id !== chave) return; window.removeEventListener('message', ouvir); this.confirmou(gs, chave); };
    window.addEventListener('message', ouvir); const t = setInterval(() => { if (win.closed) { clearInterval(t); setTimeout(() => window.removeEventListener('message', ouvir), 1000); } }, 1500);
    win.document.open(); win.document.write(this.html(gs, chave, semDados)); win.document.close();
  },
  /** A pessoa disse que imprimiu: conta a via e, por trás, guarda o Word de quem ainda não tem. */
  async confirmou(gs, chave) {
    const ids = [].concat(...gs.map(g => g.ids)); ids.forEach(i => this.sel.delete(i)); const aplica = r => (r.cartas || []).forEach(x => { const c = APP.cartas.find(y => y.id === x.id); if (c) c.imp = x.imp; });
    try { const r = await api('cartaImpressa', { ids, idSolicitacao: chave }); aplica(r); if ((r.refeitas || []).length) carregarAcoesCartas(); feedbackAtualizacao(ids.length > 1 ? ids.length + ' cartas marcadas como impressas.' : 'Carta marcada como impressa.'); }
    catch (e) { showMessage('A impressão saiu, mas não ficou contada: ' + e.message, 'Atenção', true); }
    this.render();
    const falta = gs.filter(g => { const a = g.ids.map(i => ((APP.cartas.find(c => c.id === i) || {}).imp || {}).arq || ''); return !a[0] || a.some(x => x !== a[0]); }); let erro = '';
    const fila = falta.slice(), enviar = async g => { try { aplica(await this.enviarWord(g)); } catch (e) { erro = e.message; } }, um = async () => { while (fila.length) await enviar(fila.shift()); };
    if (fila.length) await enviar(fila.shift()); await Promise.all([um(), um(), um()]);      // três por vez; o primeiro vai sozinho para criar as pastas do mês, se faltarem
    if (falta.length) feedbackAtualizacao(erro ? 'Algum Word não foi salvo: ' + erro : falta.length > 1 ? falta.length + ' arquivos Word salvos na pasta.' : 'Word salvo na pasta.', !!erro); this.render();
  },
  async enviarWord(g) { return api('salvarWordCarta', { ids: g.ids, arquivo: await this.docx(g) }); },
  /** Mudou uma carta que já tem Word: o arquivo da pasta é trocado (se eram faltas juntas, todas entram de novo). */
  async regravar(arq) {
    const ids = APP.cartas.filter(c => c.imp && c.imp.arq === arq).map(c => c.id); if (!ids.length) return;
    try { const l = await this.buscar(ids, true), gs = this.grupos(l, true); for (const g of gs) { const r = await this.enviarWord(g); (r.cartas || []).forEach(x => { const c = APP.cartas.find(y => y.id === x.id); if (c) c.imp = x.imp; }); } feedbackAtualizacao('Word da pasta atualizado.'); this.render(); }
    catch (e) { feedbackAtualizacao('A carta foi salva, mas o Word da pasta não: ' + e.message, true); }
  },

  // ---------- o papel ----------
  br: d => String(d || '').split('-').reverse().join('/'),
  linhaHoras(r, i) { const p = r ? 'r' : 'c', v = k => i[k] || 'SEM REGISTRO'; return [['ENTRADA', v(p + 'e')], ['ENTRADA ALMOÇO', v(p + 'a1')], ['SAÍDA ALMOÇO', v(p + 'a2')], ['SAÍDA', v(p + 's')]]; },
  /** Tamanho do logo no papel, em mm (largura × altura), na proporção do modelo antigo. */
  LOGO: { filippini: [66, 40], transmarina: [60, 39.6] },
  /** Os quatro horários sempre numa linha só, usando a largura toda da folha. A letra só cai um pouco quando quase tudo é "SEM REGISTRO". */
  letraHoras(i) { const n = Math.max(...[true, false].map(r => this.linhaHoras(r, i).map(x => x.join(': ')).join('   ').length)); return n <= 90 ? 10.5 : n <= 97 ? 9.5 : 8.7; },
  diasTexto(ds) { const l = ds.map(this.br); return l.length === 1 ? l[0] : l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1]; },
  TEXTO_ADV: 'Não só esperamos que tome as necessárias providências a fim de que não se repitam as irregularidades acima discriminadas, como também aproveitamos para esclarecer-lhe que a repetição ou a prática de outra prevista em nossos Regulamentos, Ordens de Serviços, Comunicações, etc., irá contribuir desfavoravelmente em seu progresso nesta firma, além de poder acarretar-lhe penalidades mais severas, conforme preceituam as disposições do Artigo 482 e suas alíneas da Consolidação das Leis do Trabalho.',
  folha(g) {
    const e = esc, cb = g.cabecalho, i = g.imp || {};
    if (g.advertencia) return `<section class="adv"><h1>AVISO DE ADVERTÊNCIA AO EMPREGADO</h1><p class="id"><b>Nome: ${e(g.nome)} / CPF: ${e(g.cpf || '____________________')}</b></p><p class="id"><b>Função: ${e(g.funcao || '____________________')}</b></p>
      <p class="tx">Na conformidade da Consolidação das Leis do Trabalho, fica advertido pelas faltas discriminadas: <b><u>${e(g.motivo)} NO(S) DIA(S)</u></b> ${e(this.diasTexto(g.datas))}.</p><p class="tx">${e(this.TEXTO_ADV)}</p><p class="at">Atenciosamente,</p>
      ${[cb.assina, 'CIENTE DO EMPREGADO', 'TESTEMUNHA 1', 'TESTEMUNHA 2'].map(x => `<div class="as"><i></i>${e(x)}</div>`).join('')}</section>`;
    const L = r => `<p class="hr" style="font-size:${this.letraHoras(i)}pt">${this.linhaHoras(r, i).map(x => `<span>${x[0]}: ${e(x[1])}</span>`).join('')}</p>`, lg = this.LOGO[cb.logo];
    return `<section class="pt"><header><img src="${location.origin + location.pathname.replace(/[^/]*$/, '')}logo-${cb.logo}.png" alt="" style="width:${lg[0]}mm;height:${lg[1]}mm"><div>${[cb.nome].concat(cb.linhas).map(e).join('<br>')}</div></header><h1>JUSTIFICATIVA DE ALTERAÇÃO DE REGISTRO DE PONTO</h1>
      <p><b>DATA: ${e(this.br(g.data))}</b></p><p class="quem"><b>${e(g.nome)}</b><b>CPF: ${e(g.cpf || '____________________')}</b><b>Função: ${e(g.funcao || '____________________')}</b></p>
      <p class="rot">PONTO REGISTRADO:</p>${L(true)}<p class="rot">PONTO ALTERADO:</p>${L(false)}<p class="ju"><b>JUSTIFICATIVA: ${e(i.just)}.</b></p><p class="ln"><b>ASS. EMPREGADO:</b><i></i></p>
      <p class="caso">CASO A SITUAÇÃO PERSISTA, O COLABORADOR SERÁ ADVERTIDO E RECEBERÁ <u>PUNIÇÕES CABÍVEIS.</u></p><p class="ln"><b>ASS. RESPONSÁVEL PELA ALTERAÇÃO NO SISTEMA:</b><i></i></p></section>`;
  },
  html(gs, chave, semDados) {
    return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Cartas de ponto</title><style>
@page{size:A4 portrait;margin:0}*{box-sizing:border-box}body{margin:0;background:#e5e7eb;color:#000}section{width:210mm;height:296.5mm;background:#fff;margin:0 auto 8mm;overflow:hidden;break-after:page}section:last-of-type{break-after:auto}
.pt{font:10pt/1.35 "Times New Roman",Times,serif;padding:9mm 9mm 12mm}.pt header{text-align:center;line-height:1.25}.pt header img{display:block;margin:0 auto 1.5mm}.pt h1{font-size:12.5pt;text-align:center;margin:5mm 0}
.pt p{margin:0 0 4.5mm}.pt>p:last-child{margin-bottom:0}.quem{display:flex;flex-wrap:wrap;gap:1mm 9mm}.pt .rot{font-size:9pt;font-weight:700;text-decoration:underline;margin-bottom:3mm}.pt .hr{display:flex;gap:4mm;font-weight:700;white-space:nowrap;border-bottom:.7mm solid #000;padding-bottom:2mm;margin-bottom:3.5mm}
.pt .ju{margin:4.5mm 0 12mm}.ln{display:flex;align-items:flex-end;gap:2mm;white-space:nowrap}.ln i{flex:1;border-bottom:.3mm solid #000;height:4mm}.pt .caso{font-size:20pt;font-weight:700;line-height:1.6;margin:17mm 0 26mm}
.adv{font:10pt/1.75 Arial,Helvetica,sans-serif;padding:25mm 30mm}.adv h1{font-size:10pt;text-align:center;text-decoration:underline;margin:0 0 16mm}.adv p{margin:0 0 4mm}.adv .tx{text-align:justify;text-indent:15mm}.adv .id+.tx{margin-top:12mm}.at{margin-bottom:14mm!important}.as{margin:0 0 15mm}.as i{display:block;width:68mm;border-bottom:.3mm solid #000;height:4mm;margin-bottom:2mm}
.barra{position:sticky;top:0;z-index:5;background:#f4f8fc;border-bottom:2px solid #1f4e78;padding:12px 18px;font:14px/1.5 Arial,sans-serif;display:flex;gap:12px;align-items:center;justify-content:center;flex-wrap:wrap;margin-bottom:8mm}.barra button{cursor:pointer;padding:10px 16px;border:0;border-radius:8px;background:#1f4e78;color:#fff;font:700 14px Arial}.barra .s{background:#fff;color:#1f4e78;border:1px solid #1f4e78}.barra em{flex-basis:100%;text-align:center;font-style:normal;color:#9a3412}
@media print{body{background:#fff}.barra{display:none}section{margin:0}}</style></head><body>
<div class="barra" id="b1"><strong>${gs.length} ${gs.length > 1 ? 'cartas' : 'carta'}</strong><button id="imp">Imprimir</button><button id="sim" hidden>Sim, imprimi</button><button id="nao" class="s" hidden>Não imprimi</button>${semDados.length ? `<em>Sem CPF ou função no cadastro: ${esc(semDados.join(', '))}. A linha sai em branco para preencher à mão.</em>` : ''}</div>
${gs.map(g => this.folha(g)).join('')}
<script>(()=>{const q=i=>document.getElementById(i),pergunta=()=>{q('sim').hidden=q('nao').hidden=false;q('imp').textContent='Imprimir de novo'};q('imp').onclick=()=>window.print();window.addEventListener('afterprint',pergunta);
q('sim').onclick=()=>{try{window.opener.postMessage({tipo:'CP_IMPRIMIU',id:${JSON.stringify(chave)}},location.origin)}catch(e){}window.close()};q('nao').onclick=()=>window.close();
const im=[...document.images];Promise.all(im.map(i=>i.complete?1:new Promise(r=>{i.onload=i.onerror=r}))).then(()=>setTimeout(()=>window.print(),60))})()<\/script></body></html>`;
  },

  // ---------- o Word ----------
  x: s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
  /** Trecho: [texto, {b, u, t: tamanho em pontos}]. "\t" vira tabulação. */
  run([t, o], f) { o = o || {}; const p = `<w:rPr><w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}"/>${o.b ? '<w:b/>' : ''}<w:sz w:val="${Math.round((o.t || 9) * 2)}"/><w:szCs w:val="${Math.round((o.t || 9) * 2)}"/>${o.u ? '<w:u w:val="single"/>' : ''}</w:rPr>`; return String(t).split('\t').map((s, i) => `<w:r>${p}${i ? '<w:tab/>' : ''}<w:t xml:space="preserve">${this.x(s)}</w:t></w:r>`).join(''); },
  par(rs, o, f) { o = o || {}; return `<w:p><w:pPr>${o.linha ? '<w:pBdr><w:bottom w:val="single" w:sz="16" w:space="4" w:color="000000"/></w:pBdr>' : ''}${o.tabs ? '<w:tabs>' + o.tabs.map(t => `<w:tab w:val="left"${t[1] ? ' w:leader="underscore"' : ''} w:pos="${t[0]}"/>`).join('') + '</w:tabs>' : ''}<w:spacing w:before="${o.antes || 0}" w:after="${o.depois == null ? 120 : o.depois}" w:line="${o.alt || 260}" w:lineRule="auto"/>${o.rec ? `<w:ind w:firstLine="${o.rec}"/>` : ''}${o.jc ? `<w:jc w:val="${o.jc}"/>` : ''}</w:pPr>${rs.map(r => typeof r === 'string' ? r : this.run(r, f)).join('')}</w:p>`; },
  documento(g, img) {
    const cb = g.cabecalho, i = g.imp || {}, B = (t, s, u) => [t, { b: 1, t: s || 9, u }]; let c = '', mg;
    if (g.advertencia) {
      const f = 'Arial', P = (r, o) => { c += this.par(r, o, f); }; mg = [1417, 1701, 1417, 1701];
      P([B('AVISO DE ADVERTÊNCIA AO EMPREGADO', 10, 1)], { jc: 'center', depois: 800 }); P([B('Nome: ' + g.nome + ' / CPF: ' + (g.cpf || '____________________'), 10)], { depois: 200 }); P([B('Função: ' + (g.funcao || '____________________'), 10)], { depois: 600 });
      P([['Na conformidade da Consolidação das Leis do Trabalho, fica advertido pelas faltas discriminadas: ', { t: 10 }], B(g.motivo + ' NO(S) DIA(S)', 10, 1), [' ' + this.diasTexto(g.datas) + '.', { t: 10 }]], { jc: 'both', rec: 850, alt: 360, depois: 200 });
      P([[this.TEXTO_ADV, { t: 10 }]], { jc: 'both', rec: 850, alt: 360, depois: 200 }); P([['Atenciosamente,', { t: 10 }]], { depois: 700 });
      [cb.assina, 'CIENTE DO EMPREGADO', 'TESTEMUNHA 1', 'TESTEMUNHA 2'].forEach(x => { P([['__________________________________', { t: 10 }]], { depois: 100 }); P([[x, { t: 10 }]], { depois: 700 }); });
    } else {
      const f = 'Times New Roman', P = (r, o) => { c += this.par(r, o, f); }; mg = [510, 510, 510, 510];
      const lg = this.LOGO[cb.logo], larg = Math.round(lg[0] * 36000), alt = Math.round(lg[1] * 36000);
      P([`<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${larg}" cy="${alt}"/><wp:docPr id="1" name="Logo"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="1" name="logo.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${larg}" cy="${alt}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`], { jc: 'center', depois: 60 });
      [cb.nome].concat(cb.linhas).forEach(t => P([[t, { t: 10 }]], { jc: 'center', depois: 0, alt: 250 }));
      P([B('JUSTIFICATIVA DE ALTERAÇÃO DE REGISTRO DE PONTO', 12.5)], { jc: 'center', antes: 260, depois: 240 }); P([B('DATA: ' + this.br(g.data), 10)], { depois: 220 });
      const fun = 'Função: ' + (g.funcao || '____________________'), cpf = 'CPF: ' + (g.cpf || '____________________');
      if (g.nome.length <= 34 && fun.length <= 32) P([B(g.nome + '\t' + cpf + '\t' + fun, 10)], { tabs: [[4600], [7300]], depois: 260 }); else { P([B(g.nome + '\t' + cpf, 10)], { tabs: [[6000]], depois: 40 }); P([B(fun, 10)], { depois: 260 }); }
      const L = r => P([B(this.linhaHoras(r, i).map(x => x[0] + ': ' + x[1]).join('    '), this.letraHoras(i))], { linha: 1, depois: 170 });
      P([B('PONTO REGISTRADO:', 9, 1)], { depois: 140 }); L(true); P([B('PONTO ALTERADO:', 9, 1)], { depois: 140 }); L(false);
      P([B('JUSTIFICATIVA: ' + i.just + '.', 10)], { antes: 180, depois: 620 }); P([B('ASS. EMPREGADO: \t', 10)], { tabs: [[10870, 1]], depois: 640 });
      P([B('CASO A SITUAÇÃO PERSISTA, O COLABORADOR SERÁ ADVERTIDO E RECEBERÁ ', 20), B('PUNIÇÕES CABÍVEIS.', 20, 1)], { alt: 340, depois: 1200 }); P([B('ASS. RESPONSÁVEL PELA ALTERAÇÃO NO SISTEMA: \t', 10)], { tabs: [[10870, 1]], depois: 0 });
    }
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${c}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="${mg[0]}" w:right="${mg[1]}" w:bottom="${mg[2]}" w:left="${mg[3]}" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  },
  _logos: {},
  async logo(n) {
    if (this._logos[n]) return this._logos[n]; const r = await fetch('logo-' + n + '.png'); if (!r.ok) throw Error('Não carreguei o logo da empresa.');
    const b = new Uint8Array(await r.arrayBuffer()), v = new DataView(b.buffer); return this._logos[n] = { b, w: v.getUint32(16), h: v.getUint32(20) };
  },
  /** Monta o .docx e devolve em base64. */
  async docx(g) {
    const u = s => new TextEncoder().encode(s), img = g.advertencia ? null : await this.logo(g.cabecalho.logo), T = 'http://schemas.openxmlformats.org/', rel = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="' + T + 'package/2006/relationships">';
    const l = [['[Content_Types].xml', u('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="' + T + 'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')],
      ['_rels/.rels', u(rel + '<Relationship Id="rId1" Type="' + T + 'officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')], ['word/document.xml', u(this.documento(g, img))],
      ['word/_rels/document.xml.rels', u(rel + (img ? '<Relationship Id="rId1" Type="' + T + 'officeDocument/2006/relationships/image" Target="media/logo.png"/>' : '') + '</Relationships>')]].concat(img ? [['word/media/logo.png', img.b]] : []);
    const b = this.zip(l); let s = ''; for (let i = 0; i < b.length; i += 8190) s += String.fromCharCode.apply(null, b.subarray(i, i + 8190)); return btoa(s);
  },
  crc(b) { if (!this._t) { this._t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; this._t[n] = c >>> 0; } } let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = this._t[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; },
  /** ZIP sem compactar (o que um .docx precisa ser). */
  zip(l) {
    const e = new TextEncoder(), n = new Date(), hr = n.getHours() << 11 | n.getMinutes() << 5 | n.getSeconds() >> 1, dt = (n.getFullYear() - 1980) << 9 | (n.getMonth() + 1) << 5 | n.getDate(), partes = [], dir = []; let pos = 0;
    const cab = (sig, ini, nome, b, crc, fim) => { const v = new DataView(new ArrayBuffer(ini + (fim ? 16 : 0))); v.setUint32(0, sig, true); let p = 4; if (fim) { v.setUint16(p, 20, true); p += 2; } v.setUint16(p, 20, true); v.setUint16(p + 2, 0x800, true); v.setUint16(p + 6, hr, true); v.setUint16(p + 8, dt, true); v.setUint32(p + 10, crc, true); v.setUint32(p + 14, b.length, true); v.setUint32(p + 18, b.length, true); v.setUint16(p + 22, nome.length, true); if (fim) v.setUint32(42, fim.pos, true); return new Uint8Array(v.buffer); };
    l.forEach(([nm, b]) => { const nome = e.encode(nm), crc = this.crc(b), a = cab(0x04034b50, 30, nome, b, crc); partes.push(a, nome, b); dir.push(cab(0x02014b50, 30, nome, b, crc, { pos }), nome); pos += a.length + nome.length + b.length; });
    const td = dir.reduce((t, x) => t + x.length, 0), f = new DataView(new ArrayBuffer(22)); f.setUint32(0, 0x06054b50, true); f.setUint16(8, l.length, true); f.setUint16(10, l.length, true); f.setUint32(12, td, true); f.setUint32(16, pos, true);
    const todos = partes.concat(dir, [new Uint8Array(f.buffer)]), r = new Uint8Array(pos + td + 22); let p = 0; todos.forEach(x => { r.set(x, p); p += x.length; }); return r;
  }
};
