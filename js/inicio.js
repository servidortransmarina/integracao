/* Painel Transmarina: o que precisa de atenção, de todos os sistemas. Um cartão por sistema, que recolhe; clicar numa linha abre o assunto. */
const Inicio = {
  filtro: 'tudo',
  chaveRecolhidos() { return 'trm.painel.' + App.sessao.usuario; },
  recolhidos() { try { return JSON.parse(localStorage.getItem(this.chaveRecolhidos()) || '{}'); } catch (e) { return {}; } },
  alternar(k, aberto) { const r = this.recolhidos(); if (aberto) delete r[k]; else r[k] = 1; try { localStorage.setItem(this.chaveRecolhidos(), JSON.stringify(r)); } catch (e) {} },

  /* ---- ocultar / adiar (guardado neste aparelho, por usuário) ---- */
  chaveOcultos() { return 'trm.ocultos.' + App.sessao.usuario; },
  ocultos() { try { return JSON.parse(localStorage.getItem(this.chaveOcultos()) || '{}'); } catch (e) { return {}; } },
  salvarOcultos(o) { try { localStorage.setItem(this.chaveOcultos(), JSON.stringify(o)); } catch (e) {} },
  /** dias = número (adiar) ou 0 (ocultar até o assunto mudar) */
  ocultar(it, dias) { const o = this.ocultos(); if (it.kv && !it.kn) delete o[it.kv]; o[it.k] = { ate: dias ? Date.now() + dias * 864e5 : 0, sig: it.t, ids: it.ids, qt: it.qt }; this.salvarOcultos(o); App.abrirAba('inicio'); },
  mostrar(it) { const o = this.ocultos(); delete o[it.k]; if (it.kv) delete o[it.kv]; this.salvarOcultos(o); App.abrirAba('inicio'); },
  /** Silenciado "até mudar a situação": volta só se aparecer algo que não existia quando a pessoa silenciou (resolver uma parte não conta). */
  estaOculto(it) {
    const o = it.k ? this.ocultos() : {}, e = o[it.k] || o[it.kv]; if (!e) return false;
    const mesmos = e.ids && it.ids ? it.ids.every(i => e.ids.indexOf(i) >= 0) : e.qt != null && it.qt != null ? it.qt <= e.qt : null;
    if (e.ate) return e.ate > Date.now() && !(it.soEstes && mesmos === false);
    return mesmos === null ? e.sig === it.t : mesmos;
  },
  menuOcultar(it, ancora) {
    const antigo = $('#ocultarPop'); if (antigo) antigo.remove();
    const pop = h('div', { class: 'pop', id: 'ocultarPop' }, h('div', { class: 'nome' }, 'Silenciar este aviso'), h('hr'),
      ...[[1, 'Por 1 dia'], [3, 'Por 3 dias'], [7, 'Por 7 dias'], [30, 'Por 30 dias'], [0, 'Até mudar a situação']].map(([d, t]) => h('button', { onclick: e => { e.stopPropagation(); pop.remove(); this.ocultar(it, d); } }, t)));
    document.body.append(pop);
    const r = ancora.getBoundingClientRect(), w = pop.offsetWidth, hh = pop.offsetHeight;
    pop.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) + 'px';
    pop.style.top = (r.bottom + hh + 12 > window.innerHeight ? Math.max(8, r.top - hh - 6) : r.bottom + 6) + 'px';
  },

  /* ---- Novidades: o que apareceu desde a última vez que a pessoa abriu o Painel ----
     Na visita em que aparece, fica no alto ("Novidades"); na próxima, vai para o cartão do sistema dele.
     Aviso que junta vários assuntos traz ids (ou qt, quando só se sabe a quantidade): é novidade só quando entra um assunto novo.
     "3 checklists" → "4 checklists" conta; resolver um e sobrar 2 não. (guardado neste aparelho) */
  _novaVisita: true,
  novidades(todos) {
    const ch = 'trm.vistos.' + App.sessao.usuario; let m = null; try { m = JSON.parse(localStorage.getItem(ch) || 'null'); } catch (e) {}
    const primeira = !m || !m.s; m = primeira ? { v: 1, s: {} } : m;
    if (this._novaVisita && !primeira) m.v++; this._novaVisita = false;
    // o que já foi visto continua guardado por 3 dias mesmo sumindo da tela: itens que chegam depois (o do Ponto carrega
    // em seguida) não podem ser esquecidos na 1ª pintura e voltar como "novidade" a cada F5
    const agora = Date.now(), novos = [];
    // "esquecer" conta a partir da última vez que o Painel foi aberto, não do relógio: quem fica dias sem entrar não vê tudo
    // de novo como novidade (o que ainda está na tela continua visto; só some o que sumiu da tela há mais de 3 dias de uso)
    const keys = Object.keys(m.s); keys.forEach(g => { if (typeof m.s[g] === 'number') m.s[g] = [m.s[g], agora]; });
    const ult = keys.reduce((x, g) => Math.max(x, m.s[g][1] || 0), 0);
    keys.forEach(g => { if (ult - m.s[g][1] > 3 * 864e5) delete m.s[g]; });
    if (keys.length > 2000) keys.sort((a, b) => m.s[a][1] - m.s[b][1]).slice(0, keys.length - 2000).forEach(g => { delete m.s[g]; });
    todos.forEach(it => {
      const gs = it.ids ? it.ids.map(i => (it.kn || it.k) + '#' + i) : [it.qt != null ? it.k + '#qt' : this.sig(it)], juntos = it.ids || it.qt != null;
      const antigo = juntos && !gs.some(g => m.s[g]) ? m.s[(it.kv || it.k) + '|' + it.t] : null;      // já visto quando o aviso era guardado pelo texto
      let novo = false;
      gs.forEach(g => { const ja = m.s[g] || antigo, mais = ja && it.qt != null && ja[2] != null && it.qt > ja[2], v = primeira ? 0 : ja && !mais ? ja[0] : m.v; m.s[g] = it.qt != null ? [v, agora, it.qt] : [v, agora]; if (v === m.v) novo = true; });
      if (novo) novos.push(it);
    });
    try { localStorage.setItem(ch, JSON.stringify(m)); } catch (e) {}
    return novos;      // 1ª vez neste aparelho: nada é "novo" (senão tudo apareceria como novidade)
  },
  CK_JUNTAR: 3,      // a partir de quantos checklists pendentes o Painel mostra uma linha só
  avisoDoCk(n) { return n.refTipo === 'checklist' && /^PERFIL:(ADMIN|MASTER)$/i.test(String(n.destino || '')); },
  sig(it) { return (it.k || '') + '|' + it.t; },
  itens() {
    const S = App.sessao, d = App.dados || {}, lista = [], avs = this.avisos(), noCk = {};
    const add = (o) => lista.push(o);
    if (S.perfil === 'master' && Usuarios.pendentes) add({ nivel: 'bad', sis: 'portal', ic: '👤', t: Usuarios.pendentes + (Usuarios.pendentes > 1 ? ' usuários aguardando acesso' : ' usuário aguardando acesso'), k: 'pt:usuarios', p: 'Cadastros novos esperam a sua aprovação.', origem: 'Cadastros', qt: Usuarios.pendentes, acao: () => Usuarios.abrir(), ordem: 0, k: 'usuarios' });
    if (S.perfil === 'master' && d.pendenciasPlaca) add({ nivel: 'bad', sis: 'frota', ic: '🧾', t: d.pendenciasPlaca + (d.pendenciasPlaca > 1 ? ' cupons com placa não identificada' : ' cupom com placa não identificada'), k: 'pt:cupons', p: 'O posto leu uma placa que não existe na frota. Escolha a certa.', origem: 'Manutenção', qt: Number(d.pendenciasPlaca) || 0, acao: () => Pendencias.abrir(), ordem: 0, k: 'pendplaca' });
    if (S.perfil === 'master' && (d.problemas || []).length) { const ps = d.problemas, u = ps[ps.length - 1]; const na = ps.filter(x => String(x.status).toUpperCase() !== 'EM ANDAMENTO').length; add({ nivel: na ? 'warn' : 'info', sis: 'portal', ic: '💻', t: ps.length + (ps.length > 1 ? ' erros do sistema relatados' : ' erro do sistema relatado') + (ps.length - na ? ' (' + (ps.length - na) + ' em andamento)' : ''), p: nomeBonito(u.nome) + ': ' + String(u.descricao).slice(0, 100), origem: 'Relatos', quando: u.criadoEm, acao: () => Ajuda.problemas(), k: 'pr:problemas', ids: ps.map(x => String(x.id)), ordem: 3 }); }
    if (['master', 'admin'].indexOf(S.perfil) >= 0 && (S.sistemas || []).indexOf('fleet') >= 0) (d.resgates || []).filter(r => String(r.status).toUpperCase() === 'PENDENTE').forEach(r => { const m = (d.motoristas || []).find(x => String(x.id) === String(r.motoristaId)); add({ nivel: 'warn', sis: 'fleet', ic: '🎁', origem: 'Fleet', ordem: 2, k: 'rg:' + r.id, t: nomeBonito(m ? m.nome : 'Motorista') + ' quer resgatar uma folga', p: r.pontos + ' pontos — aguardando a sua decisão.', quando: r.dataHora, acao: () => Pontos.decidir(r) }); });
    if (['master', 'admin'].indexOf(S.perfil) >= 0 && (S.sistemas || []).indexOf('fleet') >= 0) {
      // até 2 checklists: uma linha para cada; a partir de 3: uma linha só. O aviso que o servidor manda de cada um não aparece à parte (seria repetido).
      const np = (d.checklists || []).filter(c => c.aprovacao === 'PENDENTE'), base = { nivel: 'warn', sis: 'frota', ic: '✅', origem: 'Checklist', ordem: 2 };
      np.forEach(c => { noCk[String(c.id)] = 1; });
      if (np.length >= this.CK_JUNTAR) add(Object.assign({}, base, { t: np.length + ' checklists aguardando aprovação', p: 'Os pontos do motorista só entram quando você aprova.', quando: Date.now(), k: 'ck:pendentes', ids: np.map(c => String(c.id)), acao: () => App.abrirAba('checklists') }));
      else np.forEach(c => { const id = String(c.id), n = avs.find(x => this.avisoDoCk(x) && String(x.refId) === id);
        // kn/kv: a novidade e o silêncio são do checklist, estando ele sozinho ou no grupo (de 3 para 2 nada volta como novo)
        add(Object.assign({}, base, { t: 'Checklist aguardando aprovação: ' + c.placa, p: n ? n.texto : 'Motorista: ' + Motorista.nomeMot(c.motoristaId), quando: n ? n.criadoEm : c.data ? c.data + 'T' + (c.hora || '00:00') : '', k: 'ck:' + id, kn: 'ck:pendentes', kv: 'ck:pendentes', soEstes: true, ids: [id],
          acao: () => { if (n) this.marcarLido(n); if (!this.abrirChecklist(id)) App.abrirAba('checklists'); } })); });
    }
    if (S.perfil !== 'motorista' && (S.sistemas || []).indexOf('manutencao') >= 0) { const g = {}; (d.ocorrencias || []).filter(o => String(o.status).toUpperCase() === 'ABERTA').forEach(o => { (g[o.placa] = g[o.placa] || []).push(o); });
      Object.keys(g).forEach(pl => { const n = g[pl].length; add({ nivel: g[pl].some(o => o.prioridade === 'ALTA') ? 'bad' : 'warn', sis: 'frota', ic: '📣', t: pl + ': ' + n + (n > 1 ? ' ocorrências do motorista' : ' ocorrência do motorista'), p: g[pl].slice(0, 3).map(o => o.item).join(', ') + (n > 3 ? ' e mais ' + (n - 3) : '') + '.', origem: 'Ocorrência', quando: Date.now(), ordem: 3, k: 'oc:' + pl, kv: 'oc:' + pl + ':' + n, ids: g[pl].map(o => String(o.id)), soEstes: true, acao: () => irParaVeiculo(pl) }); }); }
    if (S.pontoPerfil) { PontoPainel.garantir(); if (PontoPainel.item) add(Object.assign({}, PontoPainel.item)); }
    if (S.perfil !== 'motorista' && (S.sistemas || []).indexOf('mei') >= 0) { MeiPainel.garantir(); if (MeiPainel.item) add(Object.assign({}, MeiPainel.item)); }
    if (S.perfil !== 'motorista' && (S.sistemas || []).indexOf('almoxarifado') >= 0 && typeof Almox !== 'undefined' && Array.isArray(d.pecas)) {
      const bx = Almox.baixas(); if (bx.length) { const sem = bx.filter(p => Almox.situacao(p) === 'sem').length;
        add({ nivel: sem ? 'bad' : 'warn', sis: 'almox', ic: '📦', t: bx.length + (bx.length > 1 ? ' peças com estoque baixo' : ' peça com estoque baixo'), p: bx.slice(0, 4).map(p => p.nome + ': ' + Almox.num(Almox.qtd(p)) + ' ' + Almox.un(p)).join(' · ') + (bx.length > 4 ? '…' : ''), origem: 'Almoxarifado', quando: Date.now(), ordem: 2, k: 'almox:baixo', ids: bx.map(p => String(p.id)), acao: () => { Almox.filtro = 'baixo'; App.abrirAba('almox-estoque'); } }); } }
    avs.filter(n => !(this.avisoDoCk(n) && noCk[String(n.refId)])).forEach(n => add({ nivel: 'info', sis: 'portal', ic: this.icAviso(n), t: n.titulo, p: n.texto, origem: 'Aviso', quando: n.criadoEm, ordem: 5, k: 'nt:' + (n.id || n.titulo), acao: () => this.abrirAviso(n) }));
    if (S.perfil !== 'motorista' && (S.sistemas || []).indexOf('manutencao') >= 0) {      // só quem tem o sistema Manutenção vê os alertas dele
      const hoje = hojeLocal();
      db.veiculos.forEach(v => { const so = statusVeiculoOp(v.placa); if (so.st === 'DISPONIVEL') return;
        add({ nivel: so.st === 'BLOQUEADO' ? 'bad' : 'warn', sis: 'frota', ic: so.st === 'BLOQUEADO' ? '🔴' : '🟠', t: v.placa + (so.st === 'BLOQUEADO' ? ' bloqueado (não escalar)' : ' em operação restrita'), p: so.motivo + '.', origem: 'Manutenção', quando: v.paradoDesde ? String(v.paradoDesde).replace(' ', 'T') : Date.now(), ordem: so.st === 'BLOQUEADO' ? 0 : 1, acao: () => irParaVeiculo(v.placa), k: 'st:' + v.placa, ids: so.st === 'BLOQUEADO' ? ['restrita', 'bloqueado'] : ['restrita'] }); });
      { const at = osAbertas().filter(o => { const p = osPrazos(o); return (!p.triado && p.triResta < 0) || (p.resta != null && p.resta < 0 && !p.pausado && normCrit(o.criticidade) !== 'P4'); });
        if (at.length) add({ nivel: 'bad', sis: 'frota', ic: '⏰', t: at.length + (at.length > 1 ? ' ordens de serviço atrasadas' : ' ordem de serviço atrasada'), p: at.slice(0, 3).map(o => o.numero + ' ' + o.placa).join(' · '), origem: 'Manutenção', quando: Date.now(), ordem: 0, k: 'os:atrasadas', ids: at.map(o => String(o.id)), acao: () => App.abrirAba('ordens') });
        const pc = osAbertas().filter(o => o.status === 'AGUARDANDO_PECA'); if (pc.length && ['master', 'admin'].indexOf(S.perfil) >= 0) add({ nivel: 'warn', sis: 'frota', ic: '🛒', t: pc.length + (pc.length > 1 ? ' OS aguardando peça' : ' OS aguardando peça'), p: pc.slice(0, 3).map(o => o.placa + ': ' + (o.peca || '')).join(' · '), origem: 'Compras', quando: Date.now(), ordem: 2, k: 'os:peca', ids: pc.map(o => String(o.id)), acao: () => App.abrirAba('ordens') }); }
      { const mm = (d.manutMotorista || []).filter(x => x.status === 'PENDENTE'); if (mm.length) add({ nivel: 'warn', sis: 'frota', ic: '🧾', t: mm.length + (mm.length > 1 ? ' manutenções lançadas por motoristas' : ' manutenção lançada por motorista'), p: 'Confira a nota e aprove para entrar no histórico do caminhão.', origem: 'Manutenção', quando: Date.now(), ordem: 1, k: 'mm:pendentes', ids: mm.map(x => String(x.id)), acao: () => App.abrirAba('alertas') }); }
      // Pneus perto do KM de troca ou que já passaram dele: um aviso por caminhão
      if (typeof pneusParaTrocar === 'function') pneusParaTrocar().forEach(x => { const n = x.l.length, km = v => Math.abs(Math.round(v)).toLocaleString('pt-BR') + ' km';
        add({ nivel: x.passou ? 'bad' : 'warn', sis: 'frota', ic: '🛞', t: x.placa + ': ' + (x.passou ? x.passou + (x.passou > 1 ? ' pneus passaram do KM de troca' : ' pneu passou do KM de troca') : n + (n > 1 ? ' pneus perto da troca' : ' pneu perto da troca')),
          p: x.l.slice(0, 3).map(i => i.pos + ': ' + (i.falta > 0 ? 'faltam ' : 'passou ') + km(i.falta)).join(' · ') + (n > 3 ? ' e mais ' + (n - 3) : '') + '.', origem: 'Pneus', quando: Date.now(), ordem: x.passou ? 1 : 3, k: 'pn:' + x.placa, kv: 'pn:' + x.placa + ':' + x.passou + ':' + n, soEstes: true, ids: [].concat(...x.l.map(i => i.falta > 0 ? [String(i.p.codigo)] : [String(i.p.codigo), i.p.codigo + '!'])), acao: () => pneusVer(x.placa, x.l[0].p.posicao) }); });
      // Alertas agrupados por caminhão e situação (um caminhão com 6 serviços vencidos vira uma linha só)
      const grupos = {}, tacSem = [];
      db.alertas.filter(a => a.status !== 'resolvido' && a.tipo !== 'Registro de KM').forEach(a => {
        const tac = tacografoAviso(a); if (tac && tac.semData) { tacSem.push(a.placa); return; }
        if (tac) { add({ sis: 'frota', origem: 'Manutenção', nivel: 'warn', ic: '⏱️', t: 'Tacógrafo do ' + a.placa + ' vence em ' + tac.dias + (tac.dias === 1 ? ' dia' : ' dias'), p: 'Marque a aferição antes de ' + fmtData(tac.vence) + '.', quando: dataCriacaoAlertaTs(a), ordem: 2, k: 'tac:' + a.placa, ids: [String(tac.vence)], acao: () => irParaAlertas(a.placa) }); return; }
        const g = grupoAlerta(a), k = g + '|' + a.placa; (grupos[k] = grupos[k] || { g, placa: a.placa, nomes: [], ids: [], ts: 0 });
        grupos[k].nomes.push(nomeTipo(a.tipo)); grupos[k].ids.push(normPeca(a.tipo)); grupos[k].ts = Math.max(grupos[k].ts, dataCriacaoAlertaTs(a));
      });
      if (tacSem.length) add({ sis: 'frota', origem: 'Manutenção', nivel: 'warn', ic: '⏱️', t: 'Informe a última aferição do tacógrafo', p: (tacSem.length > 1 ? tacSem.length + ' caminhões sem a data: ' : 'Sem a data: ') + tacSem.slice(0, 4).join(', ') + (tacSem.length > 4 ? '…' : '.'), quando: Date.now(), ordem: 7, k: 'tac:semdata', acao: () => irParaAlertas('tacógrafo') });
      Object.keys(grupos).forEach(k => {
        const x = grupos[k], n = x.nomes.length, lista = x.nomes.slice(0, 3).join(', ') + (n > 3 ? ' e mais ' + (n - 3) : '');
        const base = { sis: 'frota', origem: 'Manutenção', quando: x.ts, acao: () => irParaAlertas(x.placa), k: 'al:' + x.g + ':' + x.placa, ids: x.ids };
        if (x.g === 'atrasado') add(Object.assign(base, { nivel: 'bad', ic: '🔧', t: x.placa + ': ' + n + (n > 1 ? ' serviços vencidos' : ' serviço vencido'), p: lista + '.', ordem: 1 }));
        else if (x.g === 'andamento') add(Object.assign(base, { nivel: 'info', ic: '🛠️', t: x.placa + ': ' + n + ' em andamento', p: lista + '.', ordem: 8, acompanhar: true }));
        else add(Object.assign(base, { nivel: 'warn', ic: '📅', t: x.placa + ': ' + n + (n > 1 ? ' serviços agendados' : ' serviço agendado'), p: lista + '.', ordem: 7, acompanhar: true }));
      });
      db.agendamentos.forEach(ag => {
        const temAlerta = db.alertas.some(a => a.placa === ag.placa && a.status !== 'resolvido' && normPeca(a.tipo) === normPeca(ag.tipo === 'outro' ? (ag.descricao || 'outro') : ag.tipo));
        if (temAlerta) return;
        const atras = ag.dataPrevista && ag.dataPrevista < hoje, nome = ag.tipo === 'outro' ? (ag.descricao || 'Serviço') : nomeTipo(ag.tipo);
        add({ sis: 'frota', origem: 'Manutenção', nivel: atras ? 'bad' : 'warn', ic: atras ? '⏰' : '📅', t: nome + ': ' + ag.placa, p: 'Agendado para ' + fmtData(ag.dataPrevista) + (atras ? ' — atrasado.' : '.'), acao: () => irParaVeiculo(ag.placa), ordem: atras ? 2 : 9, acompanhar: !atras, k: 'ag:' + (ag.id || ag.placa + ag.tipo + ag.dataPrevista) });
      });
    }
    return lista.sort((a, b) => a.ordem - b.ordem);
  },

  quando(ts) { if (!ts) return ''; const t = typeof ts === 'number' ? ts : Date.parse(ts); if (!t || t < 1.5e12 || t > Date.now() + 864e5) return ''; const m = Math.floor((Date.now() - t) / 60000);
    return m < 2 ? 'agora' : m < 60 ? 'há ' + m + ' min' : m < 1440 ? 'há ' + Math.floor(m / 60) + ' h' : 'há ' + Math.floor(m / 1440) + ' d'; },

  icAviso(n) { return { escala: '📅', podio: '🏆', recado: '💬', checklist: /devolvido/i.test(n.titulo || '') ? '↩️' : '✅', resgate: '🗓️', frota: '🚛', defeito: '🛠️', multa: '🚨' }[n.tipo] || '🔔'; },
  /** Abre o aviso inteiro; depois de visto ele some do Painel (no servidor também). */
  /** Avisos ainda não lidos. O que a pessoa acabou de abrir não volta, mesmo se os dados chegarem do servidor antes de ele anotar a leitura. */
  _lidos: {},
  avisos() { return ((App.dados && App.dados.notificacoes) || []).filter(n => (!n.id || !this._lidos[n.id]) && !this.resolvido(n)); },
  /** Aviso da gestão cujo problema já foi resolvido (checklist aprovado, ocorrência fechada, OS concluída…) some sozinho,
      tenha a pessoa clicado nele ou não. Avisos pessoais (para o motorista) continuam até ele abrir. */
  resolvido(n) {
    if (!/^PERFIL:/i.test(String(n.destino || ''))) return false;
    const d = App.dados || {}, id = String(n.refId || ''), up = v => String(v || '').toUpperCase(), ach = l => (l || []).find(x => String(x.id) === id);
    switch (n.refTipo) {
      case 'checklist': {
        if (/MECANICO/i.test(n.destino)) { const oc = (d.ocorrencias || []).filter(o => String(o.checklistId) === id); return oc.length > 0 && !oc.some(o => ['ABERTA', 'EM_ANDAMENTO'].indexOf(up(o.status)) >= 0); }
        const c = ach(d.checklists); return !!c && up(c.aprovacao) !== 'PENDENTE';
      }
      case 'ocorrencia': { const o = ach(d.ocorrencias); return !!o && ['ABERTA', 'EM_ANDAMENTO', 'AGUARDANDO'].indexOf(up(o.status)) < 0; }
      case 'manutMotorista': { const x = ach(d.manutMotorista); return !!x && up(x.status) !== 'PENDENTE'; }
      case 'resgate': { const x = ach(d.resgates); return !!x && up(x.status) !== 'PENDENTE'; }
      case 'problema': { if (!Array.isArray(d.problemas)) return false; const x = ach(d.problemas); return !x || up(x.status) === 'RESOLVIDO'; }
      case 'os': {
        const o = ach(d.os); if (!o) return false;
        if (['ABERTA', 'EM_ATENDIMENTO', 'AGUARDANDO_PECA'].indexOf(o.status) < 0) return true;                       // OS concluída/cancelada
        const t = String(n.titulo || '');
        if (/Compras|Peça há/i.test(t)) return o.status !== 'AGUARDANDO_PECA';
        if (/Triagem atrasada/i.test(t)) return !!o.triadaEm;
        if (/sem atendimento|não entrou na oficina/i.test(t)) return !!o.iniciadaEm;
        return false;
      }
    }
    return false;
  },
  /** Abre direto o checklist (a tela dele fica por trás). Devolve false se ele não está nos dados deste aparelho. */
  abrirChecklist(id) {
    const S = App.sessao, c = ((App.dados && App.dados.checklists) || []).find(x => String(x.id) === String(id)); if (!c || S.perfil === 'motorista' || (S.sistemas || []).indexOf('fleet') < 0) return false;
    App.abrirAba('checklists'); Motorista.abrirCheckGestao(c, ['master', 'admin'].indexOf(S.perfil) >= 0 && !S.chefe); return true;
  },
  marcarLido(n) {
    App.dados.notificacoes = (App.dados.notificacoes || []).filter(x => x !== n); if (n.id) this._lidos[n.id] = 1;
    if (n.id) API.chamar('lerAviso', { id: n.id }, { fundo: true }).catch(() => {});
  },
  abrirAviso(n) {
    if (n.refTipo === 'checklist' && this.abrirChecklist(n.refId)) { this.marcarLido(n); return; }
    const corpo = h('div', { class: 'aviso-ab' }, h('p', { text: n.texto || '' }));
    if (n.tipo === 'escala' && App.sessao.perfil === 'motorista') corpo.append(h('div', { class: 'modal-actions' }, h('button', { class: 'btn', type: 'button', text: 'Ver minha escala', onclick: () => { m.fechar(); App.abrirAba('escala'); } })));
    if (n.refTipo === 'veiculo' && n.refId && typeof irParaVeiculo === 'function' && (App.sessao.sistemas || []).indexOf('manutencao') >= 0) corpo.append(h('div', { class: 'modal-actions' }, h('button', { class: 'btn', type: 'button', text: 'Abrir o caminhão', onclick: () => { m.fechar(); irParaVeiculo(n.refId); } })));
    if (n.refTipo === 'multa' && App.sessao.perfil === 'master') corpo.append(h('div', { class: 'modal-actions' }, h('button', { class: 'btn', type: 'button', text: 'Abrir as multas', onclick: () => { m.fechar(); App.abrirAba('multas'); } })));
    const m = abrirModal(this.icAviso(n) + ' ' + n.titulo, corpo, { aoFechar: () => { if (App.aba === 'inicio') App.abrirAba('inicio'); } });
    this.marcarLido(n);
  },
  linha(it) {
    const el = h('div', { class: 'item' + (it.acao ? ' click' : ''), role: it.acao ? 'button' : null, tabindex: it.acao ? '0' : null },
      h('div', { class: 'ico ' + it.nivel, text: it.ic }),
      h('div', { class: 'tx' }, h('b', { text: it.t }), h('p', { text: it.p }), h('small', { text: it.origem + (this.quando(it.quando) ? ' · ' + this.quando(it.quando) : '') })),
      it.k ? (it.oculto
        ? h('button', { class: 'btn small secondary', type: 'button', text: 'Voltar a mostrar', onclick: e => { e.stopPropagation(); this.mostrar(it); } })
        : h('button', { class: 'item-ocultar', type: 'button', title: 'Silenciar este aviso', 'aria-label': 'Silenciar este aviso', text: '🔕 Silenciar', onclick: e => { e.stopPropagation(); this.menuOcultar(it, e.currentTarget); } })) : null,
      it.acao ? h('span', { class: 'seta', text: '›' }) : null);
    if (it.acao) { el.onclick = it.acao; el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); it.acao(); } }; }
    return el;
  },

  /** Cartão de um sistema, recolhível. */
  cartao(chave, ic, nome, itens) {
    const rec = this.recolhidos(), aberto = !rec[chave];
    const corpo = h('div', { class: 'grupo-corpo', hidden: aberto ? null : true }, ...itens.map(i => this.linha(i)));
    const seta = h('span', { class: 'chev', text: aberto ? '▾' : '▸' });
    const cab = h('button', { class: 'grupo-cab', type: 'button', 'aria-expanded': aberto ? 'true' : 'false' }, h('span', { class: 'gt', text: ic + '  ' + nome }), h('span', { class: 'cnt', text: String(itens.length) }), seta);
    cab.onclick = () => { const a = corpo.hidden; corpo.hidden = !a; seta.textContent = a ? '▾' : '▸'; cab.setAttribute('aria-expanded', a ? 'true' : 'false'); this.alternar(chave, a); };
    return h('div', { class: 'grupo' }, cab, corpo);
  },
  coluna(titulo, chavePrefixo, itens, vazio) {
    const SIS = { frota: ['🔧', 'Manutenção'], almox: ['📦', 'Almoxarifado'], fleet: ['🚛', 'Fleet'], ponto: ['🕒', 'Ponto'], mei: ['🧾', 'Controle MEI'], portal: ['🏠', 'Geral (cadastros, cupons e avisos)'] }, col = h('div', { class: 'col' }, h('div', { class: 'sec-t', text: titulo }));
    const ordem = Object.keys(SIS).filter(k => itens.some(i => i.sis === k));
    if (!ordem.length) col.append(h('div', { class: 'vazio-ok', text: vazio }));
    ordem.forEach(k => col.append(this.cartao(chavePrefixo + k, SIS[k][0], SIS[k][1], itens.filter(i => i.sis === k))));
    return col;
  },

  render() {
    const r = this.renderBase();
    r.insertBefore(h('div', { class: 'rel-prob-linha' }, App.sessao.perfil === 'master' ? null : h('button', { class: 'btn small secondary', type: 'button', text: '💻 Erro no sistema', title: 'O site ou o aplicativo deu problema? Avise aqui. (Problema no caminhão não é aqui.)', onclick: () => Ajuda.relatar() })), r.firstChild);
    return r;
  },
  renderBase() {
    const S = App.sessao, raiz = h('div', { class: 'painel' }), hora = new Date().getHours();
    const saud = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
    if (S.perfil === 'motorista') return this.renderMotorista(raiz, saud);
    const brutos = this.itens(), ocultosLista = brutos.filter(i => this.estaOculto(i)).map(i => Object.assign(i, { oculto: true }));
    const todos = brutos.filter(i => !this.estaOculto(i)), novos = this.novidades(todos), ehNovo = {}; novos.forEach(i => { ehNovo[this.sig(i)] = 1; });
    const vis = this.filtro === 'ocultos' ? ocultosLista : todos.filter(i => this.filtro === 'tudo' || i.sis === this.filtro);
    const novVis = this.filtro === 'ocultos' ? [] : vis.filter(i => ehNovo[this.sig(i)]), resto = vis.filter(i => !ehNovo[this.sig(i)]);
    const precisa = resto.filter(i => !i.acompanhar), acomp = resto.filter(i => i.acompanhar), n = todos.filter(i => !i.acompanhar).length;
    raiz.append(h('div', { class: 'saudacao' }, h('h2', { text: saud + ', ' + primeiroNome(S.nome) }), h('p', { text: n ? n + (n > 1 ? ' itens precisam de você' : ' item precisa de você') : 'Tudo em dia por aqui.' })));
    const chips = h('div', { class: 'chips' });
    [['tudo', 'Tudo']].concat((S.sistemas || []).indexOf('manutencao') >= 0 ? [['frota', 'Manutenção']] : []).concat((S.sistemas || []).indexOf('fleet') >= 0 && ['master', 'admin'].indexOf(S.perfil) >= 0 ? [['fleet', 'Fleet']] : []).concat(S.pontoPerfil ? [['ponto', 'Ponto']] : []).concat((S.sistemas || []).indexOf('mei') >= 0 && S.perfil !== 'motorista' ? [['mei', 'MEI']] : []).concat(S.perfil === 'master' ? [['portal', 'Geral']] : []).concat([['ocultos', 'Silenciados' + (ocultosLista.length ? ' (' + ocultosLista.length + ')' : '')]]).forEach(([id, nome]) => chips.append(h('button', { class: 'chip' + (this.filtro === id ? ' active' : ''), type: 'button', text: nome, onclick: () => { this.filtro = id; App.abrirAba('inicio'); } })));
    if (novVis.length) raiz.append(h('div', { class: 'novidades', role: 'region', 'aria-label': 'Novidades' },
      h('div', { class: 'sec-t' }, '✨ Novidades desde a última vez ', h('span', { class: 'cnt', text: String(novVis.length) })),
      h('div', { class: 'grupo nov-grupo' }, ...novVis.map(i => this.linha(i))),
      h('small', { class: 'hint', text: 'Na próxima vez que você abrir o Painel, elas vão para o cartão do sistema delas.' })));
    raiz.append(chips, h('div', { class: 'painel-cols' }, this.coluna('Precisa de você', 'p:', precisa, 'Nada pendente. ✅'), this.coluna('Para acompanhar', 'a:', acomp, 'Nada em andamento.'), this.podio()));
    return raiz;
  },

  /** Top 3 do mês, em pódio. */
  podio() {
    const top = (App.dados && App.dados.podio) || [], col = h('div', { class: 'col col-podio' }, h('div', { class: 'sec-t', text: 'Top 3 do mês' }));
    if (!top.length) { col.append(h('div', { class: 'grupo' }, h('div', { class: 'vazio-ok', text: 'Ainda sem pontos neste mês. 🏁' }))); return col; }
    const ordem = [top[1], top[0], top[2]], pos = [2, 1, 3], alt = { 1: 120, 2: 88, 3: 66 }, medalha = { 1: '🥇', 2: '🥈', 3: '🥉' };
    const palco = h('div', { class: 'podio' });
    ordem.forEach((x, i) => { if (!x) return; const p = pos[i];
      palco.append(h('div', { class: 'degrau p' + p }, h('div', { class: 'medalha', text: medalha[p] }), x.avatar ? h('span', { class: 'avatar mot-av' }, avatarNo(x.avatar)) : null, h('b', { text: nomeBonito(x.nome).split(' ')[0] }), h('small', { text: x.pontos.toLocaleString('pt-BR') + ' pts' }), h('div', { class: 'bloco', style: 'height:' + alt[p] + 'px', text: String(p) }))); });
    col.append(h('div', { class: 'grupo podio-card' }, palco, h('ol', { class: 'podio-lista' }, top.map((x, i) => h('li', {}, h('span', { text: (i + 1) + 'º ' + nomeBonito(x.nome) }), h('b', { text: x.pontos.toLocaleString('pt-BR') }))))));
    return col;
  },

  /** Avisos do motorista, com os recados na frente. Aviso antigo, que trazia aprovação e recado no mesmo texto, vira dois. */
  avisosMotorista() {
    const l = [].concat(...this.avisos().map(n => {
      const p = n.tipo === 'checklist' ? String(n.texto || '').split(' Recado da gestão: ') : []; if (p.length < 2) return [n];
      n._falta = n._falta || ['recado', 'checklist'];
      return n._falta.map(t => Object.assign({}, n, { _de: n, tipo: t, titulo: t === 'recado' ? 'Recado da gestão' : n.titulo, texto: t === 'recado' ? p.slice(1).join(' Recado da gestão: ') : p[0] }));
    })), peso = n => n.tipo === 'recado' || /devolvido/i.test(n.titulo) ? 0 : 1;
    return l.map((n, i) => [n, i]).sort((a, b) => peso(a[0]) - peso(b[0]) || a[1] - b[1]).map(x => x[0]);
  },
  /** O motorista viu o aviso: sai do Painel. */
  avisoVisto(n) {
    const o = n._de; if (o) { o._falta = o._falta.filter(t => t !== n.tipo); if (!o._falta.length) this.marcarLido(o); } else this.marcarLido(n);
    if (App.aba === 'inicio') App.abrirAba('inicio');
  },
  deQual(n) { const c = ((App.dados && App.dados.checklists) || []).find(x => String(x.id) === String(n.refId)); return [c ? 'Checklist ' + (c.tipo === 'DIARIO' ? 'diário' : 'semanal') + ' de ' + Motorista.dia(c.data) + ' · ' + c.placa : '', this.quando(n.criadoEm)].filter(Boolean).join(' · '); },
  /** Recado: o card só avisa. O texto aparece ao tocar, e é esse toque que conta como lido (com data e hora no servidor). */
  cardRecado(n) {
    const dev = /devolvido/i.test(n.titulo);
    return h('button', { type: 'button', class: 'av-card recado', onclick: () => this.abrirRecado(n) }, h('span', { class: 'av-cab' }, h('span', { 'aria-hidden': 'true', text: this.icAviso(n) }), h('b', { text: dev ? n.titulo : 'Você tem um recado da gestão' })),
      h('span', { class: 'av-pe' }, h('small', { text: this.deQual(n) }), h('span', { class: 'av-ler', text: dev ? 'Ler o motivo' : 'Ler recado' })));
  },
  abrirRecado(n) {
    abrirModal(this.icAviso(n) + ' ' + n.titulo, h('div', { class: 'aviso-ab' }, h('p', { class: 'rec-tx', text: n.texto || '' }), h('p', { class: 'hint', text: this.deQual(n) + '. Fica guardado no seu Histórico.' })), { aoFechar: () => { if (App.aba === 'inicio') App.abrirAba('inicio'); } });
    Motorista.lerRecado(n.refId);
  },
  cardAprovado(n) {
    return h('section', { class: 'av-card aprovado' }, h('div', { class: 'av-cab' }, h('span', { 'aria-hidden': 'true', text: this.icAviso(n) }), h('b', { text: n.titulo })), h('p', { text: n.texto || '' }),
      h('div', { class: 'av-pe' }, h('small', { text: this.deQual(n) }), h('button', { type: 'button', class: 'btn small secondary', text: 'Ok', onclick: () => this.avisoVisto(n) })));
  },

  /** Painel do motorista, de cima para baixo: caminhão e pontos (lado a lado) → botão do checklist → o que falta → avisos. */
  renderMotorista(raiz, saud) {
    const S = App.sessao, d = App.dados, M = Motorista, e = d.escalaHoje, saldo = Pontos.saldo(), pode = saldo >= Pontos.custo();
    const feito = (d.checklists || []).some(c => String(c.data).slice(0, 10) === M.hoje() && c.aprovacao !== 'REJEITADO');
    const box = h('div', { class: 'mh' });
    raiz.append(h('div', { class: 'saudacao' }, h('h2', { text: saud + ', ' + primeiroNome(S.nome) })), box);
    // 1) meio a meio: o caminhão de hoje e os pontos
    const cam = h('button', { class: 'mh-card mh-cam', type: 'button', 'aria-label': e ? 'Seu caminhão hoje: ' + e.placa + '. Ver minha escala' : 'Sem caminhão hoje. Ver minha escala', onclick: () => App.abrirAba('escala') },
      h('span', { class: 'mh-rot', text: 'Seu caminhão hoje' }),
      e ? placaHtmlEl(e.placa) : h('b', { class: 'mh-sem', text: 'Sem escala' }),
      h('small', { text: e ? (e.origem === 'escala' ? 'Escalado para hoje' + (e.turno ? ' · ' + e.turno : '') : 'Caminhão fixo (sem escala lançada)') : 'Você ainda não está escalado para hoje. Fale com a gestão.' }));
    const pts = h('button', { class: 'mh-card mh-pts' + (pode ? ' pode' : ''), type: 'button', 'aria-label': saldo + ' pontos. Ver histórico e resgatar folgas', onclick: () => Pontos.abrirMotorista() },
      h('span', { class: 'mh-rot', text: 'Seus pontos' }),
      h('b', { class: 'mh-num' }, h('span', { 'aria-hidden': 'true', text: '⭐ ' }), saldo.toLocaleString('pt-BR'), h('small', { text: ' pontos' })),
      h('small', { text: pode ? 'Você já pode resgatar uma folga!' : 'Toque para ver o histórico e resgatar folgas' }));
    box.append(h('div', { class: 'mh-topo' }, cam, pts));
    // 2) o botão do checklist, na largura toda
    box.append(feito ? h('div', { class: 'mh-feito', role: 'status', text: '✅ Checklist de hoje enviado.' })
      : h('button', { class: 'btn mh-ck', type: 'button', text: M.temRascunho() ? 'Continuar o checklist (salvo pela metade)' : 'Fazer o checklist de hoje', onclick: () => App.abrirAba('checklists') }));
    // 3) o que ainda falta
    { const st = M.situacaoCk(); if (d.checklistModelo && d.checklistModelo.diario && !st.semanaFeita) box.append(h('button', { class: 'ck-semana-falta', type: 'button', onclick: () => { M.tipoCk = 'SEMANAL'; App.abrirAba('checklists'); } }, '🗂️ Falta o checklist semanal desta semana', h('small', { text: 'Toque para fazer (já vale como o de hoje)' }))); }
    // 4) avisos: resposta de erro no sistema, avaliação do checklist, escala nova, pódio…
    const av = this.avisosMotorista();
    box.append(h('div', { class: 'sec-t mh-av-t', text: 'Avisos' + (av.length ? ' (' + av.length + ')' : '') }));
    if (!av.length) box.append(h('div', { class: 'vazio-ok', text: 'Nenhum aviso novo. Aqui aparecem a avaliação do seu checklist, escala nova e respostas da gestão.' }));
    av.forEach(n => box.append(n.tipo === 'recado' || /devolvido/i.test(n.titulo) ? this.cardRecado(n) : n.tipo === 'checklist' ? this.cardAprovado(n) : this.linha({ nivel: n.tipo === 'escala' ? 'warn' : 'info', ic: this.icAviso(n), t: n.titulo, p: n.texto, origem: 'Aviso · toque para abrir', quando: n.criadoEm, acao: () => this.abrirAviso(n) })));
    return raiz;
  }
};
/** Placa do GF como elemento DOM (usada fora das telas do GF). */
function placaHtmlEl(placa) {
  const p = String(placa || '').toUpperCase(), mercosul = /^[A-Z]{3}[0-9][A-Z][0-9]{2}$/.test(p);
  return h('div', { class: 'placa-veiculo ' + (mercosul ? 'mercosul' : 'antiga'), style: 'cursor:default' }, h('div', { class: 'placa-topo', text: mercosul ? 'BRASIL' : 'TRANSMARINA' }), h('div', { class: 'placa-numero', text: p }));
}

/** Abre o quadro da oficina (Ordens de serviço) já filtrado pela placa. */
function irParaAlertas(placa) {
  if (typeof osBusca !== 'undefined') { osBusca = String(placa || ''); osFiltro = 'abertas'; }
  App.abrirAba('ordens');
}
