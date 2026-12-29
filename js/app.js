/* Hub: barra lateral (PC), barra inferior (celular), páginas por perfil. As telas de Frota são o GF (js/gf). */
const TODOS_P = ['master', 'admin', 'mecanico', 'motorista'], GESTAO_P = ['master', 'admin'], OFICINA_P = ['master', 'admin', 'mecanico'];
/* Cada aba pertence a um sistema (sis). A barra lateral lista só os sistemas; as abas de cada sistema aparecem no topo (PC) ou na barra inferior (celular). */
const SISTEMAS = [
  { id: 'frota', chave: 'manutencao', nome: 'Manutenção', ic: '🔧', perfis: OFICINA_P, titulo: 'Controle de Manutenção', contador: () => Hub.contarAtencao() },
  { id: 'fleet', chave: 'fleet', nome: 'Fleet', ic: '🚛', perfis: TODOS_P, titulo: 'Fleet' },
  { id: 'ponto', chave: 'ponto', nome: 'Ponto', ic: '🕒', perfis: GESTAO_P, titulo: 'Gestão de Ponto' },
  { id: 'financeiro', chave: 'financeiro', nome: 'Financeiro', ic: '💰', perfis: GESTAO_P, titulo: 'Financeiro' },
  { id: 'escalas', chave: 'escalas', nome: 'Escalas', ic: '📅', perfis: GESTAO_P, titulo: 'Escalas' },
  { id: 'mei', chave: 'mei', nome: 'Controle MEI', ic: '🧾', perfis: GESTAO_P, titulo: 'Controle MEI - Agregados' },
  { id: 'almoxarifado', chave: 'almoxarifado', nome: 'Almoxarifado', ic: '📦', perfis: OFICINA_P, titulo: 'Almoxarifado', contador: () => (typeof Almox !== 'undefined' && App.dados && App.dados.pecas ? Almox.baixas().length : 0) }
];
const ABAS = [
  { id: 'inicio', sis: 'painel', nome: 'Painel Transmarina', curto: 'Painel', ic: '🏠', perfis: TODOS_P },
  { id: 'frota', sis: 'frota', nome: 'Frota & Manutenções', curto: 'Frota', ic: '🚛', perfis: OFICINA_P, gf: 'manutencao' },
  { id: 'dashboard', sis: 'frota', nome: 'Dashboard', curto: 'Dashboard', ic: '📊', perfis: OFICINA_P, gf: 'dashboard' },
  { id: 'ordens', sis: 'frota', nome: 'Ordens de serviço', curto: 'OS', ic: '🧾', perfis: OFICINA_P, gf: 'ordens', contador: () => Hub.contarAtencao() + (typeof contarOSAtencao === 'function' ? contarOSAtencao() : 0) },      // a antiga aba Alertas está dentro do quadro de OS
  { id: 'pneus', sis: 'frota', nome: 'Pneus', curto: 'Pneus', ic: '🛞', perfis: GESTAO_P, gf: 'pneus' },
  { id: 'multas', sis: 'frota', nome: 'Multas', curto: 'Multas', ic: '🚨', perfis: ['master'], hub: () => Multas.telaMultas(), contador: () => Multas.contar() },
  { id: 'checklists', sis: 'fleet', nome: 'Checklist', curto: 'Checklist', ic: '✅', perfis: TODOS_P, hub: () => App.sessao.perfil === 'motorista' ? Motorista.checklist() : Motorista.gestaoChecklists() },
  { id: 'abastecimento', sis: 'fleet', nome: 'Abastecimento', curto: 'Abastecer', ic: '⛽', perfis: ['motorista'], hub: () => Motorista.abastecer() },
  { id: 'defeito', sis: 'fleet', nome: 'Defeito no caminhão', curto: 'Defeito', ic: '🛠️', perfis: ['motorista'], hub: () => Motorista.defeito() },
  { id: 'manutmot', sis: 'fleet', nome: 'Lançar manutenção', curto: 'Manutenção', ic: '🔧', perfis: ['motorista'], hub: () => Motorista.manutencao() },
  { id: 'historico', sis: 'fleet', nome: 'Histórico', curto: 'Histórico', ic: '🗂️', perfis: ['motorista'], hub: () => Motorista.historico() },
  { id: 'escala', sis: 'escalas', nome: 'Escalas', curto: 'Escalas', ic: '📅', perfis: ['motorista'], hub: () => Motorista.escala() },
  { id: 'ocorrencias', sis: 'fleet', nome: 'Ocorrências', curto: 'Ocorrências', ic: '⚠️', perfis: GESTAO_P, hub: () => Motorista.gestaoOcorrencias() },
  { id: 'fleet-defeitos', sis: 'fleet', nome: 'Defeitos relatados', curto: 'Defeitos', ic: '🛠️', perfis: GESTAO_P, hub: () => Motorista.gestaoOcorrencias('relato'), contador: () => ((App.dados && App.dados.ocorrencias) || []).filter(o => o.origem === 'relato' && (o.status === 'ABERTA' || o.status === 'EM_ANDAMENTO')).length },
  { id: 'fleet-abast', sis: 'fleet', nome: 'Abastecimentos', curto: 'Abastecimentos', ic: '⛽', perfis: GESTAO_P, hub: () => Motorista.gestaoLanc('abast') },
  { id: 'fleet-manut', sis: 'fleet', nome: 'Manutenções', curto: 'Manutenções', ic: '🔧', perfis: GESTAO_P, hub: () => Motorista.gestaoLanc('manut'), contador: () => ((App.dados && App.dados.manutMotorista) || []).filter(x => x.status === 'PENDENTE').length },
  { id: 'motoristas', sis: 'fleet', nome: 'Motoristas', curto: 'Motoristas', ic: '👥', perfis: GESTAO_P, hub: () => Motoristas.render() },
  { id: 'ponto-horas', sis: 'ponto', nome: 'Horas extras', curto: 'Horas', ic: '⏱️', perfis: TODOS_P, ponto: 'horas' },
  { id: 'ponto-folgas', sis: 'ponto', nome: 'Controle de folgas', curto: 'Folgas', ic: '🗓️', perfis: TODOS_P, ponto: 'folgas' },
  { id: 'ponto-cartas', sis: 'ponto', nome: 'Gestão: Pontos e Horas', curto: 'Gestão', ic: '📄', perfis: TODOS_P, ponto: 'cartas', pontoPerfis: ['adm'] },
  { id: 'ponto-pendentes', sis: 'ponto', nome: 'Cartas pendentes', curto: 'Pendentes', ic: '✅', perfis: TODOS_P, ponto: 'pendentes' },
  { id: 'fin-escolha', sis: 'financeiro', nome: 'Financeiro', curto: 'Financeiro', ic: '💰', perfis: GESTAO_P, visivel: () => !Financeiro.area, hub: () => Financeiro.escolha() },
  { id: 'fin-voltar', sis: 'financeiro', nome: 'Trocar', curto: 'Trocar', ic: '↩️', perfis: GESTAO_P, visivel: () => !!Financeiro.area, acao: () => Financeiro.voltar() },
  { id: 'fin-rota-lanc', sis: 'financeiro', nome: 'Lançamento', curto: 'Lançamento', ic: '🧾', perfis: GESTAO_P, visivel: () => Financeiro.area === 'rota', fin: 'lanc' },
  { id: 'fin-rota-planilhas', sis: 'financeiro', nome: 'Planilhas', curto: 'Planilhas', ic: '📑', perfis: GESTAO_P, visivel: () => Financeiro.area === 'rota', fin: 'planilhas' },
  { id: 'fin-rota-ticket', sis: 'financeiro', nome: 'Ticket & Escala', curto: 'Ticket', ic: '🎫', perfis: GESTAO_P, visivel: () => Financeiro.area === 'rota', fin: 'ticket' },
  { id: 'fin-rota-balancos', sis: 'financeiro', nome: 'Balanços e Escalas', curto: 'Balanços', ic: '⚖️', perfis: GESTAO_P, visivel: () => Financeiro.area === 'rota', fin: 'balancos' },
  { id: 'fin-rota-hist', sis: 'financeiro', nome: 'Histórico', curto: 'Histórico', ic: '🗓️', perfis: GESTAO_P, visivel: () => Financeiro.area === 'rota', fin: 'hist' },
  { id: 'fin-loja-op', sis: 'financeiro', nome: 'Operacional', curto: 'Operacional', ic: '🏬', perfis: GESTAO_P, visivel: () => Financeiro.area === 'loja', fin: 'loja:operacional' },
  { id: 'fin-loja-fin', sis: 'financeiro', nome: 'Financeiro', curto: 'Financeiro', ic: '💵', perfis: GESTAO_P, visivel: () => Financeiro.area === 'loja', fin: 'loja:financeiro' },
  { id: 'fin-loja-cb', sis: 'financeiro', nome: 'Relatório CB', curto: 'CB', ic: '📄', perfis: GESTAO_P, visivel: () => Financeiro.area === 'loja', fin: 'loja:cb' },
  { id: 'fin-comb-lanc', sis: 'financeiro', nome: 'Lançar faturas', curto: 'Lançar', ic: '⛽', perfis: GESTAO_P, visivel: () => Financeiro.area === 'comb', hub: () => Comb.tela('lanc') },
  { id: 'fin-comb-rel', sis: 'financeiro', nome: 'Relatório do pagamento', curto: 'Relatório', ic: '📄', perfis: GESTAO_P, visivel: () => Financeiro.area === 'comb', hub: () => Comb.tela('rel') },
  { id: 'fin-comb-etq', sis: 'financeiro', nome: 'Etiquetas', curto: 'Etiquetas', ic: '🏷️', perfis: GESTAO_P, visivel: () => Financeiro.area === 'comb', hub: () => Comb.tela('etq') },
  { id: 'fin-comb-cad', sis: 'financeiro', nome: 'Cadastro', curto: 'Cadastro', ic: '👥', perfis: GESTAO_P, visivel: () => Financeiro.area === 'comb', hub: () => Comb.tela('cad') },
  { id: 'esc-escala', sis: 'escalas', nome: 'Escala do dia', curto: 'Escala', ic: '📅', perfis: GESTAO_P, esc: 'scale' },
  { id: 'esc-cad', sis: 'escalas', nome: 'Cadastros', curto: 'Cadastros', ic: '👥', perfis: GESTAO_P, esc: 'catalog' },
  { id: 'esc-fin', sis: 'escalas', nome: 'Financeiro da escala', curto: 'Financeiro', ic: '💰', perfis: GESTAO_P, esc: 'finance', visivel: () => (App.sessao.sistemas || []).indexOf('financeiro') >= 0 },
  { id: 'esc-hist', sis: 'escalas', nome: 'Histórico de cargas', curto: 'Histórico', ic: '🗂️', perfis: GESTAO_P, esc: 'history' },
  { id: 'almox-estoque', sis: 'almoxarifado', nome: 'Estoque', curto: 'Estoque', ic: '📦', perfis: OFICINA_P, hub: () => Almox.tela('estoque'), contador: () => (App.dados && App.dados.pecas ? Almox.baixas().length : 0) },
  { id: 'almox-mov', sis: 'almoxarifado', nome: 'Movimentações', curto: 'Movimentos', ic: '🔁', perfis: OFICINA_P, hub: () => Almox.tela('mov') },
  { id: 'almox-precos', sis: 'almoxarifado', nome: 'Preços e repetição', curto: 'Preços', ic: '💲', perfis: OFICINA_P, hub: () => Almox.tela('precos') },
  { id: 'mei-detalhes', sis: 'mei', nome: 'Visão Detalhada', curto: 'Detalhada', ic: '📋', perfis: GESTAO_P, hub: () => Mei.tela('detalhes') },
  { id: 'mei-resumo', sis: 'mei', nome: 'Lista Geral & Totais', curto: 'Lista Geral', ic: '📊', perfis: GESTAO_P, hub: () => Mei.tela('resumo') },
  { id: 'mei-ordem', sis: 'mei', nome: 'Ordem de compra', curto: 'Ordem', ic: '🧾', perfis: GESTAO_P, hub: () => Mei.telaOrdem() },
  { id: 'podio', sis: 'fleet', nome: 'Pódio', curto: 'Pódio', ic: '🏆', perfis: GESTAO_P, hub: () => Podio.tela() }
];

