/* Comunicação com o Apps Script. O token vai no corpo (Apps Script não lê cabeçalhos).
   Content-Type text/plain evita o "preflight" do navegador, que o Apps Script não responde. */
const API = {
  chave: 'trm.sessao.v1',
  token() { try { return localStorage.getItem(this.chave) || ''; } catch (e) { return this._mem || ''; } },
  guardar(t, info) {
    this._mem = t; try { t ? localStorage.setItem(this.chave, t) : localStorage.removeItem(this.chave); } catch (e) {}
    if (!t) { this._meta = null; this._gravarMeta(); } else if (info) this.lembrar(info);
  },
  /** Quem é e quando a sessão vence (o servidor diz no login e no "me"): ao abrir o app com a sessão vencida, já mostra o login sem perguntar ao servidor.
      O relógio do aparelho pode estar errado: guarda o quanto falta, medido pelo relógio do servidor. */
  lembrar(info) {
    if (!info || !info.usuario) return;
    const m = { u: String(info.usuario).toLowerCase(), exp: 0 }, ex = Number(info.expira) || 0, ag = Number(info.agora) || 0;
    if (ex) m.exp = Date.now() + (ag ? ex - ag : ex - Date.now());
    else if (this.meta() && this.meta().u === m.u) m.exp = this.meta().exp;
    this._meta = m; this._gravarMeta();
  },
  meta() { if (this._meta === undefined) { try { this._meta = JSON.parse(localStorage.getItem(this.chave + '.meta') || 'null'); } catch (e) { this._meta = null; } } return this._meta; },
  _gravarMeta() { try { this._meta ? localStorage.setItem(this.chave + '.meta', JSON.stringify(this._meta)) : localStorage.removeItem(this.chave + '.meta'); } catch (e) {} },
  vencida() { const m = this.meta(); return !!(m && m.exp && m.exp < Date.now()); },
  aoExpirar: null,
  _ativas: 0, _frente: 0, _fimFrente: 0, marco: 0, _filaFundo: Promise.resolve(),
  barra(delta) {
    this._ativas = Math.max(0, this._ativas + delta);
    let b = document.getElementById('apiBarra');
    if (!b) { b = document.createElement('div'); b.id = 'apiBarra'; document.body.appendChild(b); }
    b.classList.toggle('on', this._ativas > 0);
  },
  /** Erro do servidor que só diz o que deu errado: completa com o que fazer. */
  explicar(msg) {
    const m = String(msg || '');
    if (/não encontrad[oa]\.$/i.test(m) && m.length < 60) return m + ' Talvez alguém tenha acabado de mudar ou excluir: atualize a tela (F5 no computador; no celular, puxe a tela para baixo) e tente de novo.';
    if (/^Muita gente salvando/.test(m)) return 'O sistema ficou ocupado por mais de um minuto (provavelmente uma tarefa automática). Nada foi salvo: espere um pouco e toque em salvar de novo.';
    if (m === 'Sem acesso.') return 'Sua conta não tem acesso a esta função. Se precisar, peça ao administrador para liberar.';
    if (m === 'Você não tem permissão para esta operação.') return 'Seu perfil não pode fazer isto. Se precisar, peça a um administrador.';
    if (m === 'Placa inválida.') return 'Placa inválida: use o formato ABC1234 ou ABC1D23.';
    if (m === 'CPF inválido.') return 'CPF inválido: confira os 11 números (os dois últimos são o dígito verificador).';
    if (m === 'Lista grande demais.' || m === 'Dados grandes demais para enviar de uma vez.') return m.replace(/\.$/, '') + ': divida em partes menores e envie uma de cada vez.';
    if (m === 'Envie a foto em JPEG.') return 'Esta foto está num formato que o sistema não lê. Tire a foto pela câmera do sistema ou escolha uma foto JPG.';
    return m;
  },
  aquecer() { try { fetch(window.TRM_CONFIG.API_URL, { method: 'GET', mode: 'no-cors', cache: 'no-store' }).catch(() => {}); } catch (e) {} },
  /** Espera não haver nada da pessoa em andamento (lançamento, salvar, abrir tela) há pelo menos 0,7 s. */
  ocioso() { const t0 = Date.now(); return new Promise(ok => { const ver = () => ((this._frente === 0 && Date.now() - this._fimFrente > 700) || Date.now() - t0 > 120000) ? ok() : setTimeout(ver, 250); ver(); }); },     // no máximo 2 min: um pedido travado não segura as atualizações para sempre
  /** Pedido de segundo plano que não volta (celular minimizado, troca de Wi-Fi para 4G) é cancelado: a fila é de um por vez, e um
      pedido travado deixava o app parado nos dados antigos (pódio, avisos) até fechar e abrir. */
  LIMITE_FUNDO: 90000, _fundoAtual: null,
  soltarFundo(idade) { const f = this._fundoAtual; if (f && Date.now() - f.t0 >= idade) f.ctl.abort(); },
  /**
   * opc.mudo: não mostra a barrinha de carregando.
   * opc.manter: o pedido continua mesmo se o app for fechado logo depois (keepalive; só para dados pequenos, sem fotos)
   * opc.fundo: tarefa de segundo plano (histórico, atualização automática, "online"): sem barrinha, uma por vez
   * e só quando a pessoa não está esperando nada — lançamentos e telas abertas por ela sempre passam na frente.
   */
  /* Perfil CHEFE (só visualiza): o servidor já recusa qualquer gravação; aqui a gente nem envia e avisa na hora. Mesma lista do Api.gs. */
  CHEFE_LEITURA: ['ping', 'logout', 'me', 'alterarSenha', 'solicitarTrocaEmail', 'confirmarTrocaEmail', 'atualizarDados', 'getBootstrap', 'getHistorico', 'lerAviso', 'presenca', 'relatarProblema',
    'checklistDetalhe', 'rankingPontos', 'versaoPontos', 'listarUsuarios', 'listarPendenciasPlaca', 'getPrevisao', 'escCarregar', 'escHistorico', 'escDadosCarregar', 'escDadosVersoes', 'escVerificarLimpeza',
    'financeiroRotaCarregar', 'financeiroRotaResumo', 'financeiroRotaVersoes', 'financeiroLojaCarregar', 'financeiroLojaVersao', 'financeiroLojaResumo', 'combCarregar', 'combResumo', 'meiCarregar', 'meiAlertas', 'multasCarregar', 'multaArquivo'],
  CHEFE_PONTO: ['getDadosADM', 'getPendentesADM', 'getAcoesCartasADM', 'getAssinaturasResponsaveisADM', 'getDadosEncarregado', 'getSaldoHoras', 'getBancoHorasHistorico', 'getBancoCompleto',
    'getOpcoesExtratoBanco', 'getExtratosBanco', 'relatorioBancoHoras', 'getFuncionarios', 'getFolgas', 'estadoSincronizacaoMob', 'getCartoes'],
  soLeitura(action, data) {
    if (typeof App === 'undefined' || !(App.sessao && App.sessao.chefe)) return false;
    return action === 'ponto' ? this.CHEFE_PONTO.indexOf(data && data.acao) < 0 : this.CHEFE_LEITURA.indexOf(action) < 0;
  },
  chamar(action, data, opc) {
    if (this.soLeitura(action, data)) {
      // o que a tela já tinha mudado sozinha (antes de gravar) volta ao que está no servidor
      clearTimeout(this._desfaz); this._desfaz = setTimeout(() => { try { App.recarregar(true); } catch (e) {} }, 400);
      return Promise.reject(new Error('Seu acesso é só de visualização: você pode ver tudo, mas não alterar.'));
    }
    if (opc && opc.fundo) {
      const p = this._filaFundo.then(() => this.ocioso()).then(() => this._enviar(action, data, opc, true));
      this._filaFundo = p.catch(() => {}); return p;
    }
    const p = this._enviar(action, data, opc, false);
    // o botão que a pessoa tocou mostra na hora que está trabalhando, e pulsa ✓ quando gravou (js/toque.js)
    if (!(opc && opc.mudo) && window.Toque) try { Toque.acao(p, action === 'ponto' ? data && data.acao : action === 'lote' ? 'gravar' : action); } catch (e) { /* só visual */ }
    return p;
  },
  async _enviar(action, data, opc, fundo) {
    let r;
    const mudo = fundo || (opc && opc.mudo); if (!mudo) this.barra(1);
    if (!fundo) { this._frente++; this.marco++; }
    const ctl = fundo && typeof AbortController !== 'undefined' ? new AbortController() : null, tLim = ctl ? setTimeout(() => ctl.abort(), this.LIMITE_FUNDO) : null;
    if (ctl) this._fundoAtual = { ctl, t0: Date.now() };
    try {
      // "Muita gente salvando": o servidor não conseguiu a vez e NÃO gravou nada — tenta de novo sozinho (até 3 vezes) antes de mostrar erro
      for (let tent = 0; ; tent++) {
        const resp = await fetch(window.TRM_CONFIG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action, data: data || {}, token: this.token() }), redirect: 'follow', keepalive: !!(opc && opc.manter), signal: ctl ? ctl.signal : undefined });
        r = await resp.json();
        if (!(r && r.ok === false && /^Muita gente salvando/.test(r.error || '')) || tent >= 3) break;
        await new Promise(ok => setTimeout(ok, 1500 * (tent + 1)));
      }
    } catch (e) { throw new Error('Sem conexão com o servidor. Confira a internet do aparelho e tente de novo.'); }
    finally { clearTimeout(tLim); if (ctl && this._fundoAtual && this._fundoAtual.ctl === ctl) this._fundoAtual = null; if (!mudo) this.barra(-1); if (!fundo) { this._frente--; this._fimFrente = Date.now(); } }
    if (r && r._ver !== undefined && typeof App !== 'undefined' && App.verResp) try { App.verResp(action, r); } catch (e) { /* só a atualização automática */ }
    if (!r || r.ok === false) {
      let msg = (r && r.error) || 'Erro inesperado.';
      if (msg === 'Ação inválida.') msg = 'Esta função ainda não está no servidor: falta publicar a nova versão do Apps Script (Implantar → Gerenciar implantações → editar → Nova versão).';
      msg = API.explicar(msg);
      if (/^Sess[ãa]o/.test(msg) && !(opc && opc.semExpirar) && this.aoExpirar) this.aoExpirar();
      const er = new Error(msg); if (r && r.codigo) er.codigo = r.codigo; throw er;
    }
    // o servidor devolveu o que mudou: a tela se atualiza na hora (o recarregamento completo continua em segundo plano)
    if (r.patch && typeof App !== 'undefined' && App.dados && App.aplicarPatch) { try { App.aplicarPatch(r.patch); } catch (e) { console.error(e); } }
    return r;
  }
};

