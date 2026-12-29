/* Financeiro dentro do Hub. Primeiro a pessoa escolhe Rota ou Loja; a Rota (fechamento de fretes e ticket médio) roda num iframe da mesma origem (site/financeiro/).
   Sessão e chamadas ao servidor vêm do Hub (window.HubFin). */
const Financeiro = {
  area: null,                 // null = tela de escolha | 'rota' | 'loja' | 'comb'
  /* Números da tela de escolha. Regra: nunca mostrar valor antigo como se fosse o de agora (a pessoa pode estar mostrando a tela para alguém).
     Ficam na memória e são conferidos a cada 30 s junto com a presença; ao abrir, aparecem na hora se foram conferidos há pouco, senão espera o servidor. */
  capa: null, _mut: 0, _busca: null, _pintar: null, VALE: 45000,      // capa = { t: última conferência, ver, r: { rota, loja, comb } }
  buscarCapa(fundo) {
    if (this._busca && (fundo || !this._busca.fundo)) return this._busca.p;
    const s = App.sessao, m0 = this._mut, b = { fundo: !!fundo };
    b.p = API.chamar('financeiroCapaResumo', {}, fundo ? { fundo: true } : { mudo: true }).then(r => {
      if (App.sessao !== s) throw new Error('A conta mudou.');
      if (this._busca === b) this._busca = null;
      if (this._mut !== m0) return this.buscarCapa(fundo);      // algo foi salvo enquanto a resposta vinha: ela pode ser de antes
      this.capa = { t: Date.now(), ver: r.ver, r: { rota: r.rota, loja: r.loja, comb: r.comb } }; Telas.gravar('capaFin', this.capa.r); if (this._pintar) this._pintar(this.capa.r); return this.capa.r;
    }).catch(e => { if (this._busca === b) this._busca = null; throw e; });
    this._busca = b; return b.p;
  },
  /** A conferência de 30 s trouxe a versão dos números: igual = continuam valendo; diferente = busca por trás (e avisa a Rota já aberta). */
  versao(v) {
    if (!App.sessao) return; if (this.capa && this.capa.ver === v) { this.capa.t = Date.now(); return; }
    const mudou = !!this.capa; this.mexeu(); this.buscarCapa(true).catch(() => {}); if (mudou) FinHub.conferir('rota');
  },
  /** Alguma coisa foi lançada: o que está na memória não vale mais. */
  mexeu() { this._mut++; if (this.capa) this.capa.t = 0; },
  /** A Rota acabou de salvar e o servidor já devolveu os números novos dela. */
  salvouRota(r) { this._mut++; if (!r || !this.capa) return; this.capa.r.rota = r; if (this._pintar) this._pintar(this.capa.r); },
  /** Depois do login, por trás: os números da tela de escolha e, no computador, a Rota inteira (abre na hora quando clicar). */
  adiantar() {
    const s = App.sessao; this.buscarCapa(true).catch(() => {}); if (matchMedia('(pointer:coarse)').matches) return;
    setTimeout(() => { if (App.sessao === s) FinHub.adiantar('rota'); }, 12000);
  },
  /** Tela de escolha: a Rota mostra o Total Geral dos balanços; a Loja, o faturamento do mês. */
  escolha() {
    const pint = {}, ESPERA = 'Buscando o valor de agora…';
    const saldo = h('div', { class: 'fo-saldo', text: '…' }), nota = h('div', { class: 'fo-nota', text: ESPERA }), stats = h('div', { class: 'fo-stats' }), pe = h('div', { class: 'fo-pe' });
    const stat = (rot, v) => h('div', {}, h('small', { text: rot }), h('b', { text: v }));
    pint.rota = (r, ainda) => {
      limpar(stats);
      saldo.textContent = fmtMoeda(r.saldo); saldo.classList.toggle('neg', r.saldo < 0);
      nota.textContent = 'Total geral dos balanços (' + (r.saldo < 0 ? 'déficit' : 'superávit') + ')' + ainda;
      stats.append(stat('Depositado', fmtMoeda(r.depositado)), stat('Faturas', fmtMoeda(r.faturas)), stat('Saldo das escalas', fmtMoeda(r.saldoEscalas)));
      pe.textContent = r.balancos + (r.balancos === 1 ? ' balanço salvo, ' : ' balanços salvos, ') + r.planilhas + (r.planilhas === 1 ? ' planilha lançada' : ' planilhas lançadas') + ', ' + r.escalas + (r.escalas === 1 ? ' escala salva' : ' escalas salvas') + ', ' + r.tarifas + ' regiões com tarifa.' + (r.ticket ? ' Ticket médio ' + fmtMoeda(r.ticket) + '.' : '');
    };
    pint.rota.falhou = () => { limpar(stats); saldo.classList.remove('neg'); saldo.textContent = 'Indisponível'; nota.textContent = 'Não consegui ler os números agora. Você ainda pode abrir a Rota.'; };
    const rota = h('section', { class: 'fo-painel fo-rota' }, h('h2', { text: 'Rota' }), h('p', { class: 'fo-sub', text: 'Fretes, depósitos, tarifas por região, ticket médio e balanços da semana.' }),
      h('div', { class: 'fo-num' }, saldo, nota), stats, pe, h('button', { class: 'fo-abrir', type: 'button', text: 'Abrir Rota', onclick: () => this.entrar('rota') }));
    const lv = h('div', { class: 'fo-saldo', text: '…' }), ln = h('div', { class: 'fo-nota', text: ESPERA }), ls = h('div', { class: 'fo-stats' }), lp = h('div', { class: 'fo-pe' });
    pint.loja = (r, ainda) => {
      limpar(ls);
      lv.textContent = fmtMoeda(r.valorMes); ln.textContent = 'Faturado em ' + new Date().toLocaleDateString('pt-BR', { month: 'long' }) + ainda;
      ls.append(stat('Viagens no mês', String(r.viagensMes)), stat('Depósitos no mês', fmtMoeda(r.depositosMes)));
      const d = x => x ? x.split('-').reverse().join('/') : '—';
      lp.textContent = 'Última viagem ' + d(r.ultimaViagem) + ' · último depósito ' + d(r.ultimoDeposito) + '.';
    };
    pint.loja.falhou = () => { limpar(ls); lv.textContent = 'Indisponível'; ln.textContent = 'Não consegui ler os números agora. Você ainda pode abrir a Loja.'; };
    const loja = h('section', { class: 'fo-painel fo-loja' }, h('h2', { text: 'Loja' }), h('p', { class: 'fo-sub', text: 'Faturamento de frete da Casas Bahia: viagens, depósitos, saldo e relatório da semana.' }),
      h('div', { class: 'fo-num' }, lv, ln), ls, lp, h('button', { class: 'fo-abrir', type: 'button', text: 'Abrir Loja', onclick: () => this.entrar('loja') }));
    const cv = h('div', { class: 'fo-saldo', text: '…' }), cn = h('div', { class: 'fo-nota', text: ESPERA }), cs = h('div', { class: 'fo-stats' }), cp = h('div', { class: 'fo-pe' });
    pint.comb = (r, ainda) => {
      limpar(cs);
      const a = r.aberto;
      if (!a) { cv.textContent = '—'; cn.textContent = 'Nenhum pagamento em aberto' + ainda; cp.textContent = 'Abra o pagamento e lance as faturas de segunda-feira.'; return; }
      cv.textContent = fmtMoeda(a.total); cn.textContent = 'Pagamento de ' + a.data.split('-').reverse().join('/') + ainda;
      cs.append(stat('Descontar dos agregados', fmtMoeda(a.agregados)), stat('Frota própria', fmtMoeda(a.frota)));
      cp.textContent = a.faturas + (a.faturas === 1 ? ' fatura lançada' : ' faturas lançadas') + ' neste pagamento.';
    };
    pint.comb.falhou = () => { limpar(cs); cv.textContent = 'Indisponível'; cn.textContent = 'Não consegui ler os números agora. Você ainda pode abrir o Combustível.'; };
    const comb = h('section', { class: 'fo-painel fo-comb' }, h('h2', { text: 'Combustível' }), h('p', { class: 'fo-sub', text: 'Faturas do posto com desconto: agregados a descontar, frota própria comparada com o robô e etiquetas.' }),
      h('div', { class: 'fo-num' }, cv, cn), cs, cp, h('button', { class: 'fo-abrir', type: 'button', text: 'Abrir Combustível', onclick: () => this.entrar('comb') }));
    const pintar = this._pintar = (r, ainda) => Object.keys(pint).forEach(k => { if (r && r[k]) pint[k](r[k], ainda || ''); else pint[k].falhou(); });
    if (this.capa && Date.now() - this.capa.t < this.VALE) pintar(this.capa.r);
    else this.buscarCapa().catch(async e => {
      if (this._pintar !== pintar) return; const c = Telas.semRede(e) ? await Telas.ler('capaFin') : null;      // valor antigo só sem internet, e dizendo de quando é
      if (this._pintar === pintar) { if (c) pintar(c.d, ' · sem conexão, dados de ' + Telas.quando(c.em)); else pintar(null); }
    });
    FinHub.adiantar('rota');
    return h('div', { class: 'fo' }, h('div', { class: 'fo-grade tres' }, rota, loja, comb));
  },
  entrar(area) { this.area = area; App.abrirAba(area === 'rota' ? 'fin-rota-lanc' : area === 'comb' ? 'fin-comb-lanc' : 'fin-loja-op'); },
  voltar() { this.area = null; App.abrirAba('fin-escolha'); }
};
const FinHub = {
  // um iframe por área (Rota e Loja), criados só quando abertos
  AREAS: { rota: { src: 'financeiro/rota.html', titulo: 'Financeiro Rota' }, loja: { src: 'financeiro/loja.html', titulo: 'Financeiro Loja' } },
  frames: {}, pronto: {}, pendente: {}, faixas: {}, aba: null, area: null,
  /** A Rota ou a Loja está mostrando a cópia do aparelho (em = data dela) ou já tem os dados de agora (em vazio: tira o aviso). */
  faixa(area, em, erro, tentar) {
    if (this.faixas[area]) { this.faixas[area].remove(); delete this.faixas[area]; }
    if (!em || !this.frames[area]) return; const f = this.faixas[area] = Telas.faixa(em, erro, tentar); f.hidden = area !== this.area; $('#finRoot').append(f);
  },
  get frame() { return this.area ? this.frames[this.area] : null; },
  abrir(alvo) {
    const raiz = $('#finRoot'); raiz.hidden = false;
    const [area, aba] = String(alvo).indexOf(':') > 0 ? String(alvo).split(':') : ['rota', alvo];
    this.area = area; this.aba = aba;
    Object.keys(this.frames).forEach(k => { this.frames[k].hidden = k !== area; }); Object.keys(this.faixas).forEach(k => { this.faixas[k].hidden = k !== area; });
    if (!this.frames[area]) { const f = this.criar(area); if (window.Toque) Toque.aguardarFrame(f); }
    this.ajustar();
    if (this.pronto[area]) this.enviar(area, aba); else this.pendente[area] = aba;
  },
  criar(area) {
    this.pronto[area] = false;
    const f = h('iframe', { src: this.AREAS[area].src, title: this.AREAS[area].titulo, class: 'fin-frame', loading: 'eager' });
    this.frames[area] = f; $('#finRoot').append(f);
    if (!this._aj) window.addEventListener('resize', this._aj = () => this.ajustar()); return f;
  },
  /** Abre a área escondida, para os dados já estarem lá quando a pessoa clicar. Ela continua se atualizando por trás (conferir). */
  adiantar(area) {
    const c = navigator.connection; if (this.frames[area] || (c && (c.saveData || /2g/.test(c.effectiveType || '')))) return;
    this.criar(area).hidden = true;
  },
  conferir(area) { const f = this.frames[area]; if (f && this.pronto[area]) try { f.contentWindow.postMessage({ tipo: 'fin-conferir' }, location.origin); } catch (e) {} },
  esconder() { const r = $('#finRoot'); if (r) r.hidden = true; },
  enviar(area, aba) { try { this.frames[area].contentWindow.postMessage({ tipo: 'fin-aba', aba }, location.origin); } catch (e) {} },
  ajustar() {
    const f = this.frame; if (!f || $('#finRoot').hidden) return;
    const alturaBarra = alturaRodape();
    const topo = f.getBoundingClientRect().top + window.scrollY;
    f.style.height = Math.max(360, window.innerHeight - topo - alturaBarra - 8) + 'px';
  },
  /** Sair/trocar de conta: nada do financeiro da pessoa anterior pode ficar na tela. */
  reiniciar() {
    Object.keys(this.frames).forEach(k => this.frames[k].remove()); Object.keys(this.faixas).forEach(k => this.faixas[k].remove()); this.faixas = {};
    if (this._aj) window.removeEventListener('resize', this._aj);
    this._aj = null; this.frames = {}; this.pronto = {}; this.pendente = {}; this.aba = null; this.area = null;
    Financeiro.area = null; Financeiro.capa = null; Financeiro._busca = null; Financeiro._pintar = null; Financeiro._mut++; if (typeof Comb !== 'undefined') Comb.reiniciar(); if (typeof Multas !== 'undefined') Multas.reiniciar(); this.esconder();
  }
};
window.addEventListener('message', e => {
  if (e.origin !== location.origin || !e.data || e.data.tipo !== 'fin-pronto') return;
  const area = Object.keys(FinHub.frames).find(k => FinHub.frames[k].contentWindow === e.source); if (!area) return;
  FinHub.pronto[area] = true; const a = FinHub.pendente[area] || (FinHub.area === area ? FinHub.aba : null); FinHub.pendente[area] = null; if (a) FinHub.enviar(area, a);
});
window.HubFin = {
  copia: nome => Telas.ler(nome), guardar: (nome, d) => Telas.gravar(nome, d), semRede: e => Telas.semRede(e), faixa: (area, em, erro, tentar) => FinHub.faixa(area, em, erro, tentar),
  // a conferência automática de versão (a cada 45 s) e qualquer chamada com o Financeiro fora da tela vão para o segundo plano
  chamar(acao, dados, opc) { const r = $('#finRoot'), p = API.chamar(acao, dados || {}, opc || ((acao === 'financeiroRotaVersoes' || !r || r.hidden) ? { fundo: true } : undefined));
    return acao === 'financeiroRotaSalvar' ? p.then(x => { Financeiro.salvouRota(x.resumo); return x; }) : p; }
};