/* Módulos que só parte das pessoas usa: baixados depois do login, conforme o perfil e os sistemas.
   O motorista não baixa a oficina nem a gestão (no 4G a primeira abertura e cada versão nova ficam bem mais leves).
   Quem pode entrar no modo motorista é gestor: baixa tudo, para voltar ao modo normal sem faltar nada. */
const Modulos = {
  OFICINA: ["js/gf/pneus.js","js/gf/os.js","js/gf/fleet.js","js/almoxarifado.js"],
  GESTAO: ["js/motoristas.js","js/financeiro-comb.js","js/multas.js","js/usuarios.js","js/pendencias.js"],
  MEI: ["js/mei.js"],
  _ok: {}, _vindo: {},
  lista(s, me) {
    const gestor = GESTAO_P.indexOf(s.perfil) >= 0 || !!(me && me.podeMotorista), oficina = gestor || s.perfil !== 'motorista';
    return [].concat(oficina ? this.OFICINA : [], gestor ? this.GESTAO : [], oficina && (s.sistemas || []).indexOf('mei') >= 0 ? this.MEI : []);
  },
  /** Baixa (uma vez) os módulos desta pessoa, na ordem, e espera todos. Se faltar internet, avisa e tenta de novo na próxima vez. */
  async garantir() {
    const s = App.sessao; if (!s) return;
    const v = '?v=' + Online.VERSAO, l = this.lista(s, App._me).filter(a => !this._ok[a]); if (!l.length) return;
    const um = a => this._vindo[a] || (this._vindo[a] = new Promise(ok => {
      const el = document.createElement('script'); el.src = a + v; el.async = false;
      el.onload = () => { this._ok[a] = 1; delete this._vindo[a]; ok(true); };
      el.onerror = () => { el.remove(); delete this._vindo[a]; ok(false); };
      document.head.appendChild(el);
    }));
    const r = await Promise.all(l.map(um));
    if (r.indexOf(false) >= 0) toast('Parte do painel não carregou. Confira a internet e abra de novo.', true);
    if (this._ok['js/gf/pneus.js']) pintarEscalaPneus();
  }
};
/** Faixa de cores do desgaste dos pneus (precisa do módulo de pneus). */
function pintarEscalaPneus() {
  if (typeof ESCALA_DESGASTE !== 'undefined' && $('#pneusEscala')) $('#pneusEscala').style.background = 'linear-gradient(90deg, ' + ESCALA_DESGASTE.map(e => rgbCss(e[1]) + ' ' + Math.round(e[0] * 100) + '%').join(', ') + ')';
}

/** Se o servidor ainda for a versão antiga (sem "sistemas"), usa o padrão do perfil para nada sumir. */
function sistemasPadrao(perfil) {
  const p = { manutencao: ['master', 'admin', 'mecanico'], fleet: TODOS_P, escalas: GESTAO_P, almoxarifado: OFICINA_P, ponto: GESTAO_P, financeiro: ['master'], mei: ['master'] };
  return Object.keys(p).filter(k => p[k].indexOf(perfil) >= 0);
}
/** "JOAO PAULO DE SOUZA" → "Joao Paulo de Souza" (acentos só o master consegue corrigir no cadastro). */
function nomeBonito(n) {
  return String(n || '').trim().toLocaleUpperCase('pt-BR');          // padrão: nomes de pessoas sempre em CAIXA ALTA
}

/** Para saudação: primeiro nome só com a inicial maiúscula ("Bom dia, João"). */
function primeiroNome(n) { const p = String(n || '').trim().split(/\s+/)[0].toLocaleLowerCase('pt-BR'); return p.charAt(0).toLocaleUpperCase('pt-BR') + p.slice(1); }

const Hub = {
  ir(id) { App.abrirAba(id); },
  /** Chamado sempre que App.dados muda: prepara o db do GF e sincroniza alertas automáticos. */
  aposDados(semSync) {
    if (App.sessao.perfil === 'motorista') return;
    // só as listas que o GF usa passam pela limpeza (antes ia tudo: checklists, estoque, pontos…)
    const raw = {}; ['veiculos', 'manutencoes', 'abastecimentos', 'limites', 'alertas', 'agendamentos', 'pneus', 'movPneus'].forEach(k => { raw[k] = limparTextoGF(App.dados[k]); });
    db = normalizarDadosDaPlanilha(raw);
    db.veiculos.forEach(v => garantirLimites(v.placa));
    // depois de um patch (resposta de uma gravação) não sincroniza alertas: a sincronização grava, a gravação devolve patch… e a tela ficaria se redesenhando sozinha
    // nem com o que estava guardado no aparelho (pode faltar aviso que outro já criou): espera os dados do servidor, que chegam em seguida
    if (!semSync && !App._local) { try { sincronizarAlertas(true); } catch (e) { console.error(e); } }
  },
  contarAtencao() { try { return db.alertas.filter(a => a.status !== 'resolvido' && grupoAlerta(a) === 'atrasado').length + ocorrenciasAbertas().filter(o => String(o.status).toUpperCase() === 'ABERTA').length; } catch (e) { return 0; } }   // atrasados + ocorrências dos motoristas pendentes
};