/* Dados guardados NESTE aparelho (IndexedDB): ao abrir o app ou entrar de novo, a tela aparece na hora com o que se viu da última vez
   e se atualiza sozinha em seguida. Só da pessoa que entrou; "Sair" apaga. Se o navegador não deixar guardar, tudo funciona como antes. */
const Local = {
  chave: 'trm.local.v1', _db: null,
  marca() { try { return JSON.parse(localStorage.getItem(this.chave) || 'null'); } catch (e) { return null; } },
  /** Tem dados guardados desta pessoa, desta versão do site e recentes (7 dias)? (síncrono: decide se o login já traz os dados) */
  tem(usuario) {
    const m = this.marca(), v = typeof Online !== 'undefined' ? Online.VERSAO : '';
    return !!(m && usuario && m.u === String(usuario).toLowerCase() && m.v === v && Date.now() - m.em < 7 * 864e5);
  },
  abrir() {
    if (this._db) return this._db;
    this._db = new Promise((ok, falha) => {
      try { const r = indexedDB.open('trm', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error); r.onblocked = () => falha(new Error('bloqueado')); }
      catch (e) { falha(e); }
    });
    this._db.catch(() => { this._db = null; });
    return this._db;
  },
  _tx(modo, fn) {
    return this.abrir().then(db => new Promise((ok, falha) => {
      const tx = db.transaction('kv', modo), st = tx.objectStore('kv'), r = fn(st);
      tx.oncomplete = () => ok(r && r.result); tx.onerror = () => falha(tx.error); tx.onabort = () => falha(tx.error);
    }));
  },
  /** {me, dados} desta pessoa, ou null. Nunca demora mais que 1,5 s (navegador com problema no IndexedDB: segue sem). */
  async ler(usuario) {
    if (!this.tem(usuario)) return null;
    try {
      const rec = await Promise.race([this._tx('readonly', st => st.get('boot')), new Promise(r => setTimeout(() => r(null), 1500))]);
      return rec && rec.u === String(usuario).toLowerCase() && rec.dados && rec.me ? rec : null;
    } catch (e) { return null; }
  },
  gravar(usuario, me, dados) {
    const v = typeof Online !== 'undefined' ? Online.VERSAO : '', rec = { u: String(usuario).toLowerCase(), v, em: Date.now(), me, dados };
    const marca = () => { try { localStorage.setItem(this.chave, JSON.stringify({ u: rec.u, v, em: rec.em })); } catch (e) {} };
    return this._tx('readwrite', st => st.put(rec, 'boot')).then(marca)
      .catch(() => this._tx('readwrite', st => st.put(JSON.parse(JSON.stringify(rec)), 'boot')).then(marca))     // algo que não copia direto: vai como texto
      .catch(() => {});
  },
  apagar() {
    try { localStorage.removeItem(this.chave); } catch (e) {}
    return this._tx('readwrite', st => { st.delete('boot'); st.delete(IDBKeyRange.bound('tela:', 'tela:\uffff')); }).catch(() => {});
  }
};

