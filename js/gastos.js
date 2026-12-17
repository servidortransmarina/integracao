/* Financeiro › Gastos (resumo): soma do mês do que já foi lançado em cada lugar (o servidor só lê). Manutenção › Multas: lançar e acompanhar prazos (só o master; o chefe vê). */
const Gastos = {
  TIPOS: [['manutencao', '🔧', 'Manutenção'], ['abastecimento', '⛽', 'Abastecimento'], ['multas', '🚨', 'Multas'], ['pecas', '📦', 'Peças avulsas']],
  ST: { AUTUACAO: 'Autuação', MULTA: 'Multa', EM_RECURSO: 'Em defesa ou recurso', PAGA: 'Paga', CANCELADA: 'Cancelada' },
  res: {}, mes: '', m: null, filtro: 'abertas', busca: '',
  reiniciar() { this.res = {}; this.mes = ''; this.m = null; this.filtro = 'abertas'; this.busca = ''; },
  dt: iso => iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—',
  mesNome(m, curto) { const t = new Date(m + '-15T12:00:00').toLocaleDateString('pt-BR', { month: curto ? 'short' : 'long', year: 'numeric' }); return t.charAt(0).toUpperCase() + t.slice(1); },
  somaMes(m, n) { const p = m.split('-').map(Number), t = p[0] * 12 + p[1] - 1 + n; return Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0'); },
  resumo(mes) {
    const k = mes || '', c = this.res[k]; if (c && Date.now() - c.t < 60000) return Promise.resolve(c.r);
    return API.chamar('gastosResumo', mes ? { mes } : {}, { mudo: true }).then(r => { this.res[k] = this.res[r.mes] = { t: Date.now(), r }; return r; });
  },
  erro(raiz, e, denovo) {
    limpar(raiz).append(h('div', { class: 'card' }, h('b', { text: 'Não consegui abrir os Gastos.' }), h('p', { text: (e && e.message) || String(e) }), h('button', { class: 'btn', type: 'button', text: 'Tentar de novo', onclick: denovo })));
  },

  // ---------- Resumo ----------
  telaResumo() {
    const raiz = h('div', { class: 'gx' }, h('div', { class: 'cb-carr', text: 'Carregando…' }));
    this.pintarResumo(raiz); return raiz;
  },
  pintarResumo(raiz) {
    const pedido = this.mes; raiz.classList.add('gx-lendo');
    this.resumo(pedido).then(r => {
      if (this.mes !== pedido) return;
      this.mes = r.mes; raiz.classList.remove('gx-lendo');
      const at = r.meses[r.meses.length - 1], ant = r.meses[r.meses.length - 2], parcial = r.mes === r.mesAtual, ir = n => { this.mes = this.somaMes(r.mes, n); this.pintarResumo(raiz); };
      const comp = (v, a) => parcial ? 'mês passado: ' + fmtMoeda(a) : !a ? 'nada no mês anterior' : (v >= a ? '▲ ' : '▼ ') + Math.abs(Math.round((v - a) / a * 100)) + '% sobre o mês anterior';
      const vale = this.TIPOS.filter(([k]) => k !== 'pecas' || r.meses.some(m => m.pecas));
      const cel = (v, c) => h('td', { class: 'n' + (v ? '' : ' z') + (c || ''), text: v ? fmtMoeda(v) : '—' });
      const cab = p => h('thead', {}, h('tr', {}, h('th', { text: p }), vale.map(t => h('th', { class: 'n', text: t[2] })), h('th', { class: 'n', text: 'Total' })));
      limpar(raiz).append(
        h('div', { class: 'gx-mes' }, h('button', { class: 'btn secondary small', type: 'button', 'aria-label': 'Mês anterior', text: '‹', onclick: () => ir(-1) }), h('b', { text: this.mesNome(r.mes) + (parcial ? ' (até hoje)' : '') }),
          h('button', { class: 'btn secondary small', type: 'button', 'aria-label': 'Próximo mês', text: '›', disabled: parcial, onclick: () => ir(1) })),
        h('div', { class: 'kpis' }, h('div', { class: 'kpi gx-tot' }, h('small', { text: 'Total do mês' }), h('b', { text: fmtMoeda(at.total) }), h('span', { text: comp(at.total, ant.total) })),
          vale.map(([k, ic, nome]) => h('div', { class: 'kpi' }, h('small', { text: ic + ' ' + nome }), h('b', { text: fmtMoeda(at[k]) }), h('span', { text: comp(at[k], ant[k]) })))),
        h('div', { class: 'card' }, h('h2', { text: 'Por caminhão' }), r.caminhoes.length
          ? h('div', { class: 'cb-tab' }, h('table', {}, cab('Placa'), h('tbody', {}, r.caminhoes.map(c => h('tr', {}, h('td', { class: 'pl t', text: c.placa }), vale.map(t => cel(c[t[0]])), cel(c.total, ' t'))))))
          : h('p', { class: 'hint', text: 'Nenhum gasto neste mês.' })),
        h('div', { class: 'card' }, h('h2', { text: 'Últimos 6 meses' }), h('div', { class: 'cb-tab' }, h('table', {}, cab('Mês'),
          h('tbody', {}, r.meses.slice().reverse().map(m => h('tr', {}, h('td', { class: 'pl' + (m.mes === r.mes ? ' t' : ''), text: this.mesNome(m.mes, true) }), vale.map(t => cel(m[t[0]])), cel(m.total, ' t'))))))),
        h('p', { class: 'hint gx-nota', text: 'Cada gasto entra no mês em que aconteceu, não no mês do pagamento. O abastecimento é o da fatura do posto, só da frota própria: o que ainda não veio na fatura não aparece. Autuação só entra quando vira multa.' + (r.estoque ? ' Peças paradas no estoque hoje: ' + fmtMoeda(r.estoque) + ' (entram aqui quando forem usadas).' : '') }));
    }).catch(e => { if (this.mes === pedido) { raiz.classList.remove('gx-lendo'); this.erro(raiz, e, () => this.pintarResumo(raiz)); } });
  },

  // ---------- Multas ----------
  get edita() { return !(App.sessao && App.sessao.chefe); },
  contar() { return this.m ? this.m.multas.filter(x => this.urgente(x)).length : 0; },
  urgente(x) { return x.prazos.some(p => p.dias <= 7 && (p.dias >= 0 || p.k === 'pagar')); },
  carregarMultas() { return API.chamar('multasCarregar', {}, { mudo: true }).then(r => { this.m = r; this._t = Date.now(); return r; }); },
  telaMultas() {
    const raiz = this.raizM = h('div', { class: 'gx' }, h('div', { class: 'cb-carr', text: 'Carregando…' }));
    const ler = () => this.carregarMultas().then(() => { if (this.raizM === raiz) this.pintarMultas(); App.montarNavegacao(); });
    if (this.m) { this.pintarMultas(); if (Date.now() - this._t > 60000) ler().catch(() => {}); }
    else { const t = () => ler().catch(e => this.erro(raiz, e, t)); t(); }
    return raiz;
  },
  pintarMultas() {
    const raiz = this.raizM, l = this.m.multas, aberta = x => x.status !== 'PAGA' && x.status !== 'CANCELADA', soma = a => a.reduce((t, x) => t + this.custo(x), 0);
    const F = { abertas: ['Em aberto', aberta], pagas: ['Pagas', x => x.status === 'PAGA'], todas: ['Todas', () => true] }, ab = l.filter(aberta), urg = l.filter(x => this.urgente(x));
    const lista = h('div', { class: 'gx-lista' }), k = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
    const pintar = () => {
      const q = k(this.busca).trim(), v = l.filter(F[this.filtro][1]).filter(x => !q || k([x.placa, this.naFrota(x.placa), x.motoristaNome, x.infracao, x.auto, x.local, x.codigo, x.orgao].join(' ')).includes(q));
      if (this.filtro === 'abertas') { const o = x => { const p = x.prazos.find(y => y.dias >= 0 || y.k === 'pagar'); return p ? p.data : x.prazos.length ? '8' : '9'; }; v.sort((a, b) => o(a).localeCompare(o(b))); }      // primeiro o que ainda dá para resolver; prazo perdido fica embaixo
      limpar(lista).append(...(v.length ? v.map(x => this.linha(x)) : [h('p', { class: 'hint', text: q ? 'Nada encontrado.' : this.filtro === 'abertas' ? 'Nenhuma multa em aberto.' : 'Nenhuma multa aqui.' })]));
    };
    const busca = h('input', { type: 'search', placeholder: 'Placa, motorista, infração ou auto', 'aria-label': 'Procurar multa', value: this.busca, oninput: e => { this.busca = e.target.value; pintar(); } });
    const chips = h('div', { class: 'gx-filtros', role: 'group', 'aria-label': 'Mostrar' }, Object.keys(F).map(f => h('button', { type: 'button', class: 'btn small' + (this.filtro === f ? '' : ' secondary'), 'aria-pressed': String(this.filtro === f),
      text: F[f][0] + ' (' + l.filter(F[f][1]).length + ')', onclick: () => { this.filtro = f; this.pintarMultas(); } })));
    const ano = this.m.hoje.slice(0, 4), doAno = l.filter(x => x.data.slice(0, 4) === ano && x.status !== 'CANCELADA'), valores = a => { const s = a.filter(x => !this.custo(x)).length; return (s < a.length ? fmtMoeda(soma(a)) : '') + (s ? (s < a.length ? ' · ' + s : s === 1 ? '1' : s) + ' sem valor' : '') || 'nenhuma'; };
    limpar(raiz).append(
      h('div', { class: 'kpis' }, h('div', { class: 'kpi' }, h('small', { text: 'Em aberto' }), h('b', { text: String(ab.length) }), h('span', { text: valores(ab) })),
        h('div', { class: 'kpi' + (urg.length ? ' gx-alerta' : '') }, h('small', { text: 'Prazo em até 7 dias' }), h('b', { text: String(urg.length) }), h('span', { text: urg.length ? 'resolva primeiro' : 'nada urgente' })),
        h('div', { class: 'kpi gx-ano' }, h('small', { text: 'Infrações de ' + ano }), h('b', { text: String(doAno.length) }), h('span', { text: valores(doAno) }))),
      h('div', { class: 'card' }, h('div', { class: 'gx-barra' }, chips, busca, this.edita ? h('button', { class: 'btn', type: 'button', text: '+ Lançar multa', onclick: () => this.form() }) : null), lista));
    pintar();
  },
  /** Placa que está na frota: a multa pode vir com a Mercosul e o cadastro com a antiga, ou o contrário (HAC3J00 = HAC3900). */
  naFrota(p) {
    const l = this.m.placas; if (p.length !== 7 || l.indexOf(p) >= 0) return p; const L = 'ABCDEFGHIJ', q = p.slice(0, 4) + (/\d/.test(p[4]) ? L[+p[4]] : L.indexOf(p[4])) + p.slice(5); return l.indexOf(q) >= 0 ? q : '';
  },
  custo(x) { return x.status === 'CANCELADA' ? 0 : x.status === 'PAGA' ? x.valorPago || x.valor : x.valor; },
  linha(x) {
    const p = x.prazos[0], perdido = p && p.dias < 0, abrir = () => this.form(x);
    return h('div', { class: 'gx-item', role: 'button', tabindex: '0', onclick: abrir, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(); } } },
      h('div', { class: 'gx-a' }, h('b', { text: x.placa }), h('small', { text: this.dt(x.data) + (x.hora ? ' ' + x.hora : '') })),
      h('div', { class: 'gx-b' }, h('b', { text: x.infracao }), h('small', { text: (x.motoristaNome || 'Motorista não definido') + (x.anexos.length ? ' · 📎 ' + x.anexos.length : '') })),
      h('div', { class: 'gx-c' }, h('span', { class: 'gx-st s-' + x.status.toLowerCase(), text: this.ST[x.status] }),
        p ? h('small', { class: perdido || p.dias <= 2 ? 'mal' : p.dias <= 7 ? 'at' : '', text: p.rotulo + (perdido ? ': prazo era ' + this.dt(p.data) : p.dias === 0 ? ': é hoje' : ' até ' + this.dt(p.data)) }) : null),
      h('div', { class: 'gx-v' + (this.custo(x) || x.status === 'CANCELADA' ? '' : ' z'), text: this.custo(x) || x.status === 'CANCELADA' ? fmtMoeda(this.custo(x)) : 'sem valor' }));
  },
  ANEXOS: [['notificacao', 'Notificação'], ['escala', 'Escala do dia'], ['rastreador', 'Rastreador'], ['outro', 'Outra prova']],
  /** Foto, print ou PDF escolhido → texto pronto para enviar. */
  async prepararArquivo(f) {
    if (f.type !== 'application/pdf') return Motorista.reduzirFoto(f, 2000, 0.85);
    if (f.size > 3000000) throw new Error('O PDF passa de 3 MB.');
    return new Promise((ok, no) => { const l = new FileReader(); l.onload = () => ok('data:application/pdf;base64,' + String(l.result).split(',')[1]); l.onerror = () => no(new Error('Não consegui ler o PDF.')); l.readAsDataURL(f); });
  },
  form(x) {
    let novo = !x; x = x || { anexos: [], prazos: [] };
    const ro = !this.edita, hoje = this.m.hoje; let sujo = false, lendo = 0, escolhido = x.motoristaId || ''; const novos = [];      // novos: anexos ainda não enviados
    const inp = (tipo, v, o) => h('input', Object.assign({ type: tipo, value: v == null || v === '' ? null : String(v), disabled: ro }, o || {})), dia = (v, passado) => inp('date', v, passado ? { max: hoje } : {});
    const num2 = v => v ? Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '', din = v => inp('text', num2(v), { inputmode: 'decimal', placeholder: '0,00' });
    const lista = (v, op) => h('select', { disabled: ro }, op.map(([k, t]) => h('option', { value: k, selected: k === (v || ''), text: t })));
    const C = {
      placa: inp('text', x.placa, { maxlength: '8', class: 'gx-placa' }), data: dia(x.data, 1), hora: inp('time', x.hora), valor: din(x.valor), fase: lista(x.fase || 'AUTUACAO', [['AUTUACAO', 'Autuação'], ['MULTA', 'Multa']]),
      auto: inp('text', x.auto, { maxlength: '40' }), codigo: inp('text', x.codigo, { maxlength: '12' }), desdobramento: inp('text', x.desdobramento, { maxlength: '6' }), infracao: inp('text', x.infracao, { maxlength: '200' }), orgao: inp('text', x.orgao, { maxlength: '80' }),
      processamento: inp('text', x.processamento, { maxlength: '30' }), local: inp('text', x.local, { maxlength: '200' }), prazoDefesa: dia(x.prazoDefesa), prazoIndicacao: dia(x.prazoIndicacao), prazoRecurso: dia(x.prazoRecurso), vencimento: dia(x.vencimento),
      motoristaNome: inp('text', x.motoristaNome, { maxlength: '80' }), conferidoPor: inp('text', x.conferidoPor, { maxlength: '60' }), conferidoEm: dia(x.conferidoEm, 1), impressaEm: dia(x.impressaEm, 1), obs: h('textarea', { rows: '2', maxlength: '400', disabled: ro }, x.obs || ''),
      indicadoEm: dia(x.indicadoEm, 1), recurso: lista(x.recurso, [['', 'Não apresentada'], ['EM_RECURSO', 'Em andamento'], ['DEFERIDO', 'Aceita (cancelada)'], ['INDEFERIDO', 'Negada']]), paga: lista(x.paga || (x.pagoEm ? 'SIM' : ''), [['', 'Não'], ['SIM', 'Sim']]), pagoEm: dia(x.pagoEm, 1), valorPago: din(x.valorPago)
    };
    let situacao = x.situacao || ''; C.pagoEm.addEventListener('change', () => { if (C.pagoEm.value) C.paga.value = 'SIM'; }); C.paga.addEventListener('change', () => { if (!C.paga.value) { C.pagoEm.value = ''; C.valorPago.value = ''; } });
    const sug = h('div', { class: 'gx-sug' }), avisoP = h('div', { class: 'gx-sug gx-largo' }), msg = h('div', { class: 'msg' }), mot = C.motoristaNome;
    const K = t => String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), N = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toUpperCase();

    // ---- quem estava com o caminhão no dia ----
    let ult = '';
    const sugerir = () => {
      const p = K(C.placa.value); const fr = this.naFrota(p); avisoP.textContent = p.length !== 7 || fr === p ? '' : fr ? 'É o caminhão ' + fr + ' da frota (placa antiga e nova).' : '⚠️ Essa placa não está na frota. Confira.';
      const c = p + C.data.value + C.hora.value; if (ro || p.length !== 7 || !C.data.value || c === ult) return;
      ult = c; sug.textContent = 'Procurando quem estava com o caminhão…';
      API.chamar('multaSugerir', { placa: p, data: C.data.value, hora: C.hora.value.slice(0, 5) }, { mudo: true }).then(r => {
        if (ult !== c) return;
        limpar(sug); if (!r.sugestoes.length) { sug.textContent = 'O sistema não tem registro de quem estava com o caminhão nesse dia.'; return; }
        sug.append('Nesse dia: ', ...r.sugestoes.map(s => h('button', { type: 'button', class: 'btn secondary small', text: s.nome + ' (' + s.fontes.join(', ') + ')', onclick: () => { mot.value = s.nome; escolhido = s.motoristaId; sujo = true; } })));
      }).catch(() => { if (ult === c) { ult = ''; sug.textContent = ''; } });
    };
    [C.placa, C.data, C.hora].forEach(i => i.addEventListener('change', sugerir)); mot.addEventListener('input', () => { escolhido = ''; });

    // ---- anexos: notificação, escala do dia, rastreador e outras provas ----
    const anexos = h('div', { class: 'gx-anexos' }), nomeAn = t => (this.ANEXOS.find(a => a[0] === t) || ['', 'Arquivo'])[1];
    const pintarAnexos = () => limpar(anexos).append(
      ...x.anexos.map(a => h('div', { class: 'gx-anexo' }, h('button', { type: 'button', class: 'btn secondary small', text: (a.pdf ? '📄 ' : '🖼️ ') + nomeAn(a.tipo), title: 'Abrir', onclick: e => this.verArquivo(x, a, e.currentTarget) }),
        ro ? null : h('button', { type: 'button', class: 'gx-tira', 'aria-label': 'Excluir ' + nomeAn(a.tipo), text: '✕', onclick: async () => {
          if (!(await confirmarCustom('Excluir arquivo', 'Excluir "' + nomeAn(a.tipo) + '" desta multa?'))) return;
          try { const r = await API.chamar('multaAnexoExcluir', { id: x.id, arquivo: a.id }); x.anexos = r.anexos; pintarAnexos(); this.depois(); } catch (err) { mensagem(msg, err.message); }
        } }))),
      ...novos.map(a => h('div', { class: 'gx-anexo novo' }, h('span', { text: nomeAn(a.tipo) + ' · ' + a.nome }), h('button', { type: 'button', class: 'gx-tira', 'aria-label': 'Tirar ' + a.nome, text: '✕', onclick: () => { novos.splice(novos.indexOf(a), 1); pintarAnexos(); } }))),
      ...(x.anexos.length + novos.length ? [] : [h('small', { class: 'hint', text: 'Nenhum arquivo anexado.' })]));
    const anexar = async (arquivos, tipo) => {
      for (const f of arquivos) {
        lendo++; try { const dados = await this.prepararArquivo(f); if (x.anexos.length + novos.length >= 12) throw new Error('São no máximo 12 arquivos por multa.'); novos.push({ tipo, nome: f.name || 'imagem colada', dados }); sujo = true; mensagem(msg, ''); } catch (e) { mensagem(msg, e.message); }
        lendo--; pintarAnexos();
      }
    };
    const botaoArq = (rotulo, classe, varios, fn) => { const i = h('input', { type: 'file', accept: 'image/*,application/pdf', multiple: !!varios, hidden: true, onchange: () => { const l = Array.from(i.files); i.value = ''; if (l.length) fn(l); } }); return [h('button', { type: 'button', class: classe, text: rotulo, onclick: () => i.click() }), i]; };

    // ---- leitura do print ----
    const leitura = h('p', { class: 'gx-leit', role: 'status', text: 'Escolha o print, arraste para cá ou cole com Ctrl+V. Os campos se preenchem sozinhos.' });
    const DO_PRINT = ['placa', 'data', 'hora', 'fase', 'auto', 'codigo', 'desdobramento', 'infracao', 'orgao', 'processamento', 'local', 'prazoDefesa', 'prazoIndicacao', 'prazoRecurso', 'vencimento'];
    const OBRIG = ['placa', 'data', 'hora', 'valor', 'auto', 'codigo', 'infracao', 'orgao', 'local', 'prazoDefesa'];
    const lerPrint = async f => {
      if (lendo) return; lendo++; leitura.className = 'gx-leit lendo'; leitura.textContent = 'Lendo o print… leva alguns segundos.';
      try {
        const dados = await this.prepararArquivo(f), r = await API.chamar('multaLer', { arquivo: dados }, { mudo: true }), c = r.campos;
        const igual = c.auto && this.m.multas.find(y => y.id !== x.id && K(y.auto) === K(c.auto) && (!c.codigo || !y.codigo || y.codigo === c.codigo));
        if (igual) { limpar(leitura).append('O auto ' + c.auto + ' já está lançado. ', h('button', { type: 'button', class: 'btn secondary small', text: 'Abrir essa multa', onclick: () => { sujo = false; m.fechar(); this.form(igual); } })); leitura.className = 'gx-leit mal'; return; }
        DO_PRINT.forEach(k => { if (c[k]) C[k].value = c[k]; }); if (c.valor) C.valor.value = num2(c.valor); if (c.situacao) situacao = c.situacao;
        const falta = OBRIG.filter(k => !c[k]); Object.keys(C).forEach(k => C[k].classList.toggle('gx-falta', falta.indexOf(k) >= 0));
        const ja = novos.findIndex(a => a.print); if (ja >= 0) novos.splice(ja, 1); novos.unshift({ tipo: 'notificacao', nome: f.name || 'print colado', dados, print: true }); pintarAnexos(); sujo = true; mensagem(msg, '');
        leitura.className = 'gx-leit ' + (falta.length ? 'mal' : 'bom'); leitura.textContent = falta.length ? 'Li o print, mas faltou: ' + falta.map(k => ROT[k]).join(', ') + '. Complete os campos marcados.' : '✓ Print lido. Confira os dados e preencha o motorista e a conferência.';
        sugerir();
      } catch (e) { leitura.className = 'gx-leit mal'; leitura.textContent = e.message + ' Você pode preencher à mão.'; } finally { lendo--; }
    };
    const zona = ro ? null : h('div', { class: 'gx-zona', ondragover: e => { e.preventDefault(); zona.classList.add('sobre'); }, ondragleave: () => zona.classList.remove('sobre'), ondrop: e => { e.preventDefault(); zona.classList.remove('sobre'); const f = e.dataTransfer.files[0]; if (f) lerPrint(f); } },
      botaoArq(novo ? '📷 Ler print da multa' : '📷 Ler outro print', 'btn', false, l => lerPrint(l[0])), leitura);

    // ---- salvar ----
    const ROT = { placa: 'Placa', data: 'Data', hora: 'Hora', valor: 'Valor (R$)', fase: 'Situação', auto: 'Nº AIT', codigo: 'Cód. infração', desdobramento: 'Desdobramento', infracao: 'Descrição da infração', orgao: 'Órgão emissor', processamento: 'Processamento', local: 'Local da infração',
      prazoDefesa: 'Limite para defesa', prazoIndicacao: 'Limite para indicar condutor', prazoRecurso: 'Limite para recurso', vencimento: 'Vencimento', motoristaNome: 'Motorista', conferidoPor: 'Conferido por', conferidoEm: 'Data da conferência', impressaEm: 'Impressa em', obs: 'Observação',
      indicadoEm: 'Condutor indicado em', recurso: 'Defesa ou recurso', paga: 'Está paga?', pagoEm: 'Pago em', valorPago: 'Valor pago (R$)' };
    const salvar = h('button', { class: 'btn', type: 'submit', text: novo ? 'Lançar multa' : 'Salvar' });
    const enviar = async e => {
      e.preventDefault(); if (salvar.disabled) return;
      const v = Mei.lerValor(C.valor.value), vp = Mei.lerValor(C.valorPago.value), nome = mot.value.trim(), achado = this.m.motoristas.filter(y => N(y.nome) === N(nome));
      const falta = lendo ? ['Espere o arquivo terminar de carregar.', salvar] : K(C.placa.value).length !== 7 ? ['Confira a placa (7 letras e números).', C.placa] : !C.data.value ? ['Informe a data da infração.', C.data] : !(v > 0) && (novo || x.valor || C.valor.value.trim()) ? ['Informe o valor.', C.valor]
        : C.infracao.value.trim().length < 3 ? ['Diga qual foi a infração.', C.infracao] : isNaN(vp) ? ['Confira o valor pago.', C.valorPago] : vp > 0 && !C.paga.value ? ['Marque que a multa foi paga.', C.paga] : null;
      if (falta) { mensagem(msg, falta[0]); falta[1].focus(); return; }
      mensagem(msg, ''); salvar.disabled = true; salvar.textContent = 'Salvando…'; const eraNova = novo;
      const guardar = mu => { this.m.multas = [mu].concat(this.m.multas.filter(y => y.id !== mu.id)).sort((a, b) => (b.data + b.hora).localeCompare(a.data + a.hora)); };
      try {
        const d = { id: x.id || '', situacao }; Object.keys(C).forEach(k => { d[k] = C[k].value.trim(); });
        Object.assign(d, { placa: K(C.placa.value), hora: C.hora.value.slice(0, 5), valor: v || 0, valorPago: vp || '', motoristaId: escolhido || (achado.length === 1 ? achado[0].id : '') });
        const r = await API.chamar('multaSalvar', d); x = r.multa; novo = false; guardar(x);
        // os arquivos vão um por vez; se um falhar, a multa já está salva e o botão tenta só o que faltou
        for (let n = 1; novos.length; n++) { salvar.textContent = 'Enviando arquivo ' + n + '…'; const a = novos[0], ra = await API.chamar('multaAnexar', { id: x.id, tipo: a.tipo, arquivo: a.dados }); x.anexos = ra.anexos; novos.shift(); pintarAnexos(); }
        sujo = false; m.fechar(); this.depois();
        toast((eraNova ? 'Multa lançada.' : 'Multa salva.') + (r.aviso === 'enviado' ? ' O motorista foi avisado.' : r.aviso === 'sem_conta' ? ' O motorista ainda não tem conta: será avisado quando criar.' : ''));
      } catch (err) { if (x.id) { guardar(x); this.depois(); } mensagem(msg, (eraNova && !novo ? 'A multa foi salva, mas um arquivo não foi enviado: ' : '') + err.message); salvar.disabled = false; salvar.textContent = novo ? 'Lançar multa' : 'Salvar'; }
    };
    const excluir = async () => {
      if (!(await confirmarCustom('Excluir multa', 'Excluir a multa de ' + x.placa + ' (' + this.dt(x.data) + ')? Ela sai da lista e das contas.'))) return;
      try { await API.chamar('multaExcluir', { id: x.id }); this.m.multas = this.m.multas.filter(y => y.id !== x.id); m.fechar(); this.depois(); toast('Multa excluída.'); } catch (err) { mensagem(msg, err.message); }
    };
    const c1 = k => campo(ROT[k], C[k]), cl = (k, cls) => { const c = c1(k); c.classList.add(cls || 'gx-largo'); return c; }, sec = (t, ...c) => h('fieldset', { class: 'gx-sec' }, h('legend', { text: t }), h('div', { class: 'gx-campos' }, ...c));
    const f = h('form', { class: 'gx-form', novalidate: true, oninput: e => { sujo = true; e.target.classList.remove('gx-falta'); }, onsubmit: enviar }, x.origem === 'planilha' ? h('p', { class: 'hint gx-orig', text: 'Importada da planilha. O motorista não recebe aviso desta multa.' }) : null, zona,
      sec('Infração', c1('placa'), c1('data'), c1('hora'), c1('valor'), avisoP, c1('fase'), c1('auto'), c1('codigo'), c1('desdobramento'), cl('infracao'), cl('orgao', 'gx-meio'), cl('processamento', 'gx-meio'), cl('local')),
      sec('Prazos', c1('prazoDefesa'), c1('prazoIndicacao'), c1('prazoRecurso'), c1('vencimento')),
      sec('Motorista e conferência', cl('motoristaNome'), h('div', { class: 'gx-largo' }, sug), cl('conferidoPor', 'gx-meio'), c1('conferidoEm'), c1('impressaEm'), cl('obs')),
      sec('Provas e arquivos', h('div', { class: 'gx-largo' }, anexos, ro ? null : h('div', { class: 'gx-mais' }, this.ANEXOS.map(([t, nome]) => botaoArq('+ ' + nome, 'btn secondary small', true, l => anexar(l, t)))))),
      sec('Andamento', cl('indicadoEm', 'gx-meio'), cl('recurso', 'gx-meio'), cl('paga', 'gx-meio'), c1('pagoEm'), c1('valorPago')),
      msg, ro ? null : h('div', { class: 'modal-actions gx-acoes' }, novo ? null : h('button', { class: 'btn danger', type: 'button', text: 'Excluir', onclick: excluir }), salvar));
    if (!ro) {
      sugestoes(mot, () => this.m.motoristas.filter(y => !y.inativo).map(y => ({ v: y.nome, id: y.id })), { aoEscolher: it => { escolhido = it.id; } });
      sugestoes(C.conferidoPor, () => Array.from(new Set(this.m.multas.map(y => y.conferidoPor).filter(Boolean))));
    }
    const m = abrirModal(novo ? 'Lançar multa' : 'Multa · ' + x.placa, f, { largo: true, cabFixo: true, podeFechar: () => !sujo || confirmarCustom('Sair sem salvar', 'O que você preencheu nesta multa vai ser perdido.') });
    // Ctrl+V com uma imagem: lê o print (colar texto num campo continua normal)
    if (!ro) document.addEventListener('paste', colar);
    const self = this; function colar(e) {
      if (!m.overlay.isConnected) { document.removeEventListener('paste', colar); return; }
      const it = Array.from((e.clipboardData && e.clipboardData.items) || []).find(i => i.kind === 'file' && /^image\//.test(i.type)); if (!it) return; e.preventDefault();
      if ($$('.overlay.show').pop() === m.overlay && self.m) lerPrint(it.getAsFile());
    }
    pintarAnexos(); if (!novo) sugerir();
  },
  depois() { this.res = {}; if (this.raizM && this.raizM.isConnected) this.pintarMultas(); App.montarNavegacao(); },
  async verArquivo(x, a, b) {
    const t = b.textContent; b.disabled = true; b.textContent = 'Abrindo…';
    try {
      const r = await API.chamar('multaArquivo', { id: x.id, arquivo: a.id }), pdf = r.tipo === 'application/pdf', nome = (this.ANEXOS.find(y => y[0] === a.tipo) || ['', 'Arquivo'])[1];
      const url = pdf ? URL.createObjectURL(new Blob([Uint8Array.from(atob(r.base64), c => c.charCodeAt(0))], { type: r.tipo })) : 'data:image/jpeg;base64,' + r.base64, arq = 'multa_' + x.placa + '_' + x.data + '_' + a.tipo + (pdf ? '.pdf' : '.jpg');
      const corpo = h('div', {}, pdf ? null : h('img', { class: 'gx-img', src: url, alt: nome }), h('div', { class: 'modal-actions' }, pdf ? h('a', { class: 'btn', href: url, target: '_blank', rel: 'noopener', text: 'Abrir o PDF' }) : null, h('a', { class: 'btn secondary', href: url, download: arq, text: 'Baixar' })));
      abrirModal(nome + ' · ' + x.placa, corpo, { largo: !pdf, centro: true, aoFechar: () => { if (pdf) setTimeout(() => URL.revokeObjectURL(url), 60000); } });
    } catch (e) { toast(e.message, true); }
    b.disabled = false; b.textContent = t;
  }
};