const App = {
  sessao: null, dados: null, aba: 'inicio',

  async iniciar(login) {
    if (login.token) { API.guardar(login.token, login); const m = Local.marca(); if (!m || m.u !== String(login.usuario || '').toLowerCase()) Local.apagar(); }     // outra pessoa neste aparelho: o que era da anterior sai
    let me = login.me || ((login.token && login.usuario && login.acessos) ? login : null);     // o login já traz tudo: poupa uma ida ao servidor (~4 s)
    if (!me) {
      // sessão salva sem nada guardado no aparelho: os dados e o "quem sou eu" numa ida só
      const d = await API.chamar('getBootstrap', { comMe: true });
      me = d.me || await API.chamar('me'); delete d.me; if (d.sucesso) login.dados = d;
    }
    this.aplicarMe(me); await Modulos.garantir();
    $('#auth').hidden = true; $('#app').hidden = false; corBarra('#f3f4f6');
    this.montarUsuario(); this.montarNavegacao();
    if (login.trocarSenha) { exigirTrocaSenha(() => this.recarregar()); return; }
    if (login.dados && login.dados.sucesso) {
      this.dados = login.dados; delete login.dados; this._local = !!login.local;
      if (this._local) this.dados.hoje = hojeAqui(this.dados.hoje);
      await this.aplicarDados(); this.adiantar();
      if (this._local) this.revalidar();      // a tela já está aberta com o que estava guardado: confere com o servidor em seguida
      return;
    }
    // entrou de novo neste aparelho: abre com o que já estava guardado e atualiza logo em seguida
    const loc = await Local.ler(me.usuario);
    if (loc) { this.dados = loc.dados; this.dados.hoje = hojeAqui(this.dados.hoje); this._local = true; await this.aplicarDados(); this.adiantar(); this.revalidar(); return; }
    await this.recarregar(); this.adiantar();
  },
  /** Quem é a pessoa (do login, do "me" ou do que estava guardado). Chamado de novo quando o servidor confirma: perfil ou sistemas mudaram → o menu acompanha. */
  aplicarMe(me) {
    const perfil = (me.acessos && me.acessos.frota) || '';
    if (!perfil) { API.guardar(''); throw new Error('Sua conta ainda não tem acesso a nenhum sistema.'); }
    this._me = { usuario: me.usuario, nome: me.nome, email: me.email, avatar: me.avatar, acessos: me.acessos, pontoPerfil: me.pontoPerfil, sistemas: me.sistemas, chefe: !!me.chefe, modo: me.modo || '', podeMotorista: !!me.podeMotorista };
    if (me.expira) API.lembrar(me);
    this.sessao = Object.assign(this.sessao || {}, { usuario: me.usuario, nome: me.nome, email: me.email, avatar: me.avatar || '🔧', perfil, acessos: me.acessos, pontoPerfil: me.pontoPerfil || '', sistemas: me.sistemas || sistemasPadrao(perfil) });
    this.sessao.chefe = !!me.chefe; document.body.classList.toggle('so-leitura', this.sessao.chefe);
    this.sessao.modo = me.modo || ''; this.sessao.podeMotorista = !!me.podeMotorista; this.faixaModo();
  },
  /** Depois de abrir com os dados guardados no aparelho: busca os de agora (e confirma a sessão). A barrinha do topo mostra que está atualizando. */
  revalidar() {
    API.barra(1);
    return this.recarregar(true, { comMe: true }).finally(() => API.barra(-1));
  },
  /** Guarda neste aparelho o que está na tela (para a próxima abertura ser na hora). Espera o aparelho folgar; várias mudanças seguidas = uma gravação. */
  guardarLocal() {
    clearTimeout(this._tLocal);
    this._tLocal = setTimeout(() => (window.requestIdleCallback || setTimeout)(() => {
      if (!this.sessao || !this.dados || !this._me) return;
      Local.gravar(this.sessao.usuario, Object.assign({}, this._me, { avatar: this.sessao.avatar, nome: this.sessao.nome }), this.dados);
    }, { timeout: 5000 }), 1500);
  },
  /** Com a pessoa parada, já baixa para o aparelho as telas de dentro que ela pode abrir (Ponto, Escalas, Financeiro):
      quando tocar, abrem na hora em vez de esperar o download (no 4G são ~300 KB). Só arquivos do site, nada do servidor. */
  adiantar() {
    if (this._adiantou) return; this._adiantou = true;
    if (GESTAO_P.indexOf(this.sessao.perfil) >= 0 && this.sistemasDoPerfil().some(x => x.id === 'financeiro')) { const s0 = this.sessao; setTimeout(() => { if (this.sessao === s0) Financeiro.adiantar(); }, 3000); }
    const c = navigator.connection; if (c && (c.saveData || /2g/.test(c.effectiveType || ''))) return;
    const v = '?v=' + Online.VERSAO, sis = this.sistemasDoPerfil().map(x => x.id), lista = [];
    if (sis.indexOf('ponto') >= 0) lista.push('ponto/index.html', 'ponto/ponto.css' + v, 'ponto/cartas.js' + v, 'ponto/ponto.js' + v);
    if (sis.indexOf('escalas') >= 0 && this.sessao.perfil !== 'motorista') lista.push('escalas/index.html', 'escalas/escalas.css' + v, 'escalas/escalas.js' + v);
    if (sis.indexOf('financeiro') >= 0) lista.push('financeiro/rota.html', 'financeiro/rota.css' + v, 'financeiro/rota.js' + v, 'financeiro/loja.html', 'financeiro/loja.css' + v, 'financeiro/loja.js' + v);
    if (!lista.length) return;
    const vai = () => { let i = 0; const um = () => { if (i >= lista.length || !this.sessao) return; fetch(lista[i++], { credentials: 'same-origin' }).catch(() => {}).finally(() => setTimeout(um, 150)); }; um(); };
    setTimeout(() => (window.requestIdleCallback || setTimeout)(vai, { timeout: 4000 }), 2500);
  },

  /** Checklists esperando aprovação: já busca o conteúdo por trás, para a tela de aprovar abrir na hora. */
  adiantarChecks() { clearTimeout(this._tCk); this._tCk = setTimeout(() => { if (this.sessao && typeof Motorista !== 'undefined') Motorista.adiantarDetalhes(); }, 800); },
  async recarregar(silencioso, extra) {
    if (!silencioso) setLoading(true);
    // Atualização silenciosa vai para o segundo plano; se a pessoa lançar algo enquanto ela corre, a resposta (que pode
    // ter saído antes do lançamento) é descartada e uma nova é pedida — assim o que acabou de ser lançado não "some".
    if (silencioso) {
      if (this._recFundo) return this._recFundo;
      const pede = extra || {}, vez = async () => { for (let i = 0; i < 3; i++) { const m0 = API.marco, d = await API.chamar('getBootstrap', pede, { fundo: true }); if (API.marco === m0) return d; } return API.chamar('getBootstrap', pede); };
      const ocupado = () => { const a = document.activeElement; return !!$('.overlay.show') || this._sujo || !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.closest('#hubConteudo, #gfRoot')); };
      this._recFundo = vez().then(async d => {
        if (!this.sessao) return;
        if (d.me) { const antes = JSON.stringify([this.sessao.perfil, this.sessao.sistemas, this.sessao.modo]); this.aplicarMe(d.me); delete d.me; Telas.conferir();
          if (JSON.stringify([this.sessao.perfil, this.sessao.sistemas, this.sessao.modo]) !== antes) { this.montarUsuario(); this.montarNavegacao(); } }
        this.dados = d; this._local = false; this.guardarLocal(); this.adiantarChecks();
        // Pessoa preenchendo algo: atualiza números e menus, mas não redesenha a tela por baixo dela.
        if (ocupado()) {
          this.sessao.perfil = d.perfil || this.sessao.perfil; this.juntarHistorico(); Hub.aposDados(); this.montarNavegacao(); Online.atualizar(d);
          const quandoLivre = n => { if (this.dados !== d || !this.sessao) return; if (ocupado() && (n < 600 || this._sujo)) { setTimeout(() => quandoLivre(n + 1), 200); return; } const y = window.scrollY; this.abrirAba(this.abaValida(this.aba)); if (y) window.scrollTo(0, y); };
          setTimeout(() => quandoLivre(0), 200); return;
        }
        await this.aplicarDados(); }).catch(e => {
          // abriu com os dados guardados e não conseguiu falar com o servidor: avisa que o que está na tela pode estar desatualizado
          if (this._local && this.sessao && !/^Sess/.test(e.message || '')) this.avisoSemConexao(true);
          if (/acesso a nenhum sistema/.test(e.message || '')) { toast(e.message, true); this.limparSessao(); }
        }).finally(() => { this._recFundo = null; });
      return this._recFundo;
    }
    try { this.dados = await API.chamar('getBootstrap'); this._local = false; } catch (e) { setLoading(false); if (!silencioso) toast(e.message, true);
      if (!this.dados) { $('#gfRoot').hidden = true; const c = limpar($('#hubConteudo')); c.hidden = false; c.append(h('div', { class: 'card' }, h('h2', { text: 'Não consegui carregar os dados' }), h('p', { class: 'hint', text: e.message }), h('button', { class: 'btn', text: 'Tentar de novo', onclick: () => this.recarregar() }))); }
      return; }
    setLoading(false); await this.aplicarDados();
  },
  /** Faixa "sem conexão" com botão de tentar de novo (funciona no PC e no celular). Tenta sozinha quando a internet volta e a cada 20 s. */
  avisoSemConexao(mostrar) {
    let f = $('#semConexao'); clearInterval(this._semConTimer);
    if (!mostrar) { if (f) f.remove(); return; }
    const tentar = async () => { const b = $('#semConexao button'); if (!b || b.disabled) return; b.disabled = true; b.textContent = 'Tentando…';
      try { await this.atualizarAgora(); this.avisoSemConexao(false); }
      catch (e) { const b2 = $('#semConexao button'); if (b2) { b2.disabled = false; b2.textContent = 'Tentar de novo'; } } };
    if (!f) { f = h('div', { id: 'semConexao', class: 'sem-conexao', role: 'status' }, h('span', { text: 'Sem conexão com o servidor. Mostrando o que estava salvo neste aparelho.' }), h('button', { type: 'button', class: 'btn small', text: 'Tentar de novo', onclick: tentar })); document.body.append(f); }
    this._semConTimer = setInterval(tentar, 20000);
    if (!this._semConOuve) { this._semConOuve = true; window.addEventListener('online', () => { if ($('#semConexao')) tentar(); }); }
  },
  /** Puxar para atualizar (celular): a pessoa está olhando, então vai na frente da fila, sem a tela de "carregando". */
  async atualizarAgora() {
    const d = await API.chamar('getBootstrap', {}, { mudo: true });
    if (!this.sessao) return; this.dados = d; this._local = false; await this.aplicarDados();
  },
  /** ATUALIZAÇÃO AUTOMÁTICA: o servidor manda a versão dos dados desta tela. O aviso de "online" (a cada 30 s) traz a versão
      atual; se mudou por causa de outra pessoa ou de um robô, atualiza sozinho por trás (sem atrapalhar quem está digitando). */
  verResp(action, r) {
    if (action === 'getBootstrap') { this._ver = r._ver; this._ultRec = Date.now(); if (this._semConTimer) this.avisoSemConexao(false); return; }
    if (action === 'presenca') {
      // ainda com os dados guardados no aparelho (o carregamento não chegou): não dá para dizer que a tela está em dia; busca os de agora
      if (!this._ver) { if (this._local) this.recarregar(true); else this._ver = r._ver; return; }
      if (r._ver && r._ver !== this._ver && this.sessao && this.dados) {
        // motorista: o que muda por causa dos outros (pódio, avisos) pode esperar até 2 min — com muitos motoristas ao mesmo tempo,
        // cada gravação de alguém fazia TODOS baixarem os dados de novo (o teste de carga mostrou que isso é metade dos pedidos ao servidor)
        const falta = this.sessao.perfil === 'motorista' ? 120000 - (Date.now() - (this._ultRec || 0)) : 0;
        if (falta <= 0) this.recarregar(true);
        else if (!this._tRec) this._tRec = setTimeout(() => { this._tRec = null; if (this.sessao) this.recarregar(true); }, falta);
      }
      return;
    }
    if (r._verAntes === this._ver) this._ver = r._ver;      // só o que esta pessoa gravou (já veio no patch); se outro gravou antes, o próximo aviso atualiza
  },
  /** Junta as linhas que o servidor devolveu (patch) em App.dados e redesenha logo depois da ação (sem esperar o getBootstrap). */
  aplicarPatch(p) {
    const D = this.dados; if (!D || !p || !p.tabelas) return;
    Object.keys(p.tabelas).forEach(k => {
      const t = p.tabelas[k];
      if (t.cheia) { if (k !== 'manutencoes') D[k] = t.linhas; return; }     // manutenções: a lista do navegador tem o histórico juntado; o recarregamento cuida
      const arr = D[k] || (D[k] = []);
      t.linhas.forEach(row => { const i = arr.findIndex(x => String(x[t.chave]) === String(row[t.chave])); if (i >= 0) arr[i] = row; else arr.push(row); });
    });
    if (p.statusFrota) D.statusFrota = p.statusFrota;
    if (!this._local) this.guardarLocal();
    clearTimeout(this._tPatch);
    this._tPatch = setTimeout(() => {      // várias chamadas seguidas: redesenha uma vez só
      const ocupado = () => { const a = document.activeElement; return !!$('.overlay.show') || this._sujo || !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.closest('#hubConteudo, #gfRoot')); };
      // espera as outras gravações da fila: o GF já mostrou o que a pessoa lançou e ainda não está em App.dados
      const vez = n => { if (!this.sessao) return; if ((ocupado() || API._frente > 0) && (n < 300 || this._sujo)) { this._tPatch = setTimeout(() => vez(n + 1), 150); return; }
        Hub.aposDados(true); this.montarNavegacao();
        const ab = ABAS.find(x => x.id === this.aba); if (ab && (ab.esc || ab.fin || ab.ponto)) return;     // telas em quadro (Ponto, Escalas, Financeiro) não dependem destas tabelas
        const y = window.scrollY; this.abrirAba(this.abaValida(this.aba)); window.scrollTo(0, y); };
      vez(0);
    }, 30);
  },
  async aplicarDados() { this.adiantarChecks();
    this.sessao.perfil = this.dados.perfil || this.sessao.perfil;
    await Modulos.garantir();      // o servidor pode ter mudado o perfil ou os sistemas
    this.juntarHistorico();
    Hub.aposDados(); this.montarUsuario(); this.montarNavegacao();
    if (this.sessao.perfil === 'master') { if (typeof this.dados.usuariosPendentes === 'number') Usuarios.contarPendentes(this.dados.usuariosPendentes); else await Usuarios.contarPendentes(); }
    const y = window.scrollY; this.abrirAba(this.abaValida(this.aba)); if (y) window.scrollTo(0, y);     // recarregar em segundo plano não joga a tela para o topo
    Online.atualizar(this.dados); if (!this._local) this.guardarLocal();
    // checklist que o motorista mandou enviar e não chegou (fechou o app, internet caiu): termina sozinho
    if (this.sessao.perfil === 'motorista') { setTimeout(() => Motorista.retomarEnvioCk(), 0);
      if (!this._ouveFilaCk) { this._ouveFilaCk = true; const ret = () => { if (this.sessao && this.dados) Motorista.retomarEnvioCk(); }; window.addEventListener('online', ret); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') ret(); }); } }
    // depois de abrir: completa os últimos 12 meses em segundo plano, sem travar a tela
    if (this.hist && !this.hist.fundo) { this.hist.fundo = true; setTimeout(() => this.pedirHistorico(this.isoMenos(365)), 2500); }
  },

  abasDoPerfil() { const sis = this.sistemasDoPerfil().map(x => x.id), pp = this.sessao.pontoPerfil || ''; return ABAS.filter(a => a.perfis.indexOf(this.sessao.perfil) >= 0 && (a.sis === 'painel' || sis.indexOf(a.sis) >= 0) && (!a.visivel || a.visivel()) && (!a.ponto || (pp && (a.pontoPerfis || ['adm', 'encarregado']).indexOf(pp) >= 0))); },
  abaValida(id) { if (id === 'alertas') id = 'ordens'; const a = this.abasDoPerfil().find(x => x.id === id); return a ? id : 'inicio'; },
  /** O motorista vê a escala dele (só consulta) num botão próprio, fora do Fleet: quem tem o Fleet tem o Escalas. */
  sistemasDoPerfil() { const v0 = this.sessao.sistemas || [], v = this.sessao.perfil === 'motorista' && v0.indexOf('fleet') >= 0 && v0.indexOf('escalas') < 0 ? v0.concat('escalas') : v0; return SISTEMAS.filter(x => v.indexOf(x.chave) >= 0); },
  abaAtual() { return ABAS.find(x => x.id === this.aba); },

  /* ---- usuário / menu ---- */
  montarUsuario() {
    const S = this.sessao, pend = S.perfil === 'master' ? (Usuarios.pendentes || 0) + ((this.dados && this.dados.pendenciasPlaca) || 0) : 0;
    const av = () => { const e = h('span', { class: 'avatar' }, avatarNo(S.avatar)); if (pend) e.append(h('span', { class: 'dot', text: String(pend) })); return e; };
    const su = limpar($('#sideUser')); su.append(av(), h('div', {}, h('div', { class: 'nm', text: nomeBonito(S.nome), title: nomeBonito(S.nome) }), h('small', { text: rotuloPerfil(S) })));
    su.onclick = e => { e.stopPropagation(); this.menuPerfil(su, true); };
    const tu = limpar($('#topUser')); tu.append(avatarNo(S.avatar)); if (pend) tu.append(h('span', { class: 'dot', text: String(pend) }));
    tu.onclick = e => { e.stopPropagation(); this.menuPerfil(tu, false); };
  },
  menuPerfil(ancora, paraCima) {
    const antigo = $('#perfilPop'); if (antigo) { antigo.remove(); return; }
    const S = this.sessao, pop = h('div', { class: 'pop', id: 'perfilPop' }, h('div', { class: 'nome' }, nomeBonito(S.nome), h('small', { text: rotuloPerfil(S) })), h('hr'),
      h('button', { onclick: () => { pop.remove(); Perfil.abrir(); } }, '✏️ Editar perfil'));
    if (S.perfil === 'master') {
      const np = (this.dados && this.dados.pendenciasPlaca) || 0;
      pop.append(h('button', { onclick: () => { pop.remove(); Usuarios.abrir(); } }, '👥 Usuários', Usuarios.pendentes ? h('span', { class: 'badge red', text: String(Usuarios.pendentes) }) : null),
        h('button', { onclick: () => { pop.remove(); Pendencias.abrir(); } }, '🧾 Pendências de placa', np ? h('span', { class: 'badge red', text: String(np) }) : null));
    }
    if (S.podeMotorista) pop.append(h('button', { class: 'pop-modo', onclick: () => { pop.remove(); this.trocarModo(S.modo === 'motorista' ? '' : 'motorista'); } }, S.modo === 'motorista' ? '↩️ Voltar para o meu perfil' : '🚚 Entrar como motorista'));
    pop.append(h('button', { onclick: () => { pop.remove(); Ajuda.abrir(); } }, '❓ Ajuda'));
    // o master é quem conserta: ele só vê os erros relatados, não o botão de relatar
    if (S.perfil !== 'master') pop.append(h('button', { onclick: () => { pop.remove(); Ajuda.relatar(); } }, '💻 Erro no sistema'));
    if (S.perfil === 'master') { const np2 = ((this.dados && this.dados.problemas) || []).length; pop.append(h('button', { onclick: () => { pop.remove(); Ajuda.problemas(); } }, '💻 Erros do sistema relatados', np2 ? h('span', { class: 'badge red', text: String(np2) }) : null)); }
    pop.append(h('hr'), h('button', { onclick: () => { pop.remove(); this.sair(); } }, '🚪 Sair do sistema'), h('small', { class: 'pop-versao', text: 'Versão ' + Online.VERSAO }));
    document.body.append(pop);
    const r = ancora.getBoundingClientRect(), w = pop.offsetWidth, hh = pop.offsetHeight;
    pop.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, paraCima ? r.left : r.right - w)) + 'px';
    pop.style.top = (paraCima ? Math.max(8, r.top - hh - 8) : r.bottom + 8) + 'px';
    if (window.Toque) Toque.abrirMenu(pop, ancora);      // abre a partir do nome/foto tocado, já no lugar certo
  },

  /** Quem também dirige troca entre o perfil dele e o modo motorista (checklist, abastecimento, defeito…). */
  async trocarModo(modo) {
    setLoading(true);
    try { await API.chamar('trocarModo', { modo }); try { sessionStorage.setItem('trm.aviso', modo ? '🚚 Modo motorista: faça o checklist, abasteça e relate defeitos. Para voltar, use o botão lá em cima.' : 'De volta ao seu perfil.'); } catch (e) {} location.reload(); }
    catch (e) { setLoading(false); toast(e.message, true); }
  },
  /** Faixa fixa no topo enquanto está no modo motorista, com o botão para voltar. */
  faixaModo() {
    try { const a = sessionStorage.getItem('trm.aviso'); if (a) { sessionStorage.removeItem('trm.aviso'); setTimeout(() => toast(a), 600); } } catch (e) {}
    let f = $('#faixaModo'); const on = this.sessao && this.sessao.modo === 'motorista';
    document.body.classList.toggle('modo-motorista', !!on);
    if (!on) { if (f) f.remove(); return; }
    if (!f) { f = h('div', { id: 'faixaModo', class: 'faixa-modo' }, h('span', { text: '🚚 Você está no modo motorista' }), h('button', { type: 'button', text: 'Voltar para o meu perfil', onclick: () => this.trocarModo('') })); document.body.prepend(f); }
  },

  /* ---- navegação ---- */
  badge(a) { try { return a.contador ? a.contador() : 0; } catch (e) { return 0; } },
  montarNavegacao() {
    const lado = Desliza.limpar($('#sideNav')), atual = this.abaAtual(), sisAtual = atual ? atual.sis : 'painel';
    const item = (id, ic, nome, ativo, futuro, n, clique) => h('button', { class: 'side-item' + (futuro ? ' futuro' : '') + (ativo ? ' active' : ''), 'aria-current': ativo ? 'page' : null, dataset: { aba: id }, title: nome, onclick: futuro ? null : clique },
      h('span', { class: 'ic', text: ic }), nome, n ? h('span', { class: 'n', text: String(n) }) : null, futuro ? h('span', { class: 'tag', text: 'em breve' }) : null);
    lado.append(item('inicio', '🏠', 'Painel Transmarina', sisAtual === 'painel', false, 0, () => this.tocarAba('inicio')));
    const abasP = this.abasDoPerfil(), sis = this.porUso(this.sistemasDoPerfil()), ativos = sis.filter(x => !x.futuro && abasP.some(a => a.sis === x.id)), breve = sis.filter(x => x.futuro);
    if (ativos.length) lado.append(h('div', { class: 'side-sec', text: 'Sistemas' }), ...ativos.map(x => item(x.id, x.ic, x.nome, sisAtual === x.id, false, this.badge(x), () => this.abrirSistema(x.id))));
    if (breve.length) lado.append(h('div', { class: 'side-sec', text: 'Em breve' }), ...breve.map(x => item(x.id, x.ic, x.nome, false, true, 0)));

    // abas do sistema aberto (topo, PC)
    const rolagem = $('#subTabs').scrollLeft, topo = Desliza.limpar($('#subTabs')), abasSis = this.abasDoPerfil().filter(a => a.sis === sisAtual && sisAtual !== 'painel');
    topo.hidden = !abasSis.length; $('.hub-bar').hidden = topo.hidden;
    abasSis.forEach(a => { const n = this.badge(a); topo.append(h('button', { type: 'button', class: 'subtab' + (a.id === this.aba ? ' active' : ''), 'aria-current': a.id === this.aba ? 'page' : null, dataset: { aba: a.id }, onclick: () => this.tocarAba(a.id) }, a.ic ? h('span', { class: 'st-ic' }, icone(a.ic)) : null, a.nome, n ? h('span', { class: 'n', text: String(n) }) : null)); });

    // a faixa de abas é refeita a cada troca: mantém onde a pessoa tinha deslizado e garante a aba ativa à vista (senão "pula" para o começo)
    topo.scrollLeft = rolagem;
    { const at = $('.subtab.active', topo); if (at && topo.scrollWidth > topo.clientWidth) { const e0 = at.offsetLeft, d0 = e0 + at.offsetWidth;
      if (e0 < topo.scrollLeft) topo.scrollLeft = Math.max(0, e0 - 24); else if (d0 > topo.scrollLeft + topo.clientWidth) topo.scrollLeft = d0 - topo.clientWidth + 24; } }
    Desliza.por(topo, sisAtual);
    // barra inferior (celular): Painel + um botão por sistema ativo + Mais. As abas do sistema aparecem numa faixa no topo.
    const barra = Desliza.limpar($('#bottombar'));
    // Os botões do meio são os atalhos que a pessoa escolheu (sistemas ou telas); sem escolha, um por sistema.
    const bt = (id, ic, nome, ativo, n, clique) => h('button', { dataset: { aba: id }, class: ativo ? 'active' : '', 'aria-current': ativo ? 'page' : null, onclick: clique }, h('span', { class: 'ic' }, icone(ic)), nome, n ? h('span', { class: 'n', text: String(n) }) : null);
    barra.append(bt('inicio', '🏠', 'Painel', sisAtual === 'painel', 0, () => this.tocarAba('inicio')));
    const ats = this.atalhos(), telaFixa = ats.some(o => o.tipo === 'a' && o.a.id === this.aba);
    ats.forEach(o => barra.append(o.tipo === 's' ? bt(o.x.id, o.ic, o.nome, sisAtual === o.x.id && !telaFixa, this.badge(o.x), () => this.abrirSistema(o.x.id))
      : bt(o.a.id, o.ic, o.nome, this.aba === o.a.id, this.badge(o.a), () => this.tocarAba(o.a.id))));
    barra.append(bt('mais', '⋯', 'Mais', false, 0, () => this.abrirMais()));
    Desliza.por(lado); Desliza.por(barra);
  },
  /* ---- atalhos da barra de baixo (celular): cada pessoa escolhe quais sistemas/telas ficam em destaque ---- */
  ATALHOS_MAX: 5,
  opcoesAtalho() {
    const abas = this.abasDoPerfil(), out = [];
    this.sistemasDoPerfil().filter(x => !x.futuro && abas.some(a => a.sis === x.id)).forEach(x => {
      out.push({ k: 's:' + x.id, tipo: 's', ic: x.ic, nome: x.nome, grupo: x.nome, x });
      abas.filter(a => a.sis === x.id && !a.visivel && !a.acao).forEach(a => out.push({ k: 'a:' + a.id, tipo: 'a', ic: a.ic, nome: a.curto || a.nome, longo: a.nome, grupo: x.nome, a }));
    });
    return out;
  },
  chaveAtalhos() { return 'trm.atalhos.' + ((this.sessao && this.sessao.usuario) || ''); },
  atalhosSalvos() { try { const v = JSON.parse(localStorage.getItem(this.chaveAtalhos()) || 'null'); return Array.isArray(v) ? v : null; } catch (e) { return null; } },
  atalhos() {
    const ops = this.opcoesAtalho(), esc = this.atalhosSalvos();
    const val = esc ? esc.map(k => k === 'a:alertas' ? 'a:ordens' : k).map(k => ops.find(o => o.k === k)).filter((o, i, a) => o && a.indexOf(o) === i).slice(0, this.ATALHOS_MAX) : [];      // atalho antigo de Alertas vira o de OS
    return val.length ? val : ops.filter(o => o.tipo === 's').slice(0, this.ATALHOS_MAX);
  },
  configAtalhos() {
    const ops = this.opcoesAtalho(), MAX = this.ATALHOS_MAX, marcados = this.atalhos().map(o => o.k), corpo = h('div', { class: 'atalhos-cfg' });
    const conta = h('div', { class: 'atalhos-conta' }), caixas = [];
    const atualizar = () => { const n = marcados.length; conta.textContent = n + ' de ' + MAX + ' escolhidos · Painel e Mais ficam sempre'; caixas.forEach(({ cb, o }) => { cb.disabled = !cb.checked && n >= MAX; }); };
    corpo.append(h('p', { class: 'dim', text: 'Escolha o que fica fixo na barra de baixo do celular. Pode ser um sistema inteiro (abre a última tela usada) ou uma tela específica.' }), conta);
    let grupo = '';
    ops.forEach(o => {
      if (o.grupo !== grupo) { grupo = o.grupo; corpo.append(h('div', { class: 'side-sec', text: grupo })); }
      const cb = h('input', { type: 'checkbox' }); cb.checked = marcados.indexOf(o.k) >= 0;
      cb.onchange = () => { const i = marcados.indexOf(o.k); if (cb.checked && i < 0) marcados.push(o.k); if (!cb.checked && i >= 0) marcados.splice(i, 1); atualizar(); };
      caixas.push({ cb, o });
      corpo.append(h('label', { class: 'atalho-op' + (o.tipo === 's' ? ' sis' : '') }, cb, h('span', { class: 'ic' }, icone(o.ic)), h('span', { class: 'tx', text: o.tipo === 's' ? o.nome + ' (sistema)' : (o.longo || o.nome) })));
    });
    const salvar = h('button', { class: 'btn', type: 'button', text: 'Salvar' }), padrao = h('button', { class: 'btn secondary', type: 'button', text: 'Voltar ao padrão' });
    corpo.append(h('div', { class: 'modal-actions' }, padrao, salvar));
    const m = abrirModal('⭐ Atalhos da barra', corpo);
    salvar.onclick = () => { if (!marcados.length) { toast('Escolha pelo menos um atalho (ou volte ao padrão).', true); return; } const ordem = ops.map(o => o.k).filter(k => marcados.indexOf(k) >= 0); try { localStorage.setItem(this.chaveAtalhos(), JSON.stringify(ordem)); } catch (e) {} m.fechar(); this.montarNavegacao(); toast('Barra de baixo atualizada.'); };
    padrao.onclick = () => { try { localStorage.removeItem(this.chaveAtalhos()); } catch (e) {} m.fechar(); this.montarNavegacao(); toast('Barra de baixo voltou ao padrão.'); };
    atualizar();
  },
  /* ---- ordem do menu da esquerda: os sistemas que a pessoa mais abre ficam em cima ---- */
  chaveUso() { return 'trm.uso.' + ((this.sessao && this.sessao.usuario) || ''); },
  usoSalvo() { try { const v = JSON.parse(localStorage.getItem(this.chaveUso()) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } },
  /** Uso de hoje: cada abertura vale 1 e perde metade do peso a cada 14 dias (o menu acompanha quem muda de rotina). */
  pesoUso(u, dia) { return u && u[0] > 0 ? u[0] * Math.pow(0.5, Math.max(0, dia - u[1]) / 14) : 0; },
  diaUso() { return Math.floor((Date.now() - 3 * 36e5) / 864e5); },
  contarUso(sis) {
    if (!this.sessao || !SISTEMAS.some(x => x.id === sis)) return;
    const d = this.diaUso(), v = this.usoSalvo(); v[sis] = [Math.round((this.pesoUso(v[sis], d) + 1) * 1000) / 1000, d];
    try { localStorage.setItem(this.chaveUso(), JSON.stringify(v)); } catch (e) {}
  },
  /** A ordem é decidida ao abrir o portal (e uma vez por dia): o menu não muda de lugar enquanto a pessoa está clicando. */
  porUso(lista) {
    const d = this.diaUso(), k = this.chaveUso() + '|' + d;
    if (!this._ordemUso || this._ordemUso.k !== k) { const v = this.usoSalvo(), p = {}; SISTEMAS.forEach(x => { p[x.id] = this.pesoUso(v[x.id], d); }); this._ordemUso = { k, p }; }
    const p = this._ordemUso.p; return lista.slice().sort((a, b) => p[b.id] - p[a.id]);
  },
  abrirSistema(id) {
    const abas = this.abasDoPerfil().filter(a => a.sis === id); if (!abas.length) return;
    const ult = this.ultimaAba && this.ultimaAba[id]; this.tocarAba(abas.find(a => a.id === ult) ? ult : abas[0].id);
  },

  /** lembrar: veio do menu (volta para onde a pessoa estava nessa aba). Sem isso: a mesma aba redesenhada fica onde estava; outra aba abre no topo. */
  abrirAba(id, lembrar) {
    this._sujo = false;      // trocou ou redesenhou a tela de propósito: o formulário que estava sendo preenchido saiu
    if (id === 'alertas') id = 'ordens';      // a aba Alertas entrou no quadro de Ordens de serviço (links e avisos antigos continuam funcionando)
    const a = ABAS.find(x => x.id === id); if (!a) return;
    if (a.acao) { a.acao(); return; }
    { const de = ABAS.find(x => x.id === this.aba); if (!de || de.sis !== a.sis) this.contarUso(a.sis); }
    const ant = this.aba, y0 = window.scrollY; (this._rolagem = this._rolagem || {})[ant] = y0;
    if (id === 'inicio' && ant !== 'inicio' && typeof Inicio !== 'undefined') Inicio._novaVisita = true;      // voltou ao Painel: o que era novidade vai para a lista do sistema
    this.aba = id; (this.ultimaAba = this.ultimaAba || {})[a.sis] = id;
    this.montarNavegacao();
    const sis = SISTEMAS.find(x => x.id === a.sis);
    $('#tituloTopo').textContent = a.gf ? ((sis && sis.titulo) || a.nome) : a.nome;
    Pontos.chip(); $('.hub-top').classList.remove('vazio');
    $('#tituloTopo').hidden = !$('#subTabs').hidden;     // com abas visíveis o título só repetiria o nome da aba
    document.body.dataset.sis = (a.sis === 'ponto' || a.sis === 'fleet' || a.sis === 'financeiro') ? a.sis : '';
    const hubC = limpar($('#hubConteudo')), gfR = $('#gfRoot');
    $('#btnImprimir').hidden = !(a.gf && OFICINA_P.indexOf(this.sessao.perfil) >= 0);
    const dash = $('#tab-dashboard'); if (dash) dash.classList.toggle('dash-mec', this.sessao.perfil === 'mecanico');
    if (a.esc) {
      PontoHub.esconder(); FinHub.esconder(); hubC.hidden = true; gfR.hidden = true; if ($('#tituloTopo').hidden) $('.hub-top').classList.add('vazio'); EscHub.abrir(a.esc);
    } else if (a.fin) {
      EscHub.esconder(); PontoHub.esconder(); hubC.hidden = true; gfR.hidden = true; if ($('#tituloTopo').hidden) $('.hub-top').classList.add('vazio'); FinHub.abrir(a.fin);
    } else if (a.ponto) {
      EscHub.esconder(); FinHub.esconder(); hubC.hidden = true; gfR.hidden = true; if ($('#tituloTopo').hidden) $('.hub-top').classList.add('vazio'); PontoHub.abrir(a.ponto);
    } else if (a.gf) {
      EscHub.esconder(); PontoHub.esconder(); FinHub.esconder(); hubC.hidden = true; gfR.hidden = false;
      $$('#gfRoot > .tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + a.gf));
      gfAba = a.gf; renderTelaAtual();
    } else {
      EscHub.esconder(); PontoHub.esconder(); FinHub.esconder(); gfR.hidden = true; hubC.hidden = false;
      if (a.hub) hubC.append(a.hub());
      else if (a.soon) hubC.append(h('div', { class: 'card soon' }, h('b', { text: a.nome }), a.soon));
      else hubC.append(Inicio.render());
    }
    // a tela não pula para o topo quando só foi redesenhada (depois de salvar, aprovar, marcar…)
    window.scrollTo(0, id === ant ? y0 : lembrar ? (this._rolagem[id] || 0) : 0);
  },
  /** Toque numa aba do menu: na aba em que já está, sobe para o topo; noutra, volta para onde estava nela. */
  tocarAba(id) {
    if (id === this.aba) { try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); } return; }
    this.abrirAba(id, true);
  },
  /** "Mais" do celular: só o menu geral (sistemas, conta, sair). As abas de cada sistema ficam na faixa do topo. */
  abrirMais() {
    const S = this.sessao, caixa = h('div'), m = abrirModal('Menu', caixa), item = (ic, texto, fn, extra) => h('button', { class: 'mais-item', type: 'button', disabled: fn ? null : true, onclick: fn ? () => { m.fechar(); fn(); } : null }, h('span', { class: 'ic', text: ic }), h('span', { class: 'tx', text: texto }), extra || null);
    caixa.append(h('div', { class: 'side-sec', text: 'Sistemas' }));
    const abas = this.abasDoPerfil();                                     // sistema sem nenhuma tela para esta pessoa não aparece
    this.sistemasDoPerfil().filter(x => x.futuro || abas.some(a => a.sis === x.id)).forEach(x => caixa.append(item(x.ic, x.nome, x.futuro ? null : () => this.abrirSistema(x.id), x.futuro ? h('small', { text: 'em breve' }) : null)));
    caixa.append(h('div', { class: 'side-sec', text: 'Minha conta' }), item('✏️', 'Editar perfil', () => Perfil.abrir()), item('⭐', 'Atalhos da barra de baixo', () => this.configAtalhos()));
    if (S.perfil === 'master') {
      const np = (this.dados && this.dados.pendenciasPlaca) || 0;
      caixa.append(item('👥', 'Usuários', () => Usuarios.abrir(), Usuarios.pendentes ? h('span', { class: 'badge red', text: String(Usuarios.pendentes) }) : null), item('🧾', 'Pendências de placa', () => Pendencias.abrir(), np ? h('span', { class: 'badge red', text: String(np) }) : null));
    }
    if (S.podeMotorista) caixa.append(S.modo === 'motorista' ? item('↩️', 'Voltar para o meu perfil', () => this.trocarModo('')) : item('🚚', 'Entrar como motorista', () => this.trocarModo('motorista')));
    caixa.append(item('❓', 'Ajuda', () => Ajuda.abrir())); if (S.perfil !== 'master') caixa.append(item('💻', 'Erro no sistema', () => Ajuda.relatar()));
    if (S.perfil === 'master') { const np2 = ((this.dados && this.dados.problemas) || []).length; caixa.append(item('💻', 'Erros do sistema relatados', () => Ajuda.problemas(), np2 ? h('span', { class: 'badge red', text: String(np2) }) : null)); }
    caixa.append(item('🚪', 'Sair do sistema', () => this.sair()));
  },

  async sair() { Local.apagar(); try { await API.chamar('logout', {}, { semExpirar: true }); } catch (e) {} this.limparSessao(); Local.apagar(); },      // de novo no fim: uma resposta que chegou durante a saída não fica guardada
  limparSessao() {
    this._ver = ''; this._ordemUso = null; if (typeof Usuarios !== 'undefined') { Usuarios.lista = null; Usuarios._pref = false; }      // a lista de usuários é do master que saiu
    clearTimeout(this._tLocal); this._me = null; this._local = false;
    API.guardar(''); Online.parar(); document.body.classList.remove('so-leitura'); this.sessao = null; this.dados = null; this.hist = null; if (typeof Motorista !== 'undefined') Motorista._dets = {}; this.aba = 'inicio'; this.ultimaAba = {}; veiculoSel = null; PontoHub.reiniciar(); FinHub.reiniciar(); EscHub.reiniciar(); if (typeof Mei !== 'undefined') Mei.reiniciar();
    $$('.overlay.show').forEach(o => { if (!o.id) o.remove(); else o.classList.remove('show'); });
    const p = $('#perfilPop'); if (p) p.remove();
    $('#app').hidden = true; $('#auth').hidden = false; corBarra('#140405'); Auth.mostrar('entrar');
  },
  async retomar() {
    // Sessão vencida (12 h): já mostra o login, sem esperar o servidor dizer isso (era ~4 s de animação a mais toda manhã)
    if (API.token() && API.vencida()) API.guardar('');
    // Sem sessão: a abertura roda enquanto o servidor acorda, e sai mostrando o login.
    if (!API.token()) { Auth.mostrar('entrar'); await Splash.minimo(); Splash.sair(); return; }
    $('#auth').hidden = true; Splash.carregando();
    try {
      // Com sessão salva e os dados guardados no aparelho: a tela abre com eles assim que a animação termina e se atualiza em seguida.
      const m = API.meta(), loc = m && m.u ? await Local.ler(m.u) : null;
      await Promise.all([this.iniciar(loc ? { me: loc.me, dados: loc.dados, local: true } : {}), Splash.minimo()]);
    }
    catch (e) { if (/acesso a nenhum sistema/.test(e.message || '')) toast(e.message, true); $('#app').hidden = true; $('#auth').hidden = false; Auth.mostrar('entrar'); }
    Splash.sair();
  },

  /* ---------- histórico em partes ---------- */
  hist: null,          // { inicio: data mais antiga já completa, completo, lotes: registros antigos já buscados, carregando }
  isoMenos(dias) { const b = new Date(((this.dados && this.dados.hoje) || new Date().toISOString().slice(0, 10)) + 'T12:00:00'); b.setDate(b.getDate() - dias); return b.toISOString().slice(0, 10); },
  /** Junta o que já foi buscado do histórico aos dados novos (o recarregar traz só os 6 meses). */
  juntarHistorico() {
    const d = this.dados; if (!d || !d.historico) return;
    if (!this.hist) { this.hist = { inicio: d.historico.desde, completo: false, lotes: { manutencoes: [], abastecimentos: [], alertas: [] } }; return; }
    Object.keys(this.hist.lotes).forEach(k => { if (!d[k]) return; const ids = new Set(d[k].map(x => x.id)); this.hist.lotes[k].forEach(x => { if (!ids.has(x.id)) d[k].push(x); }); });
  },
  /** Busca o histórico a partir de "de" ('' = tudo). Devolve true se buscou algo novo. */
  precisaHistorico(de) { const h = this.hist; return !!(h && !h.completo && (!de || de < h.inicio)); },
  async pedirHistorico(de, avisar) {
    const h = this.hist; if (!this.precisaHistorico(de) || h.carregando) return false;
    h.carregando = true; if (avisar) toast('Buscando o histórico mais antigo…');
    try {
      const r = await API.chamar('getHistorico', { de: de || '', ate: h.inicio }, avisar ? {} : { fundo: true });
      ['manutencoes', 'abastecimentos', 'alertas'].forEach(k => { h.lotes[k] = h.lotes[k].concat(r[k] || []); });
      h.inicio = de || '0000-00-00'; if (!de) h.completo = true;
      this.juntarHistorico(); Hub.aposDados();
      if (this.aba && (ABAS.find(a => a.id === this.aba) || {}).gf) renderTelaAtual();
      return true;
    } catch (e) { if (avisar) toast(e.message, true); return false; }
    finally { h.carregando = false; }
  }
};