/* Cópia das telas pesadas (Financeiro e Controle MEI) neste aparelho: abrem na hora com o que se viu da última vez, TRAVADAS para edição
   até chegar o dado de agora. Mesmo cofre e mesmas regras do Local: só da pessoa que entrou, desta versão do site, até 7 dias; "Sair" apaga. */
const Telas = {
  FORMATO: 1,      // suba quando mudar o formato dos dados de alguma tela guardada; versão nova do site sozinha não apaga a cópia (senão todo dia de publicação abriria devagar)
  SIS: { mei: 'mei', comb: 'financeiro', loja: 'financeiro', rota: 'financeiro', resumoRota: 'financeiro', resumoLoja: 'financeiro', resumoComb: 'financeiro' },
  quem() { return typeof App !== 'undefined' && App.sessao ? String(App.sessao.usuario || '').toLowerCase() : ''; },
  pode(nome) { return !!(typeof App !== 'undefined' && App.sessao && (App.sessao.sistemas || []).indexOf(this.SIS[nome]) >= 0); },
  /** { em, d } guardado, ou null. */
  async ler(nome) {
    const u = this.quem(); if (!u || !this.pode(nome)) return null;
    try {
      const x = await Promise.race([Local._tx('readonly', st => st.get('tela:' + nome)), new Promise(r => setTimeout(() => r(null), 1500))]);
      return x && x.d && x.u === u && this.quem() === u && x.f === this.FORMATO && Date.now() - x.em < 7 * 864e5 ? { em: x.em, d: x.d } : null;
    } catch (e) { return null; }
  },
  gravar(nome, d) {
    const u = this.quem(); if (!u || !this.pode(nome) || !d) return Promise.resolve();
    let txt; try { txt = JSON.parse(JSON.stringify(d)); } catch (e) { return Promise.resolve(); }      // retrato do momento: o que mudar depois na tela não entra
    return Local._tx('readwrite', st => st.put({ u, f: this.FORMATO, em: Date.now(), d: txt }, 'tela:' + nome)).catch(() => {});
  },
  tirar(nomes) { return Local._tx('readwrite', st => { nomes.forEach(n => st.delete('tela:' + n)); }).catch(() => {}); },
  /** O servidor confirmou os acessos: o que a pessoa não pode mais abrir sai do aparelho. */
  conferir() { const fora = Object.keys(this.SIS).filter(n => !this.pode(n)); if (fora.length) this.tirar(fora); },
  semRede: e => /^Sem conexão/.test((e && e.message) || ''),
  quando(em) { const x = new Date(em), p = n => String(n).padStart(2, '0'); return p(x.getDate()) + '/' + p(x.getMonth() + 1) + ' às ' + p(x.getHours()) + ':' + p(x.getMinutes()); },
  /** Aviso que flutua (não empurra a tela): "Dados de … Atualizando…" ou, sem internet, o botão de tentar de novo. */
  faixa(em, erro, tentar) {
    return h('div', { class: 'tela-copia' + (erro ? ' ruim' : ''), role: 'status' }, h('span', { text: (erro ? 'Sem conexão. Mostrando os dados de ' : 'Dados de ') + this.quando(em) + (erro ? ', só para consulta.' : '. Atualizando…') }),
      erro ? h('button', { type: 'button', class: 'btn small', text: 'Tentar de novo', onclick: tentar }) : null);
  }
};