document.addEventListener('DOMContentLoaded', () => {
  if (window.Toque) Toque.puxarParaAtualizar(() => App.atualizarAgora(), () => !!App.sessao && window.innerWidth <= 820 && !$('#app').hidden && (!$('#hubConteudo').hidden || !$('#gfRoot').hidden) && !$('.overlay.show') && !$('#perfilPop'), () => [$('#hubConteudo'), $('#gfRoot')]);
  API.aoExpirar = () => { if (App.sessao) { toast('Sua sessão expirou. Entre novamente.', true); App.limparSessao(); } };
  document.addEventListener('click', e => { const p = $('#perfilPop'); if (p && !p.contains(e.target)) p.remove(); const o = $('#ocultarPop'); if (o && !o.contains(e.target)) o.remove(); });
  (function () {
    const btn = $('#sideToggle'); if (!btn) return;
    const aplicar = min => { document.body.classList.toggle('side-min', min); btn.textContent = min ? '»' : '«'; btn.title = min ? 'Expandir menu' : 'Recolher menu'; btn.setAttribute('aria-label', btn.title); };
    let min = false; try { min = localStorage.getItem('trm.sidemin') === '1'; } catch (e) {}
    aplicar(min);
    btn.addEventListener('click', () => { min = !document.body.classList.contains('side-min'); aplicar(min); try { localStorage.setItem('trm.sidemin', min ? '1' : '0'); } catch (e) {} setTimeout(() => window.dispatchEvent(new Event('resize')), 220); });
  })();
  API.aquecer();
  let _ultVis = Date.now();
  document.addEventListener('visibilitychange', () => { if (document.hidden) { _ultVis = Date.now(); return; } if (App.sessao && !$('.overlay.show') && Date.now() - _ultVis > 1800000) App.recarregar(true); });   // até 30 min fora: o aviso de online (abaixo) já confere a versão e só baixa tudo se algo mudou
  $$('.logo-img').forEach(lg => { const sem = () => { lg.style.display = 'none'; const t = $('.logo-txt', lg.parentNode); if (t) t.hidden = false; }; lg.addEventListener('error', sem); if (lg.complete && lg.naturalWidth === 0) sem(); });
  pintarEscalaPneus();
  App.retomar();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
});

/* Dica de rolagem: marca a faixa de abas que ainda tem conteúdo escondido (borda esmaecida) e dá um empurrãozinho na primeira vez. */
(function () {
  let agendado = false, nudged = false, ultH = -1;
  // altura da faixa de abas fixa embaixo (celular): o conteúdo e os iframes descontam
  function abasH() { const a = document.getElementById('subTabs'), v = a && !a.hidden && window.innerWidth <= 820 ? a.offsetHeight : 0;
    if (v !== ultH) { ultH = v; document.documentElement.style.setProperty('--abas-h', v + 'px'); window.dispatchEvent(new Event('resize')); } }
  try { nudged = localStorage.getItem('trm-dica-abas') === '1'; } catch (e) { /* sem armazenamento */ }
  function marca(el) {
    const max = el.scrollWidth - el.clientWidth, x = el.scrollLeft;
    el.classList.toggle('rola-dir', max > 4 && x < max - 4); el.classList.toggle('rola-esq', max > 4 && x > 4);
    if (!nudged && max > 24 && el.offsetParent !== null && window.innerWidth <= 820) {
      nudged = true; try { localStorage.setItem('trm-dica-abas', '1'); } catch (e) { /* ok */ }
      setTimeout(() => { try { el.scrollTo({ left: 56, behavior: 'smooth' }); setTimeout(() => el.scrollTo({ left: 0, behavior: 'smooth' }), 650); } catch (e) { /* ok */ } }, 500);
    }
  }
  function varre() { agendado = false; document.querySelectorAll('.sub-tabs, .chips').forEach(marca); abasH(); if (typeof Online !== 'undefined' && Online._dados.online) Online.montar(); }
  function pede() { if (!agendado) { agendado = true; requestAnimationFrame(varre); } }
  document.addEventListener('scroll', e => { if (e.target && e.target.classList && (e.target.classList.contains('sub-tabs') || e.target.classList.contains('chips'))) pede(); }, true);
  window.addEventListener('resize', pede);
  new MutationObserver(pede).observe(document.body, { childList: true, subtree: true });
  pede();
})();

/* A pessoa está usando o sistema? Vale para o Painel e para as telas que rodam em quadros (Ponto, Financeiro, Escalas).
   Serve para a versão nova não recarregar a página em cima de quem está lançando algo. */
const Uso = {
  LIMITE: 5 * 60000, ult: Date.now(), mexidos: new Set(), _vistos: new WeakSet(),
  olhar(doc) {
    if (!doc || this._vistos.has(doc)) return; this._vistos.add(doc);
    const viu = () => { this.ult = Date.now(); };
    ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach(ev => doc.addEventListener(ev, viu, { capture: true, passive: true }));
    ['input', 'change'].forEach(ev => doc.addEventListener(ev, e => { viu(); const t = e.target; if (this.conta(t)) this.mexidos.add(t); }, true));
  },
  /** Campo de lançamento (busca e filtro não contam). */
  conta(t) {
    if (!t || !/^(INPUT|TEXTAREA)$/.test(t.tagName) || /^(search|button|submit|hidden|file)$/.test(t.type)) return false;
    return !/busca|filtro|buscar|pesquis/i.test([t.id, t.className, t.name, t.placeholder, t.getAttribute('aria-label')].join(' '));
  },
  olharQuadros() { this.olhar(document); document.querySelectorAll('iframe').forEach(f => { try { this.olhar(f.contentDocument); } catch (e) { /* de fora: não dá para ver */ } }); },
  docs() { const l = [document]; document.querySelectorAll('iframe').forEach(f => { try { if (f.contentDocument) l.push(f.contentDocument); } catch (e) { /* idem */ } }); return l; },
  parado() { return Date.now() - this.ult >= this.LIMITE; },
  visivel: e => e.getClientRects().length > 0,
  /** Tem algo pela metade: gravação em andamento, janela aberta ou campo digitado que continua na tela. */
  ocupado(soCampos) {
    let campo = false;
    this.mexidos.forEach(t => { if (!t.isConnected || !t.ownerDocument.defaultView) { this.mexidos.delete(t); return; }
      const jan = t.closest('.overlay, .modal-overlay'); if (jan && !this.visivel(jan) && t.ownerDocument === document) return;      // janela já fechada: o que ficou nela não conta
      if (/^(checkbox|radio)$/.test(t.type) ? t.checked !== t.defaultChecked : String(t.value).trim() && t.value !== t.defaultValue) campo = true; });
    if (campo || API._frente > 0) return true; if (soCampos) return false;
    return App._sujo || this.docs().some(d => Array.from(d.querySelectorAll('.overlay.show, .modal-overlay, dialog[open], [role="dialog"], #perfilPop')).some(this.visivel) || (d.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(d.activeElement.tagName) && this.conta(d.activeElement) && !!String(d.activeElement.value).trim()));
  }
};
Uso.olhar(document); document.addEventListener('load', e => { if (e.target && e.target.tagName === 'IFRAME') Uso.olharQuadros(); }, true);

/* Quem está online agora: barrinhas no topo (menu lateral no PC, barra de cima no celular). A gestão vê os nomes ao tocar. */
const Online = {
  VERSAO: '168',
  _avisouVersao: false, _timer: null, _dados: { online: 0 },
  nivel(n) { return n >= 8 ? 4 : n >= 4 ? 3 : n >= 2 ? 2 : n >= 1 ? 1 : 0; },
  /** Garante o indicador onde ele aparece: menu lateral (PC), linha do topo do Painel e barra de ações dos sistemas (celular). */
  montar() {
    if (!App.sessao) return; this.posAviso();
    const cria = () => { const b = h('button', { class: 'online-ind', type: 'button' }, h('span', { class: 'on-barras', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i')), h('b', { class: 'on-n' })); b.onclick = () => this.abrirLista(); this.pintar(b); return b; };
    const tog = document.getElementById('sideToggle');
    if (tog && !tog.parentElement.classList.contains('side-linha')) { const l = h('div', { class: 'side-linha' }); tog.before(l); l.append(cria(), tog); }
    ['.rel-prob-linha', '.hub-acoes'].forEach(sel => { const el = document.querySelector(sel); if (el && !el.querySelector('.online-ind')) el.insertBefore(cria(), el.firstChild); });
  },
  pintar(b) {
    const n = this._dados.online || 1, txt = n === 1 ? 'Só você online agora' : n + ' pessoas online agora';
    b.dataset.nivel = this.nivel(n); b.querySelector('.on-n').textContent = n; b.title = txt; b.setAttribute('aria-label', txt);
  },
  atualizar(d) {
    if (!d || !App.sessao) return;
    if (d.finVer) Financeiro.versao(d.finVer);
    if (d.online) this._dados = { online: d.online, nomes: d.onlineNomes };
    this.montar();
    document.querySelectorAll('.online-ind').forEach(b => this.pintar(b));
    if (App.sessao.perfil === 'master' && !this._avisouVersao && !(Number(d.versaoApi) >= Number(this.VERSAO))) {
      this._avisouVersao = true;
      toast('O servidor está numa versão anterior (' + (d.versaoApi || 'antiga') + '). No Apps Script: Implantar → Gerenciar implantações → editar → Nova versão.', true);
    }
    // site novo publicado (o servidor já está numa versão mais nova que esta tela): o app se atualiza sozinho.
    // Sem isso, o app aberto em segundo plano no celular continua com a versão velha até alguém fechar e abrir.
    if (Number(d.versaoApi) > Number(this.VERSAO)) this.atualizarSite(String(d.versaoApi));
    if (!this._timer) this._timer = setInterval(() => this.pingar(), 30000);      // também é o que traz a versão dos dados (atualização automática)
  },
  /** Saiu versão nova: avisa no canto e só recarrega sozinho com a pessoa parada há 5 minutos e sem nada pela metade.
      Quem está usando atualiza quando quiser (botão ou F5). Rascunhos e fotos do checklist ficam no aparelho. */
  async atualizarSite(v) {
    if (this._nova === v || this._recarregando) return;
    // o servidor troca de versão um pouco antes do site: só vale quando o site novo já está no ar (senão recarregava e voltava a versão velha)
    try { const m = /trm-(\d+)/.exec(await (await fetch('sw.js', { cache: 'no-store' })).text()); if (!m || Number(m[1]) < Number(v)) return; } catch (e) { return; }
    if (this._nova === v || !App.sessao) return; this._nova = v; this.avisoVersao();
    if (!this._tNova) this._tNova = setInterval(() => this.tentarNova(), 15000); this.tentarNova();
  },
  tentarNova() {
    Uso.olharQuadros(); this.posAviso(); if (this._recarregando || !this._nova || !Uso.parado() || Uso.ocupado()) return;
    let ja = ''; try { ja = sessionStorage.getItem('trm.recarregou') || ''; } catch (e) {}
    if (ja !== this._nova) this.recarregar();      // sozinho, só uma vez por versão
  },
  recarregar() { this._recarregando = true; try { sessionStorage.setItem('trm.recarregou', this._nova || ''); } catch (e) {} location.reload(); },
  avisoVersao() {
    const antigo = $('#novaVersao'); if (antigo) antigo.remove();
    const toque = matchMedia('(pointer:coarse)').matches, el = h('div', { id: 'novaVersao', role: 'status' }, h('b', { text: '✨ Versão nova do sistema' }), h('span', { text: 'Termine o que está fazendo e atualize quando puder' + (toque ? '.' : ' (ou aperte F5).') }),
      h('div', { class: 'nv-bts' }, h('button', { type: 'button', class: 'btn small', text: 'Atualizar agora', onclick: async () => {
        if (Uso.ocupado(true) && !(await confirmarCustom('Atualizar agora?', 'Tem algo preenchido que ainda não foi salvo. Se atualizar, você perde o que digitou.'))) return; this.recarregar(); } }),
        h('button', { type: 'button', class: 'btn small secondary', text: 'Depois', onclick: () => { el.remove(); setTimeout(() => { if (App.sessao && this._nova) this.avisoVersao(); }, 30 * 60000); } })));
    document.body.append(el); this.posAviso();
  },
  /** No celular o aviso fica acima da barra de baixo e das abas. */
  posAviso() { const el = $('#novaVersao'); if (el) el.style.setProperty('--nv-base', alturaRodape() + 12 + 'px'); },
  async pingar() {
    if (!App.sessao || document.hidden) return;
    try { const r = await API.chamar('presenca', {}, { fundo: true }); this.atualizar(r); } catch (e) { /* indicador é só informativo */ }
  },
  parar() { if (this._timer) clearInterval(this._timer); this._timer = null; clearInterval(this._tNova); this._tNova = null; this._nova = ''; Uso.mexidos.clear(); { const n = $('#novaVersao'); if (n) n.remove(); } this._dados = { online: 0 }; document.querySelectorAll('.online-ind').forEach(b => b.remove()); },
  abrirLista() {
    const n = this._dados.online || 1, nomes = this._dados.nomes;
    if (!nomes) { toast(n === 1 ? 'Só você está online agora.' : n + ' pessoas estão online agora.'); return; }
    const PERFIL = { master: 'Master', admin: 'Gestão', mecanico: 'Oficina', motorista: 'Motorista' };
    abrirModal(n + (n > 1 ? ' pessoas online' : ' pessoa online'), h('div', { class: 'on-lista' }, nomes.map(p => h('div', { class: 'on-pessoa' }, h('span', { class: 'on-ponto' }), h('b', { text: nomeBonito(p.nome) }), h('small', { text: PERFIL[p.perfil] || '' }))),
      h('small', { class: 'hint', text: 'Conta quem usou o sistema nos últimos 3 minutos.' })));
  }
};
document.addEventListener('visibilitychange', () => { if (!document.hidden && App.sessao) { API.soltarFundo(20000); Online.pingar(); } });     // voltou para o app: o pedido que ficou parado enquanto ele estava minimizado não segura a atualização
/* Formulário começado na tela (ex.: abastecimento com litros já digitados): a atualização automática não redesenha a tela
   até a pessoa enviar ou sair dela — antes, um toque num botão (o foco sai do campo) e a chegada de dados novos apagavam o que foi digitado.
   Busca e filtro não contam. */
document.addEventListener('input', e => {
  const t = e.target; if (!t || !t.closest || !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
  if (!t.closest('#hubConteudo') || t.closest('.overlay') || t.type === 'search' || /busca|filtro/i.test(t.className + ' ' + (t.id || '')) || /^Buscar/i.test(t.placeholder || '')) return;
  App._sujo = true;
}, true);

/** Data de hoje (fuso de Brasília) — para os dados guardados de outro dia não mostrarem "hoje" errado enquanto atualizam. */
function hojeAqui(padrao) { try { const d = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }); return /^\d{4}-\d{2}-\d{2}$/.test(d) && (!padrao || d > padrao) ? d : padrao; } catch (e) { return padrao; } }
function corBarra(c) { const sp = document.getElementById('splash'); if (sp && !sp.classList.contains('sai')) return; const tc = document.querySelector('meta[name="theme-color"]'); if (tc) tc.setAttribute('content', c); }
/* Abertura do portal: tempo mínimo para a animação terminar; depois sai com zoom (estilo PS2). */
const Splash = {
  t0: (window.performance && performance.now()) || 0,
  el() { return document.getElementById('splash'); },
  minimo() {
    const reduz = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches, alvo = reduz ? 500 : 2400;
    const falta = Math.max(0, alvo - (performance.now() - this.t0)); return new Promise(r => setTimeout(r, falta));
  },
  carregando() { const e = this.el(); if (e) e.classList.add('carregando'); },
  sair() {
    const e = this.el(); if (!e || e.classList.contains('sai')) return;
    const alvo = !$('#app').hidden ? $('#app') : $('#auth');                // a tela de baixo "chega" enquanto a câmera entra na logo
    if (alvo) { alvo.classList.add('chegando'); setTimeout(() => alvo.classList.remove('chegando'), 1100); }
    e.classList.add('sai'); setTimeout(() => e.remove(), 800);
    // barra do celular: escura na abertura/login, clara no sistema
    corBarra(alvo && alvo.id === 'app' ? '#f3f4f6' : '#140405');
  }
};
