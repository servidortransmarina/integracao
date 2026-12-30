/* Fleet do motorista: Checklist, Abastecer, Histórico e Escalas (só leitura). Gestão vê as listas de checklists e ocorrências. */
const Motorista = {
  d() { return App.dados || {}; },
  hoje() { return (App.dados && App.dados.hoje) || hojeLocal(); },
  /** Caminhões em ordem alfabética de placa. */
  veicAZ() { return (this.d().veiculos || []).slice().sort((a, b) => String(a.placa).localeCompare(String(b.placa))); },
  placaSel(def) {
    const sel = h('select', { 'aria-label': 'Caminhão' }, h('option', { value: '', text: 'Escolha o caminhão…' }), ...this.veicAZ().map(v => h('option', { value: v.placa, text: v.placa + (v.modelo ? ' — ' + v.modelo : '') })));
    sel.value = def || ''; return sel;
  },
  /** Painel com o hodômetro estragado: o campo do KM some e entra o do rastreador (o servidor também garante). */
  semPainel(p) { return ((this.d().veiculos || []).find(v => v.placa === p) || {}).kmDefeito === 'SIM'; },
  kmDe(sel, km) { return this.semPainel(sel.value) ? Number((this.d().veiculos.find(v => v.placa === sel.value) || {}).kmAtual) || 1 : this.numero(km.value); },
  campoKm(sel, km, rotulo) {
    const auto = h('div', { class: 'km-auto', text: '🛰️ Não precisa: o sistema pega sozinho.' }), f = h('div', { class: 'field' }, h('label', { text: rotulo }), km, auto);
    const ver = () => { const on = this.semPainel(sel.value); km.hidden = on; auto.hidden = !on; }; sel.addEventListener('change', ver); ver(); return f;
  },
  /** Caminhão do formulário, do jeito mais simples para o motorista: mostra a placa grande do caminhão de hoje e um botão
      bem visível "Não está com este caminhão? Trocar caminhão". Sem caminhão definido, já abre a lista para ele tocar. */
  caminhaoCampo(sel) {
    const d = this.d(), esc = d.escalaHoje, box = h('div', { class: 'cam-campo' }), veic = p => (d.veiculos || []).find(v => v.placa === p) || {};
    let escolhendo = !sel.value, filtro = '';
    sel.hidden = true; sel.tabIndex = -1;
    const escolher = p => { sel.value = p; sel.dispatchEvent(new Event('change')); escolhendo = false; pinta(); const b = $('.cam-trocar', box); if (b) b.focus(); };
    const pinta = () => {
      limpar(box); box.append(sel);
      if (sel.value && !escolhendo) {
        const v = veic(sel.value), origem = esc && esc.placa === sel.value ? (esc.origem === 'escala' ? 'Você está escalado com ele hoje' : 'Seu caminhão fixo') : 'Você escolheu este caminhão';
        box.append(h('div', { class: 'cam-atual' }, placaHtmlEl(sel.value), h('div', { class: 'cam-info' }, h('b', { text: v.modelo || 'Caminhão' }), h('small', { text: origem }))),
          h('button', { type: 'button', class: 'cam-trocar', onclick: () => { escolhendo = true; filtro = ''; pinta(); const i = $('.cam-busca', box); if (i) i.focus(); } }, h('span', { text: 'Não está com este caminhão?' }), h('b', { text: '🔄 Trocar caminhão' })));
        return;
      }
      const lista = h('div', { class: 'cam-lista', role: 'list' });
      const preencher = () => { limpar(lista); const f = filtro.toUpperCase().replace(/[^A-Z0-9]/g, '');
        const vs = this.veicAZ().filter(v => !f || v.placa.replace(/[^A-Z0-9]/g, '').indexOf(f) >= 0 || String(v.modelo || '').toUpperCase().indexOf(filtro.toUpperCase()) >= 0);
        vs.forEach(v => lista.append(h('button', { type: 'button', role: 'listitem', class: 'cam-op' + (v.placa === sel.value ? ' on' : ''), onclick: () => escolher(v.placa) }, h('b', { text: v.placa }), h('small', { text: v.modelo || '' }))));
        if (!vs.length) lista.append(h('p', { class: 'hint', text: 'Nenhum caminhão com essa placa.' })); };
      const busca = h('input', { type: 'search', class: 'cam-busca', placeholder: 'Digite a placa para achar mais rápido', autocomplete: 'off', 'aria-label': 'Procurar caminhão pela placa', oninput: e => { filtro = e.target.value; preencher(); } });
      preencher();
      box.append(h('div', { class: 'cam-esc-tit', text: sel.value ? 'Com qual caminhão você está?' : 'Qual caminhão você está usando hoje?' }), busca, lista,
        sel.value ? h('button', { type: 'button', class: 'btn-link cam-cancela', text: 'Voltar: continuo com o ' + sel.value, onclick: () => { escolhendo = false; pinta(); } }) : '');
    };
    sel._pintar = () => { escolhendo = !sel.value; pinta(); };      // quando o valor muda por código (rascunho)
    pinta(); return box;
  },
  numero(v) { return parseFloat(String(v).replace(',', '.')); },
  dia(iso) { return iso ? fmtData(String(iso).slice(0, 10)) : '-'; },
  nomeMot(id) { const m = (this.d().motoristas || []).find(x => String(x.id) === String(id)); return m ? nomeBonito(m.nome) : '-'; },

  /* ---------- CHECKLIST ---------- */
  /* ---------- fotos do checklist: reduz no aparelho e envia na hora, em segundo plano ---------- */
  /** Reduz a foto no celular antes de enviar. No iPhone, cada canvas que fica na memória pesa: depois de dezenas de fotos
      o Safari passa a devolver imagem PRETA. Por isso o canvas é liberado na hora e a foto é conferida (preta = tenta de novo / avisa). */
  async reduzirFoto(arquivo, max = 1280, qual = 0.7) {
    const desenhar = async (fonte, w0, h0) => {
      const k = Math.min(1, max / Math.max(w0, h0)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(fonte, 0, 0, c.width, c.height);
      // amostra 12×12: imagem toda preta (ou vazia) = o navegador não conseguiu desenhar
      const a = document.createElement('canvas'); a.width = a.height = 12; const ax = a.getContext('2d'); ax.drawImage(c, 0, 0, 12, 12);
      const px = ax.getImageData(0, 0, 12, 12).data; let soma = 0, max2 = 0; for (let i = 0; i < px.length; i += 4) { const l = px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11; soma += l; if (l > max2) max2 = l; }
      a.width = a.height = 0;
      const url = (soma / 144 < 4 && max2 < 12) ? null : c.toDataURL('image/jpeg', qual);
      c.width = c.height = 0;                 // libera a memória do canvas na hora
      return url;
    };
    const url = URL.createObjectURL(arquivo);
    try {
      const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Não consegui abrir a foto. Tire de novo.')); i.src = url; });
      try { if (img.decode) await img.decode(); } catch (e) { /* já carregou */ }
      let dados = await desenhar(img, img.naturalWidth, img.naturalHeight);
      if (!dados && window.createImageBitmap) { try { const bmp = await createImageBitmap(arquivo); dados = await desenhar(bmp, bmp.width, bmp.height); if (bmp.close) bmp.close(); } catch (e) { /* segue para o aviso */ } }
      if (!dados) throw new Error('A foto saiu preta. Tire de novo; se continuar, feche o app e abra de novo (o que você já fez fica salvo).');
      return dados;
    } finally { URL.revokeObjectURL(url); }
  },
  filaFotos: { ativos: 0, espera: [] },
  enviarFoto(foto, placa) {                      // foto: { tipo, slot, dados, estado, id }
    const F = this.filaFotos;
    const rodar = async () => {
      F.ativos++; foto.estado = 'enviando'; foto.aviso && foto.aviso();
      try { const r = await API.chamar('enviarFotoChecklist', { tipo: foto.tipo, slot: foto.slot, placa: placa(), ck: foto.tipo === 'nota' ? '' : this.ckAtual || '', imagemBase64: foto.dados }, { mudo: true }); foto.id = r.id; foto.estado = 'ok'; foto.erro = ''; if (foto.aoOk) foto.aoOk(); }
      catch (e) { foto.estado = 'erro'; foto.erro = e.message; }
      F.ativos--; foto.aviso && foto.aviso(); const prox = F.espera.shift(); if (prox) prox();
      (foto.resolver || []).forEach(f => f()); foto.resolver = [];
    };
    foto.pronta = new Promise(res => { foto.resolver = [res]; });
    if (F.ativos < 2) rodar(); else F.espera.push(rodar);
  },
  /** Fotos do checklist que ainda não terminaram de subir ficam guardadas no celular (IndexedDB): se o app fechar
      ou o celular recarregar a página ao abrir a câmera, elas voltam e são enviadas de novo. */
  fotosPend: {
    db() { if (!this._db) this._db = new Promise((ok, no) => { if (!window.indexedDB) return no(new Error('sem IndexedDB')); const r = indexedDB.open('trm-ck-fotos', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); return this._db; },
    async tx(modo, fn) { try { const db = await this.db(); return await new Promise((ok, no) => { const t = db.transaction('f', modo), st = t.objectStore('f'); let r; fn(st, x => { r = x; }); t.oncomplete = () => ok(r); t.onerror = () => no(t.error); t.onabort = () => no(t.error); }); } catch (e) { return undefined; } },
    salvar(chave, k, v) { return this.tx('readwrite', st => st.put(Object.assign({ dia: Motorista.hoje() }, v), chave + '|' + k)); },
    tirar(chave, k) { return this.tx('readwrite', st => st.delete(chave + '|' + k)); },
    async lista(chave) {
      const l = await this.tx('readwrite', (st, fim) => { const out = []; const c = st.openCursor(); c.onsuccess = () => { const cur = c.result; if (!cur) return fim(out);
        if (String(cur.key).indexOf(chave + '|') === 0) { if (cur.value && cur.value.dia === Motorista.hoje()) out.push(Object.assign({ k: String(cur.key).slice(chave.length + 1) }, cur.value)); else cur.delete(); } cur.continue(); }; });
      return l || [];
    },
    async limpar(chave) { (await this.lista(chave)).forEach(x => this.tirar(chave, x.k)); }
  },
  /** Cartão "Fotos do caminhão". Devolve { el, estado() } — estado diz o que falta e permite esperar os envios. */
  cartaoFotos(mod, placa, mudou, chaveRasc) {
    const M = this, P = this.fotosPend, guarda = (f, k) => { if (!chaveRasc) return; f.pk = k; P.salvar(chaveRasc, k, { tipo: f.tipo, slot: f.slot, dados: f.dados }); f.aoOk = () => P.tirar(chaveRasc, k); }, solta = f => { if (chaveRasc && f && f.pk) P.tirar(chaveRasc, f.pk); };
    const cfg = mod.fotos || { carroceriaMin: 4, carroceriaMax: 10, pneus: [], cabineItem: '' };
    mudou = mudou || (() => {});
    const car = [], pneu = {}, cab = { v: null };
    const ver = f => f.estado === 'ok' ? '✅' : f.estado === 'erro' ? '⚠️ toque para tentar de novo' : '⏳';
    const miniatura = (f, remover) => {
      const m = h('div', { class: 'ckf-mini ' + f.estado }, h('img', { src: f.dados, alt: 'foto' }), h('span', { class: 'ckf-st' }));
      const pinta = () => { m.className = 'ckf-mini ' + f.estado; m.querySelector('.ckf-st').textContent = f.estado === 'ok' ? '✓' : f.estado === 'erro' ? '!' : '…'; m.title = ver(f); };
      f.aviso = () => { pinta(); if (f.estado === 'ok') mudou(); }; pinta();
      m.onclick = () => { if (f.estado === 'erro') this.enviarFoto(f, placa); };
      if (remover) m.append(h('button', { type: 'button', class: 'ckf-x', 'aria-label': 'Remover foto', onclick: ev => { ev.stopPropagation(); remover(); } }, '×'));
      return m;
    };
    const pegar = (aoEscolher) => {
      const inp = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true });
      inp.onchange = async () => { const arq = inp.files && inp.files[0]; inp.value = ''; if (!arq) return; try { aoEscolher(await this.reduzirFoto(arq)); } catch (e) { toast(e.message); } };
      return { inp, abrir: () => inp.click() };
    };
    // carroceria
    const contador = h('small', { class: 'hint' }), gridCar = h('div', { class: 'ckf-grid' });
    const pintaCar = () => {
      limpar(gridCar); car.forEach((f, i) => gridCar.append(miniatura(f, () => { solta(f); car.splice(i, 1); pintaCar(); mudou(); })));
      contador.textContent = car.length + ' de ' + cfg.carroceriaMin + ' fotos (mínimo)' + (car.length >= cfg.carroceriaMin ? ' ✓' : '');
      if (car.length < cfg.carroceriaMax) gridCar.append(h('button', { type: 'button', class: 'ckf-add', onclick: () => pc.abrir() }, h('b', { text: '＋' }), h('span', { text: 'Foto' })));
    };
    const pc = pegar(d => { const f = { tipo: 'carroceria', slot: 'c' + (car.length + 1), dados: d, estado: 'enviando' }; guarda(f, 'c:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)); car.push(f); this.enviarFoto(f, placa); pintaCar(); });
    // pneus e cabine: um espaço por foto
    const slot = (rotulo, guardar, obter, tipo, chave) => {
      const caixa = h('div', { class: 'ckf-slot' }), p = pegar(d => { const f = { tipo, slot: chave, dados: d, estado: 'enviando' }; guarda(f, 's:' + rotulo); guardar(f); this.enviarFoto(f, placa); pinta(); });
      const pinta = () => { limpar(caixa); const f = obter(); caixa.append(h('div', { class: 'ckf-rot', text: rotulo }));
        if (f) caixa.append(miniatura(f, () => { solta(obter()); guardar(null); pinta(); mudou(); })); else caixa.append(h('button', { type: 'button', class: 'ckf-add', onclick: () => p.abrir() }, h('b', { text: '📷' }), h('span', { text: 'Tirar foto' }))); caixa.append(p.inp); };
      pinta(); return caixa;
    };
    const so = !!cfg.soSlots;     // checklist diário: só as fotos fixas (painel e frente)
    const el = h('div', { class: 'card ck-cat' }, h('h3', { text: 'FOTOS DO CAMINHÃO' }), h('small', { class: 'hint', text: 'Tire as fotos agora, com a câmera do celular. Elas são enviadas enquanto você responde o checklist.' }),
      so ? null : h('div', { class: 'sec-t', text: 'Carroceria (mínimo ' + cfg.carroceriaMin + ': frente, trás e as duas laterais)' }), so ? null : gridCar, so ? null : contador,
      h('div', { class: 'sec-t', text: so ? 'Duas fotos (obrigatórias)' : 'Pneus (uma foto de cada)' }),
      h('div', { class: 'ckf-pneus' }, ...(cfg.pneus || []).map((n, i) => slot(n, f => { pneu[n] = f; }, () => pneu[n], so ? 'item' : 'pneu', (so ? 'd' : 'p') + (i + 1)))),
      so ? null : h('div', { class: 'sec-t', text: 'Dentro da cabine (mostre a limpeza)' }), so ? null : slot('Cabine por dentro', f => { cab.v = f; }, () => cab.v, 'cabine', 'k'));
    pintaCar();
    const todas = () => car.concat((cfg.pneus || []).map(n => pneu[n]).filter(Boolean), cab.v ? [cab.v] : []);
    const salva = id => ({ tipo: 'salva', dados: urlFotoDrive(id, 400), estado: 'ok', id, pronta: Promise.resolve() });
    return { el, todas,
      /** Volta as fotos de um checklist que ficou pela metade (já estão no Drive). */
      restaurar(f) { if (!f) return; (f.c || []).filter(id => !car.some(x => x.id === id)).forEach(id => car.push(salva(id))); Object.keys(f.p || {}).forEach(n => { if ((cfg.pneus || []).indexOf(n) >= 0) pneu[n] = salva(f.p[n]); }); if (f.k) cab.v = salva(f.k);
        pintaCar(); $$('.ckf-slot', el).forEach(x => x.remove()); const pz = $('.ckf-pneus', el); limpar(pz); (cfg.pneus || []).forEach((n, i) => pz.append(slot(n, f2 => { pneu[n] = f2; }, () => pneu[n], so ? 'item' : 'pneu', (so ? 'd' : 'p') + (i + 1))));
        if (!so) el.append(slot('Cabine por dentro', f2 => { cab.v = f2; }, () => cab.v, 'cabine', 'k')); },
      /** Fotos que não tinham terminado de subir: voltam para o lugar e são enviadas de novo. */
      pendentes(l) { let mexeu = false;
        l.forEach(x => { const f = { tipo: x.tipo, slot: x.slot, dados: x.dados, estado: 'enviando', pk: x.k, aoOk: () => P.tirar(chaveRasc, x.k) };
          const sobra = () => P.tirar(chaveRasc, x.k);      // o lugar já tem foto enviada: a guardada não serve mais
          if (x.k.indexOf('c:') === 0) { if (car.length >= cfg.carroceriaMax) return sobra(); car.push(f); }
          else if (x.k === 's:Cabine por dentro') { if (cab.v) return sobra(); cab.v = f; }
          else if (x.k.indexOf('s:') === 0) { const n = x.k.slice(2); if ((cfg.pneus || []).indexOf(n) < 0 || pneu[n]) return sobra(); pneu[n] = f; }
          else return;
          M.enviarFoto(f, placa); mexeu = true; });
        if (mexeu) this.restaurar({}); return l.filter(x => x.k.indexOf('i:') !== 0).length; },
      ids() { const ok = f => f && f.estado === 'ok' && f.id ? f.id : ''; const p = {}; (cfg.pneus || []).forEach(n => { if (ok(pneu[n])) p[n] = pneu[n].id; }); return { c: car.map(ok).filter(Boolean), p, k: ok(cab.v) }; },
      falta() {
        if (car.length < cfg.carroceriaMin) return 'Tire mais ' + (cfg.carroceriaMin - car.length) + ' foto(s) da carroceria.';
        const sem = (cfg.pneus || []).find(n => !pneu[n]); if (sem) return 'Falta a foto de: ' + sem + '.';
        if (!so && !cab.v) return 'Falta a foto de dentro da cabine.'; return '';
      },
      async esperar() { await Promise.all(todas().map(f => f.estado === 'enviando' ? f.pronta : null)); const ruim = todas().find(f => f.estado !== 'ok'); if (ruim) throw new Error(ruim.erro || 'Uma foto não foi enviada. Toque nela para tentar de novo.'); },
      valor() { const pn = {}; (cfg.pneus || []).forEach(n => { pn[n] = pneu[n].id; }); return { carroceria: car.map(f => f.id), pneus: pn, cabine: cab.v ? cab.v.id : '' }; } };
  },

  /** Checklist que a pessoa mandou enviar e ainda não chegou ao servidor (app fechado, internet caiu). Vale só para o dia. */
  filaCk: {
    chave(tipo) { return 'trm.ckenvio.' + (App.sessao && App.sessao.usuario) + '.' + tipo; },
    ler(tipo) { try { const r = JSON.parse(localStorage.getItem(this.chave(tipo)) || 'null'); if (r && r.dia === Motorista.hoje()) return r; if (r) localStorage.removeItem(this.chave(tipo)); } catch (e) { /* ok */ } return null; },
    guardar(tipo) { const r = { envioId: Date.now().toString(36) + Math.random().toString(36).slice(2, 10), dia: Motorista.hoje(), tipo }; try { localStorage.setItem(this.chave(tipo), JSON.stringify(r)); } catch (e) { /* sem armazenamento: envia na hora mesmo */ } return r; },
    tirar(tipo) { try { localStorage.removeItem(this.chave(tipo)); } catch (e) { /* ok */ } },
    algum() { return this.ler('SEMANAL') || this.ler('DIARIO'); }
  },
  /** Ao abrir o app (ou a internet voltar): se há checklist esperando envio, abre a tela dele, que termina o envio sozinha. */
  retomarEnvioCk() {
    if (!App.sessao || App.sessao.perfil !== 'motorista') return;
    const p = this.filaCk.algum(); if (!p || this._ckEnviando) return;
    if (App.aba === 'checklists' && this._ckReenviar) { this._ckReenviar(); return; }
    if (this._ckRetomado === p.envioId) return; this._ckRetomado = p.envioId;
    this.tipoCk = p.tipo; this._ckEscolheu = true; App.abrirAba('checklists'); window.scrollTo(0, 0);
  },
  temRascunho() {
    let a = null; try { const u = 'trm.ckrasc.' + (App.sessao && App.sessao.usuario); a = JSON.parse(localStorage.getItem(u + '.d') || 'null') || JSON.parse(localStorage.getItem(u) || 'null'); } catch (e) { /* ok */ }
    const r = (a && a.dia === Motorista.hoje()) ? a : this.d().rascunhoChecklist; return !!(r && Object.keys(r.resp || {}).length);
  },
  /** Qual checklist: DIÁRIO (rápido, todo dia escalado) ou SEMANAL (completo, 1 por semana; vale também como o diário do dia). */
  situacaoCk() {
    const d = this.d(), hoje = Motorista.hoje(), mod = d.checklistModelo || {}, seg = mod.semanaInicio || hoje, meus = (d.checklists || []).filter(c => c.aprovacao !== 'REJEITADO');
    return { hojeFeito: meus.some(c => String(c.data).slice(0, 10) === hoje), semanaFeita: meus.some(c => c.tipo !== 'DIARIO' && String(c.data).slice(0, 10) >= seg) };
  },
  checklist() {
    const d = this.d(), mod = d.checklistModelo; if (!mod) return h('div', { class: 'card soon' }, 'Checklist indisponível. Atualize a página.');
    if (!mod.diario) return this.checklistForm('SEMANAL');
    const st = this.situacaoCk(), val = mod.valores || { semanal: 54, diario: 10 };
    if (!this.tipoCk) {      // abre no que ficou pela metade; senão no diário (ou no semanal, se o diário de hoje já foi)
      const u = 'trm.ckrasc.' + (App.sessao && App.sessao.usuario), hj = Motorista.hoje(), le = k => { try { const r = JSON.parse(localStorage.getItem(k) || 'null'); return r && r.dia === hj && Object.keys(r.resp || {}).length ? r : null; } catch (e) { return null; } };
      const sv = d.rascunhoChecklist && Object.keys(d.rascunhoChecklist.resp || {}).length ? d.rascunhoChecklist : null;
      this.tipoCk = le(u) || (sv && (sv.tipo || 'SEMANAL') === 'SEMANAL' && !le(u + '.d')) ? 'SEMANAL' : (st.hojeFeito && !st.semanaFeita ? 'SEMANAL' : 'DIARIO');
    }
    if (this.tipoCk === 'DIARIO' && st.hojeFeito && !st.semanaFeita && !this._ckEscolheu) this.tipoCk = 'SEMANAL';
    const op = (tipo, emoji, tit, sub, estado, cls) => h('button', { type: 'button', role: 'radio', 'aria-checked': this.tipoCk === tipo ? 'true' : 'false', class: 'ck-tipo' + (this.tipoCk === tipo ? ' on' : ''), onclick: () => { if (this.tipoCk === tipo) return; this.tipoCk = tipo; this._ckEscolheu = true; App.abrirAba('checklists'); } },
      h('span', { class: 'ck-tipo-em', text: emoji }), h('span', { class: 'ck-tipo-tx' }, h('b', { text: tit }), h('small', { text: sub })), h('span', { class: 'ck-tipo-st ' + cls, text: estado }));
    const sel = h('div', { class: 'card ck-tipos' }, h('h2', { text: 'Qual checklist você vai fazer?' }),
      h('div', { class: 'ck-tipo-lista', role: 'radiogroup', 'aria-label': 'Tipo de checklist' },
        op('DIARIO', '⚡', 'Diário · rápido', ((((this.d().checklistModelo || {}).diario || {}).itens || []).length || 15) + ' itens e 2 fotos · uns 2 minutos', st.hojeFeito ? '✅ feito hoje' : 'fazer hoje', st.hojeFeito ? 'ok' : 'falta'),
        op('SEMANAL', '🗂️', 'Semanal · completo', 'Todos os itens e fotos · 1 por semana (e já conta como o de hoje)', st.semanaFeita ? '✅ feito esta semana' : 'falta esta semana', st.semanaFeita ? 'ok' : 'falta')),
      !st.semanaFeita && this.tipoCk === 'DIARIO' ? h('p', { class: 'ck-tipo-dica', text: 'Ainda falta o semanal desta semana. Se tiver tempo hoje, faça o completo: ele já vale como o diário.' }) : null);
    const f = this.checklistForm(this.tipoCk); f.prepend(sel); return f;
  },
  checklistForm(tipo) {
    const d = this.d(), mod0 = d.checklistModelo;
    this.ckAtual = tipo;          // as fotos vão para a pasta Checklist Diário ou Checklist Semanal
    const mod = tipo === 'DIARIO' ? Object.assign({}, mod0, { categorias: [{ cat: 'ANTES DE SAIR', itens: mod0.diario.itens }], quantidades: [], obrigatorios: [], semFotoItem: true,
      fotos: { carroceriaMin: 0, carroceriaMax: 0, pneus: mod0.diario.fotos, cabineItem: '', soSlots: true } }) : mod0;
    const esc = d.escalaHoje, placa = this.placaSel(esc ? esc.placa : ''), km = h('input', { type: 'number', inputmode: 'numeric', min: 1, placeholder: 'KM atual do painel' });
    const resp = {}, qtd = {}, obs = {}, linhas = {}, fotoItem = {}, ctl = {}, obrig = mod.obrigatorios || [], dicas = mod.dicas || {};
    // ---- rascunho: tudo o que foi respondido fica guardado (no celular na hora e no servidor a cada pausa); sair no meio não perde nada ----
    const chave = 'trm.ckrasc.' + (App.sessao && App.sessao.usuario) + (tipo === 'DIARIO' ? '.d' : ''), hoje0 = Motorista.hoje(), doTipo = r => r && (r.tipo || 'SEMANAL') === tipo ? r : null;
    const lerLocal = () => { try { const r = JSON.parse(localStorage.getItem(chave) || 'null'); return r && r.dia === hoje0 ? doTipo(r) : null; } catch (e) { return null; } };
    const rascunho = (() => { const a = lerLocal(), b = doTipo(d.rascunhoChecklist); if (b) b.dia = hoje0; if (!a) return b || null; if (!b) return a; return String(a.salvoEm || '') >= String(b.salvoEm || '') ? a : b; })();
    let pronto = false, tServ = null;
    const montarRasc = () => ({ tipo, dia: hoje0, salvoEm: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace('T', ' '), placa: placa.value, km: km.value, resp, obs, qtd, outro: outroTx.value, outroSt: outroSt.v,
      fotos: Object.assign(fotosCx.ids(), { i: Object.keys(fotoItem).reduce((o, n) => { if (fotoItem[n].estado === 'ok' && fotoItem[n].id) o[n] = fotoItem[n].id; return o; }, {}) }) });
    const enviarServ = () => { clearTimeout(tServ); tServ = null; const r = montarRasc(); API.chamar('salvarRascunhoChecklist', { rascunho: r }, { fundo: true }).catch(() => {}); };
    const mudou = () => { if (!pronto) return; try { localStorage.setItem(chave, JSON.stringify(montarRasc())); } catch (e) { /* sem armazenamento: o servidor guarda */ } clearTimeout(tServ); tServ = setTimeout(enviarServ, 6000); };
    Motorista._ckFlush = () => { if (tServ) enviarServ(); };      // app minimizado/fechado: manda o que falta para o servidor na hora
    if (!Motorista._ckOuvindo) { Motorista._ckOuvindo = true; document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && Motorista._ckFlush) Motorista._ckFlush(); }); }
    const apagarRasc = () => { clearTimeout(tServ); tServ = null; Motorista._ckFlush = null; try { localStorage.removeItem(chave); } catch (e) { /* ok */ } this.fotosPend.limpar(chave); };
    // foto de cada item (opcional): itens que já têm foto no cartão de fotos (pneus e cabine) não pedem de novo
    const jaTemFoto = (mod.fotos && mod.fotos.pneus || []).concat(mod.fotos && mod.fotos.cabineItem ? [mod.fotos.cabineItem] : [], mod.fotos && mod.fotos.limpezaItem ? [mod.fotos.limpezaItem] : []);      // limpeza do caminhão: vale pelas fotos da carroceria
    const comFotoPropria = mod.semFotoItem ? [] : mod.categorias.reduce((l, c) => l.concat(c.itens.filter(n => jaTemFoto.indexOf(n) < 0)), []), contFotos = h('span', { class: 'ck-fotos-cont' });
    const naPode = mod.naPode || [], naCam = () => ((mod.naoAplica || {})[placa.value] || []);
    const pintaCont = () => { if (mod.semFotoItem) { contFotos.textContent = ''; return; } const l = comFotoPropria.filter(n => naCam().indexOf(n) < 0 && resp[n] !== 'na'), n = l.filter(x => fotoItem[x]).length; contFotos.textContent = '📷 Fotos dos itens: ' + n + ' de ' + l.length + ' · cada foto boa vale pontos'; };
    const botaoFoto = nome => {
      const ob = obrig.indexOf(nome) >= 0;
      const inp = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true }), bt = h('button', { type: 'button', class: 'ck-foto' + (ob ? ' obrig' : ''), 'aria-label': 'Foto de ' + nome + (ob ? ' (obrigatória)' : ''), title: ob ? 'Foto obrigatória' : 'Foto (opcional)' });
      const pinta = () => { const f = fotoItem[nome]; limpar(bt); bt.className = 'ck-foto' + (ob ? ' obrig' : '') + (f ? ' tem ' + f.estado : ''); if (f) bt.append(h('img', { src: f.dados, alt: '' }), h('i', { text: f.estado === 'ok' ? '✓' : f.estado === 'erro' ? '!' : '…' })); else bt.append('📷'); pintaCont(); };
      ctl['foto:' + nome] = pinta;
      inp.onchange = async () => { const arq = inp.files && inp.files[0]; inp.value = ''; if (!arq) return;
        try { const f = { tipo: 'item', slot: nome.slice(0, 12), dados: await this.reduzirFoto(arq), estado: 'enviando' }; f.aviso = () => { pinta(); if (f.estado === 'ok') mudou(); }; const ant = fotoItem[nome]; if (ant && ant.pk) this.fotosPend.tirar(chave, ant.pk); f.pk = 'i:' + nome; this.fotosPend.salvar(chave, f.pk, { tipo: f.tipo, slot: f.slot, dados: f.dados }); f.aoOk = () => this.fotosPend.tirar(chave, f.pk); fotoItem[nome] = f; this.enviarFoto(f, () => placa.value); pinta(); } catch (e) { toast(e.message); } };
      bt.onclick = () => { const f = fotoItem[nome]; if (f && f.estado === 'erro') { this.enviarFoto(f, () => placa.value); return; } inp.click(); };
      pinta(); return h('span', { class: 'ck-foto-cx' }, bt, inp);
    };
    const feitoHoje = (d.checklists || []).some(c => String(c.data).slice(0, 10) === Motorista.hoje() && (c.tipo || 'SEMANAL') === tipo && c.aprovacao !== 'REJEITADO');
    let total = 0; const prog = h('span', { class: 'ck-prog' });
    const atualizarProg = () => { const vis = Object.keys(linhas).filter(n => !linhas[n].hidden); total = vis.length; prog.textContent = vis.filter(n => resp[n]).length + ' de ' + total + ' itens'; };
    // itens que o caminhão não tem (confirmados pela gestão) somem do checklist dele
    const aplicarNA = () => { const na = naCam(); Object.keys(linhas).forEach(n => { const off = na.indexOf(n) >= 0; linhas[n].hidden = off; if (off) delete resp[n]; });
      cats.forEach(x => { x.cx.hidden = x.itens.every(n => linhas[n].hidden); }); atualizarProg(); pintaCont(); };
    const cats = [];
    const marcarNA = (nome, linha, area, liga) => { if (liga) resp[nome] = 'na'; else delete resp[nome]; linha.classList.toggle('na', liga); $$('.ck-op', linha).forEach(b => b.classList.remove('on')); area.hidden = true; linha.classList.remove('falta');
      const b = $('.ck-na', linha); if (b) { b.textContent = liga ? '↩︎ tem sim' : 'não tem neste caminhão'; b.setAttribute('aria-pressed', liga ? 'true' : 'false'); } atualizarProg(); pintaCont(); mudou(); };
    const botao = (nome, cod, ic, rot, linha, area) => h('button', { type: 'button', class: 'ck-op ' + cod, 'aria-label': rot, title: rot, onclick: () => {
      if (resp[nome] === 'na') marcarNA(nome, linha, area, false);
      resp[nome] = cod; $$('.ck-op', linha).forEach(b => b.classList.toggle('on', b.classList.contains(cod))); area.hidden = cod === 'ok'; linha.classList.remove('falta'); atualizarProg(); mudou();
      if (cod !== 'ok' && pronto) area.querySelector('input').focus(); } }, ic);
    const raiz = h('div', { class: 'ck' },
      h('div', { class: 'card' }, h('h2', { text: tipo === 'DIARIO' ? 'Checklist diário (antes de sair)' : 'Checklist semanal (completo)' }), feitoHoje ? h('div', { class: 'ck-aviso' }, '✅ Você já enviou este checklist hoje. Só envie outro se trocou de caminhão.',
          tipo === 'DIARIO' && !this.situacaoCk().semanaFeita ? h('button', { class: 'btn small', type: 'button', text: '🗂️ Fazer o semanal agora', onclick: () => { this.tipoCk = 'SEMANAL'; this._ckEscolheu = true; App.abrirAba('checklists'); window.scrollTo(0, 0); } }) : null) : null,
        h('div', { class: 'field' }, h('label', { text: 'Caminhão' }), this.caminhaoCampo(placa)), this.campoKm(placa, km, 'KM atual'),
        h('div', { class: 'ck-leg' }, h('span', { class: 'ok' }, h('i', { text: '✓' }), 'Ok: funcionando bem'), h('span', { class: 'warn' }, h('i', { text: '!' }), 'Atenção: algo estranho ou gasto'), h('span', { class: 'bad' }, h('i', { text: '✕' }), 'Ruim: defeito (a oficina é avisada)'),
          h('button', { class: 'btn small secondary', type: 'button', text: '? Como fazer', onclick: () => Ajuda.abrir('checklist') })), h('small', { class: 'ck-imp-leg', text: '⛔ item impeditivo: marcado como Ruim, o caminhão fica bloqueado na hora e a oficina é avisada.' }), contFotos));
    mod.categorias.forEach(c => {
      const cx = h('div', { class: 'card ck-cat' }, h('h3', { text: c.cat })); cats.push({ cx, itens: c.itens });
      cx.append(h('div', { class: 'ck-cols' }, h('span', { text: 'Ok' }), h('span', { text: 'Atenção' }), h('span', { text: 'Ruim' })));
      c.itens.forEach(nome => {
        const area = h('div', { class: 'ck-obs', hidden: true }, h('input', { type: 'text', maxlength: 300, placeholder: 'Descreva o problema', oninput: e => { obs[nome] = e.target.value; mudou(); } }));
        const ob = obrig.indexOf(nome) >= 0, linha = h('div', { class: 'ck-lin' + (ob ? ' obrig' : '') }); linhas[nome] = linha;
        const imp = (mod.impeditivos || []).indexOf(nome) >= 0;
        linha.append(h('div', { class: 'ck-topo' }, h('span', { class: 'ck-nome' }, ob ? '🧯 ' : null, nome, imp ? h('span', { class: 'ck-imp', title: 'Item impeditivo: Ruim aqui bloqueia o caminhão na hora', 'aria-label': 'item impeditivo', text: '⛔' }) : null, ob ? h('span', { class: 'ck-obr', text: 'obrigatório' }) : null),
          jaTemFoto.indexOf(nome) < 0 && !mod.semFotoItem ? botaoFoto(nome) : h('span', { class: 'ck-foto-cx vazio' }),
          h('span', { class: 'ck-ops' }, botao(nome, 'ok', '✓', 'Ok', linha, area), botao(nome, 'warn', '!', 'Atenção', linha, area), botao(nome, 'bad', '✕', 'Ruim', linha, area))), ...(dicas[nome] ? [h('div', { class: 'ck-dica', text: dicas[nome] })] : []),
          ...(naPode.indexOf(nome) >= 0 ? [h('button', { type: 'button', class: 'ck-na', 'aria-pressed': 'false', text: 'não tem neste caminhão', onclick: () => marcarNA(nome, linha, area, resp[nome] !== 'na') })] : []), area);
        ctl[nome] = { linha, area };
        cx.append(linha);
      });
      raiz.append(cx);
    });
    // campo aberto: algo que não está na lista
    const outroTx = h('textarea', { rows: 2, maxlength: 300, placeholder: 'Ex.: retrovisor solto, barulho na suspensão… (deixe em branco se não tiver)', oninput: () => mudou() }), outroSt = { v: 'warn' };
    const outroSeg = h('div', { class: 'oc-seg' }); [['warn', '! Atenção'], ['bad', '✕ Ruim']].forEach(([v, t]) => { const b = h('button', { type: 'button', class: 'oc-op ' + (v === 'warn' ? 'pendente on' : 'ruim'), text: t, dataset: { v } }); b.onclick = () => { outroSt.v = v; outroSeg.querySelectorAll('.oc-op').forEach(x => x.classList.toggle('on', x === b)); mudou(); }; outroSeg.append(b); });
    const outroCx = h('div', { class: 'card ck-cat ck-outro' }, h('h3', { text: 'OUTRO PROBLEMA (OPCIONAL)' }), h('p', { class: 'hint', text: 'Viu algo que não está na lista? Escreva aqui.' }), outroTx, outroSeg);
    const fotosCx = this.cartaoFotos(mod, () => placa.value, () => mudou(), chave);
    const eq = h('div', { class: 'card ck-cat' }, h('h3', { text: 'QUANTIDADES' }));
    mod.quantidades.forEach(n => { const nao = h('button', { type: 'button', class: 'ck-qtd-nao', text: 'Não tem', onclick: () => { i.value = '0'; i.dispatchEvent(new Event('input', { bubbles: true })); } }), falta = h('small', { class: 'ck-qtd-falta', hidden: true, text: 'Vai como falta. A gestão é avisada.' });
      const i = h('input', { type: 'number', inputmode: 'numeric', min: 0, max: 999, placeholder: 'Quantas?', 'aria-label': 'Quantidade de ' + n.toLowerCase(), oninput: e => { qtd[n] = e.target.value; i._ver(); mudou(); } }); ctl['qtd:' + n] = i;
      i._ver = () => { const z = i.value !== '' && Number(i.value) === 0; falta.hidden = !z; nao.classList.toggle('on', z); nao.setAttribute('aria-pressed', String(z)); }; i._ver();
      eq.append(h('div', { class: 'ck-lin' }, h('div', { class: 'ck-topo' }, h('span', { class: 'ck-nome', text: 'Quantidade de ' + n.toLowerCase().replace(/s$/, '') + 's' }), h('span', { class: 'ck-qtd' }, nao, i)), falta)); });
    const msg = h('div', { class: 'msg' }), env = h('button', { class: 'btn', type: 'button', text: 'Enviar checklist' });
    // leva a pessoa até o que falta: rola a tela, o item treme e pisca em vermelho
    const alerta = el => { if (!el) return; el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.remove('ck-alerta');
      setTimeout(() => { void el.offsetWidth; el.classList.add('ck-alerta'); try { if (navigator.vibrate) navigator.vibrate(90); } catch (e) { /* sem vibrar */ } setTimeout(() => el.classList.remove('ck-alerta'), 1500); }, 380); };
    const pare = (el, texto) => { alerta(el); mensagem(msg, texto); return false; };
    const validar = () => {
      const k = this.kmDe(placa, km);
      if (!placa.value) return pare(placa.closest('.field') || placa, 'Escolha o caminhão.');
      if (!(k > 0)) return pare(km.closest('.field') || km, 'Informe o KM atual.');
      const falta = Object.keys(linhas).filter(n => !linhas[n].hidden && !resp[n]); if (falta.length) { falta.forEach(n => linhas[n].classList.add('falta')); return pare(linhas[falta[0]], falta.length === 1 ? 'Falta responder: ' + falta[0] + '.' : 'Falta responder ' + falta.length + ' itens (marcados em vermelho). O primeiro é: ' + falta[0] + '.'); }
      const semDesc = Object.keys(resp).filter(n => resp[n] !== 'ok' && resp[n] !== 'na' && String(obs[n] || '').trim().length < 3); if (semDesc.length) return pare(linhas[semDesc[0]], 'Descreva o problema de: ' + semDesc[0] + '.');
      for (const n of mod.quantidades) if (String(qtd[n] == null ? '' : qtd[n]) === '') return pare(ctl['qtd:' + n] && ctl['qtd:' + n].closest('.ck-lin'), 'Informe a quantidade de ' + n.toLowerCase() + '. Se não tiver nenhuma, toque em "Não tem".');
      const semFoto = fotosCx.falta(); if (semFoto) return pare(fotosCx.el, semFoto);
      const semObr = obrig.find(n => !fotoItem[n]); if (semObr) { linhas[semObr].classList.add('falta'); return pare(linhas[semObr], 'Tire a foto do ' + semObr.toLowerCase() + ' (obrigatória: mostre o reloginho e a validade).'); }
      return true;
    };
    // envio garantido: ao tocar em Enviar, o pedido fica guardado no celular. Se o app fechar ou a internet cair,
    // ele é enviado sozinho quando o app abrir de novo ou a internet voltar (o servidor não grava duas vezes o mesmo envio).
    const fila = Motorista.filaCk, refazer = () => { Object.keys(fotoItem).forEach(n => { if (fotoItem[n].estado === 'erro') this.enviarFoto(fotoItem[n], () => placa.value); }); fotosCx.todas().forEach(f => { if (f.estado === 'erro') this.enviarFoto(f, () => placa.value); }); };
    let tentarDeNovo = null;
    const enviar = async auto => {
      mensagem(msg, ''); clearTimeout(tentarDeNovo);
      if (Motorista._ckEnviando) return;
      if (!validar()) { if (auto) fila.tirar(tipo); return; }
      const ped = fila.ler(tipo) || fila.guardar(tipo);
      const itens = Object.keys(resp).map(n => ({ item: n, status: resp[n], descricao: obs[n] || '' })).concat(mod.quantidades.map(n => ({ item: n, quantidade: qtd[n] })));
      Motorista._ckEnviando = true; env.disabled = true; refazer();
      try {
        const faltam = () => fotosCx.todas().concat(Object.keys(fotoItem).map(n => fotoItem[n])).filter(f => f.estado === 'enviando').length;
        if (faltam()) { env.textContent = 'Terminando de enviar ' + faltam() + ' foto(s)…'; mensagem(msg, 'Seu checklist já está guardado. Se precisar fechar o app, ele termina de enviar quando você abrir de novo.', 'ok'); }
        else env.textContent = 'Enviando…';
        const pinta = setInterval(() => { const n = faltam(); if (n) env.textContent = 'Terminando de enviar ' + n + ' foto(s)…'; }, 700);
        try { await fotosCx.esperar(); const fi = Object.keys(fotoItem).map(n => fotoItem[n]); await Promise.all(fi.map(f => f.estado === 'enviando' ? f.pronta : null)); const ruim = fi.find(f => f.estado !== 'ok'); if (ruim) throw new Error(ruim.erro || 'Uma foto não foi enviada.'); }
        finally { clearInterval(pinta); }
        const fotos = fotosCx.valor(); fotos.itens = {}; Object.keys(fotoItem).forEach(n => { if (fotoItem[n].estado === 'ok' && fotoItem[n].id) fotos.itens[n] = fotoItem[n].id; });
        env.textContent = 'Enviando…';
        const r = await API.chamar('enviarChecklist', { tipo, envioId: ped.envioId, placa: placa.value, km: this.kmDe(placa, km), itens, fotos, outro: outroTx.value.trim() ? { descricao: outroTx.value.trim(), status: outroSt.v } : null }, { manter: true });
        fila.tirar(tipo); Motorista._ckEnviando = false; apagarRasc(); this.tipoCk = null; this._ckEscolheu = false; App.recarregar(true);
        (d.checklists = d.checklists || []).push({ id: r.id, tipo: r.tipo || tipo, data: Motorista.hoje(), aprovacao: 'PENDENTE', placa: placa.value, protocolo: r.protocolo });   // o seletor já mostra "feito" sem esperar
        const m = abrirModal(r.bloqueado ? 'Caminhão BLOQUEADO 🔴' : 'Checklist enviado ✅', h('div', { class: 'ck-ok' }, h('p', {}, h('b', { text: r.protocolo })),
          r.bloqueado ? h('div', { class: 'ck-bloq' }, h('b', { text: 'Não saia com este caminhão.' }), h('span', { text: ' Você marcou como ruim: ' + (r.impeditivos || []).join(', ') + '. A oficina e a gestão já foram avisadas.' })) : null,
          h('p', { text: 'Enviado para aprovação da gestão.' }), h('p', { class: 'hint', text: 'Os pontos entram assim que o checklist for aprovado.' }),
          h('div', { class: 'modal-actions' }, h('button', { class: 'btn', type: 'button', text: 'Ver no histórico', onclick: () => { m.fechar(); App.abrirAba('historico'); } }))), { aoFechar: () => App.abrirAba('inicio') });
      } catch (e) {
        Motorista._ckEnviando = false; env.disabled = false; env.textContent = 'Enviar checklist';
        const semRede = navigator.onLine === false || /conex|internet|rede|network|failed to fetch|tempo/i.test(e.message || '');
        if (!semRede) { fila.tirar(tipo); return mensagem(msg, e.message); }
        mensagem(msg, '📶 Sem internet agora. O checklist está guardado e vai ser enviado sozinho assim que a internet voltar.', 'ok');
        tentarDeNovo = setTimeout(() => { if (raiz.isConnected) enviar(true); }, 30000);
      }
    };
    env.onclick = () => enviar(false);
    Motorista._ckReenviar = () => { if (raiz.isConnected && fila.ler(tipo) && !Motorista._ckEnviando) enviar(true); };
    atualizarProg(); pintaCont();
    raiz.append(...[outroCx, fotosCx.el, mod.quantidades.length ? eq : null, h('div', { class: 'ck-rodape' }, prog, msg, env)].filter(Boolean));
    placa.addEventListener('change', () => { aplicarNA(); mudou(); }); km.addEventListener('input', () => mudou()); aplicarNA();
    // ---- continua de onde parou ----
    const n0 = rascunho ? Object.keys(rascunho.resp || {}).length : 0, f0 = rascunho && rascunho.fotos || {};
    const temFoto = (f0.c || []).length || Object.keys(f0.p || {}).length || f0.k || Object.keys(f0.i || {}).length;
    if (rascunho && (n0 || temFoto || rascunho.km)) {
      if (rascunho.placa && [...placa.options].some(o => o.value === rascunho.placa)) { placa.value = rascunho.placa; if (placa._pintar) placa._pintar(); }
      if (rascunho.km) km.value = rascunho.km;
      aplicarNA();
      Object.keys(rascunho.resp || {}).forEach(n => { const c = ctl[n]; if (!c || c.linha.hidden) return; if (rascunho.resp[n] === 'na') { if ($('.ck-na', c.linha)) marcarNA(n, c.linha, c.area, true); return; } const b = $('.ck-op.' + rascunho.resp[n], c.linha); if (b) b.click(); });
      Object.keys(rascunho.obs || {}).forEach(n => { const c = ctl[n]; if (!c) return; obs[n] = rascunho.obs[n]; c.area.querySelector('input').value = rascunho.obs[n]; });
      Object.keys(rascunho.qtd || {}).forEach(n => { const i = ctl['qtd:' + n]; if (i) { i.value = rascunho.qtd[n]; qtd[n] = rascunho.qtd[n]; if (i._ver) i._ver(); } });
      if (rascunho.outro) outroTx.value = rascunho.outro; if (rascunho.outroSt === 'bad') { const b = $('.oc-op[data-v="bad"]', outroSeg); if (b) b.click(); }
      fotosCx.restaurar(f0);
      Object.keys(f0.i || {}).forEach(n => { if (!ctl['foto:' + n]) return; fotoItem[n] = { tipo: 'item', dados: urlFotoDrive(f0.i[n], 300), estado: 'ok', id: f0.i[n], pronta: Promise.resolve() }; ctl['foto:' + n](); });
      const hora = String(rascunho.salvoEm || '').slice(11, 16);
      raiz.firstChild.append(h('div', { class: 'ck-rasc' }, h('b', { text: '↩️ Continuando de onde você parou' }), h('span', { text: n0 + ' de ' + total + ' itens respondidos' + (hora ? ' · salvo às ' + hora : '') + '.' }),
        h('button', { class: 'btn-link', type: 'button', text: 'Começar do zero', onclick: () => confirmarCustom('Começar do zero', 'Apagar as respostas e fotos deste checklist e começar de novo?').then(ok => {
          if (!ok) return; apagarRasc(); API.chamar('salvarRascunhoChecklist', { rascunho: null }, { fundo: true }).catch(() => {}); d.rascunhoChecklist = null; App.abrirAba('checklists'); }) })));
    }
    pronto = true;
    if (fila.ler(tipo)) raiz.firstChild.append(h('div', { class: 'ck-rasc ck-fila' }, h('b', { text: '📤 Enviando o checklist que você já tinha terminado' }), h('span', { text: 'Não precisa fazer nada: ele vai sozinho.' })));
    const pend = this.fotosPend.lista(chave).then(l => { if (!l.length || !raiz.isConnected) return;
      let n0 = 0; fotosCx.pendentes(l);
      l.filter(x => x.k.indexOf('i:') === 0).forEach(x => { const n = x.k.slice(2); if (!ctl['foto:' + n] || (fotoItem[n] && fotoItem[n].estado === 'ok')) { this.fotosPend.tirar(chave, x.k); return; }
        const f = { tipo: x.tipo, slot: x.slot, dados: x.dados, estado: 'enviando', pk: x.k }; f.aoOk = () => this.fotosPend.tirar(chave, x.k); f.aviso = () => { ctl['foto:' + n](); if (f.estado === 'ok') mudou(); };
        fotoItem[n] = f; this.enviarFoto(f, () => placa.value); ctl['foto:' + n](); });
      n0 = $$('.ckf-mini.enviando', raiz).length + Object.keys(fotoItem).filter(k => fotoItem[k].estado === 'enviando').length; if (!n0) return;
      toast('📷 ' + n0 + (n0 > 1 ? ' fotos que não tinham terminado de enviar voltaram e estão sendo enviadas.' : ' foto que não tinha terminado de enviar voltou e está sendo enviada.'));
    });
    pend.then(() => { if (fila.ler(tipo) && raiz.isConnected) setTimeout(() => { if (raiz.isConnected) enviar(true); }, 300); });
    return raiz;
  },

  /* ---------- ABASTECER ---------- */
  /** Rascunho de formulário: se o celular fechar o site (ligação, câmera, bateria, voltou dias depois e precisou entrar de novo),
      o que ele já tinha digitado volta. Guarda só neste aparelho, por 12 h. campos = { nome: elemento | { get, set } }. */
  rascForm(chave, raiz, campos) {
    const k = 'trm.form.' + chave + '.' + ((App.sessao && App.sessao.usuario) || ''), get = c => c.get ? c.get() : c.value;
    const set = (c, v) => { if (c.set) c.set(v); else { c.value = v; if (c._pintar) c._pintar(); c.dispatchEvent(new Event('input', { bubbles: true })); c.dispatchEvent(new Event('change', { bubbles: true })); } };
    const ini = {}; Object.keys(campos).forEach(n => { ini[n] = get(campos[n]); });
    let r = null; try { r = JSON.parse(localStorage.getItem(k)); if (!r || Date.now() - r.t > 12 * 36e5) r = null; } catch (e) { r = null; }
    const salvar = () => { const v = {}; Object.keys(campos).forEach(n => { v[n] = get(campos[n]); }); const mudou = Object.keys(campos).some(n => String(v[n] || '') !== String(ini[n] || ''));
      try { if (mudou) localStorage.setItem(k, JSON.stringify({ t: (r && r.t0) || Date.now(), t0: (r && r.t0) || Date.now(), v })); else localStorage.removeItem(k); } catch (e) { /* sem espaço/privado: segue sem rascunho */ } };
    let tm = 0; const agendar = () => { clearTimeout(tm); tm = setTimeout(salvar, 250); };
    raiz.addEventListener('input', agendar); raiz.addEventListener('change', agendar); raiz.addEventListener('click', agendar);
    let aviso = null;
    if (r && r.v) {
      Object.keys(campos).forEach(n => { if (r.v[n] !== undefined && r.v[n] !== null && String(r.v[n]) !== String(ini[n] || '')) { try { set(campos[n], r.v[n]); } catch (e) { /* campo mudou de formato */ } } });
      r.t0 = r.t0 || r.t; const hm = new Date(r.t0).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      aviso = h('div', { class: 'rasc-aviso' }, h('span', { text: 'Continuando o que você começou às ' + hm + '.' }),
        h('button', { type: 'button', class: 'btn-link', text: 'Começar do zero', onclick: () => { try { localStorage.removeItem(k); } catch (e) {} App.abrirAba(App.aba); } }));
    }
    return { aviso, limpar: () => { clearTimeout(tm); try { localStorage.removeItem(k); } catch (e) {} } };
  },
  abastecer() {
    const d = this.d(), esc = d.escalaHoje, hoje = Motorista.hoje();
    const placa = this.placaSel(esc ? esc.placa : ''), data = h('input', { type: 'date', value: hoje, max: hoje }), hora = h('input', { type: 'time' });
    const prod = h('select', {}, ...(d.produtos || []).map(p => h('option', { value: p, text: p }))), km = h('input', { type: 'number', inputmode: 'numeric', min: 1, placeholder: 'KM atual' });
    const lit = h('input', { type: 'number', inputmode: 'decimal', step: '0.01', min: 0, placeholder: 'Litros' }), val = h('input', { type: 'number', inputmode: 'decimal', step: '0.01', min: 0, placeholder: 'Valor total (R$)' });
    const unit = h('small', { class: 'hint' }), msg = h('div', { class: 'msg' }), env = h('button', { class: 'btn', type: 'button', text: 'Lançar abastecimento' });
    const calc = () => { const l = this.numero(lit.value), v = this.numero(val.value); unit.textContent = l > 0 && v > 0 ? 'Preço por litro: ' + fmtMoeda(v / l) : ''; }; lit.oninput = val.oninput = calc;
    // Arla 32: pergunta obrigatória quando o produto é diesel (Sim → litros e valor do Arla)
    const arla = { v: '' }, aLit = h('input', { type: 'number', inputmode: 'decimal', step: '0.01', min: 0, placeholder: 'Litros de Arla', id: 'abArlaLit' }), aVal = h('input', { type: 'number', inputmode: 'decimal', step: '0.01', min: 0, placeholder: 'Valor do Arla (R$)', id: 'abArlaVal' });
    const aCampos = h('div', { class: 'row ab-arla-campos', hidden: true }, h('div', { class: 'field' }, h('label', { for: 'abArlaLit', text: 'Litros de Arla' }), aLit), h('div', { class: 'field' }, h('label', { for: 'abArlaVal', text: 'Valor do Arla' }), aVal));
    const aSeg = h('div', { class: 'oc-seg ab-arla-seg', role: 'group', 'aria-label': 'Abasteceu Arla 32?' });
    [['sim', 'Sim'], ['nao', 'Não']].forEach(([v, t]) => { const b = h('button', { type: 'button', class: 'oc-op', 'aria-pressed': 'false', text: t }); b.onclick = () => { arla.v = v; aSeg.querySelectorAll('button').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); }); aCampos.hidden = v !== 'sim'; if (v === 'sim') aLit.focus(); }; aSeg.append(b); });
    const aBloco = h('div', { class: 'field ab-arla' }, h('label', { text: 'Abasteceu Arla 32 também?' }), aSeg, aCampos);
    aLit.oninput = aVal.oninput = () => mensagem(msg, '');
    // foto da nota/cupom (opcional): sobe na hora, enquanto ele termina de preencher
    const nota = { f: null }, nBox = h('div', { class: 'ab-nota' });
    const nInp = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true });
    const pintaNota = () => { limpar(nBox); const f = nota.f;
      if (!f) { nBox.append(h('button', { type: 'button', class: 'btn secondary ab-nota-bt', onclick: () => nInp.click() }, '📷 Foto da nota (opcional)')); return; }
      const st = 'Foto da nota ' + (f.estado === 'ok' ? '✓ enviada' : f.estado === 'erro' ? '⚠️ não foi — toque para tentar de novo' : 'enviando…');
      nBox.append(h('button', { type: 'button', class: 'ab-nota-mini ' + (f.estado || ''), 'aria-label': st, onclick: () => { if (f.estado === 'erro') this.enviarFoto(f, () => placa.value); } }, h('img', { src: f.dados, alt: '' }), h('span', { text: st })),
        h('button', { type: 'button', class: 'btn-link', text: 'Trocar foto', onclick: () => nInp.click() }), h('button', { type: 'button', class: 'btn-link', text: 'Tirar', onclick: () => { nota.f = null; pintaNota(); } }));
    };
    nInp.onchange = async () => { const arq = nInp.files && nInp.files[0]; nInp.value = ''; if (!arq) return;
      try { const f = { tipo: 'abast', slot: 'nota', dados: await this.reduzirFoto(arq), estado: 'enviando' }; f.aviso = pintaNota; nota.f = f; pintaNota(); this.enviarFoto(f, () => placa.value || 'SEMPLACA'); } catch (e) { toast(e.message); } };
    pintaNota(); nBox.append(nInp);
    const ehDiesel = () => /^Diesel/i.test(prod.value); prod.onchange = () => { aBloco.hidden = !ehDiesel(); }; aBloco.hidden = !ehDiesel();
    env.onclick = async () => {
      mensagem(msg, ''); const l = this.numero(lit.value), v = this.numero(val.value), k = this.kmDe(placa, km);
      if (!placa.value) return mensagem(msg, 'Escolha o caminhão.'); if (!(l > 0)) return mensagem(msg, 'Informe os litros.'); if (!(v > 0)) return mensagem(msg, 'Informe o valor.'); if (!(k > 0)) return mensagem(msg, 'Informe o KM.');
      let dArla = null;
      if (ehDiesel()) {
        if (!arla.v) { aSeg.scrollIntoView({ block: 'center', behavior: 'smooth' }); return mensagem(msg, 'Responda se abasteceu Arla 32 (Sim ou Não).'); }
        if (arla.v === 'sim') { const al = this.numero(aLit.value), av = this.numero(aVal.value); if (!(al > 0)) return mensagem(msg, 'Informe os litros de Arla.'); if (!(av > 0)) return mensagem(msg, 'Informe o valor do Arla.'); dArla = { litros: al, valor: av }; }
      }
      env.disabled = true; env.textContent = 'Enviando…';
      let fotoNota = '';
      if (nota.f) { if (nota.f.estado === 'enviando') { env.textContent = 'Terminando de enviar a foto…'; await nota.f.pronta; }
        if (nota.f.estado !== 'ok') { env.disabled = false; env.textContent = 'Lançar abastecimento'; return mensagem(msg, 'A foto da nota não foi. Toque nela para tentar de novo ou tire a foto.'); }
        fotoNota = nota.f.id; }
      try { await API.chamar('lancarAbastecimento', { placa: placa.value, data: data.value, hora: hora.value, produto: prod.value, km: k, litros: l, valor: v, arla: dArla, fotoNota }); if (this._rascAb) this._rascAb.limpar(); toast(dArla ? 'Abastecimento e Arla lançados! Serão conferidos com a fatura do posto.' : 'Abastecimento lançado! Ele será conferido com a fatura do posto.'); App.recarregar(true); App.abrirAba('abastecimento'); }
      catch (e) { mensagem(msg, e.message); env.disabled = false; env.textContent = 'Lançar abastecimento'; }
    };
    const ult = this.juntarArla((d.abastecimentos || []).slice().sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)))).slice(0, 5);
    const card = h('div', { class: 'card' }), marcarArla = v => { const b = [...aSeg.querySelectorAll('button')][v === 'sim' ? 0 : v === 'nao' ? 1 : -1]; if (b) b.click(); };
    const rasc = this.rascForm('abast', card, { placa, data, hora, prod, km, lit, val, arla: { get: () => arla.v, set: marcarArla }, aLit, aVal });
    this._rascAb = rasc; calc();
    card.append(h('h2', { text: 'Lançar abastecimento' }), rasc.aviso || '',
      h('div', { class: 'field' }, h('label', { text: 'Caminhão' }), this.caminhaoCampo(placa)), h('div', { class: 'row' }, h('div', { class: 'field' }, h('label', { text: 'Data' }), data), h('div', { class: 'field' }, h('label', { text: 'Hora (opcional)' }), hora)),
      h('div', { class: 'row' }, h('div', { class: 'field' }, h('label', { text: 'Produto' }), prod), this.campoKm(placa, km, 'KM'), h('div', { class: 'field' }, h('label', { text: 'Litros' }), lit), h('div', { class: 'field' }, h('label', { text: 'Valor total' }), val)),
      unit, aBloco, nBox, msg, h('div', { class: 'modal-actions' }, env), h('small', { class: 'hint', text: 'Quando a fatura do posto chegar, o sistema confere sozinho.' }));
    return h('div', {}, card,
      ult.length ? h('div', { class: 'card' }, h('h2', { text: 'Últimos lançamentos' }), ...ult.map(a => this.linhaAbast(a))) : null);
  },
  /** Algo errado no caminhão fora do checklist: vai direto para a oficina como pendência (sem pontos). */
  DEF_ITENS: ['Freio', 'Pneu', 'Motor', 'Elétrica / luzes', 'Suspensão', 'Câmbio / embreagem', 'Ar-condicionado', 'Vazamento', 'Baú / carroceria', 'Tacógrafo', 'Outro'],
  defeito() {
    const d = this.d(), esc = d.escalaHoje, placa = this.placaSel(esc ? esc.placa : '');
    const item = h('select', {}, ...this.DEF_ITENS.map(x => h('option', { value: x, text: x }))), km = h('input', { type: 'number', inputmode: 'numeric', min: 0, placeholder: 'KM atual (opcional)' });
    const desc = h('textarea', { rows: 4, maxlength: 600, placeholder: 'O que está acontecendo? Quando começou? Faz algum barulho?' });
    const grav = { v: 'warn' }, parado = h('input', { type: 'checkbox' }), linhaParado = h('label', { class: 'df-parado', hidden: true }, parado, ' O caminhão não tem condição de rodar');
    const seg = h('div', { class: 'oc-seg df-seg' }); [['warn', '! Dá para rodar com cuidado'], ['bad', '✕ Grave']].forEach(([v, t]) => { const b = h('button', { type: 'button', class: 'oc-op ' + (v === 'warn' ? 'pendente on' : 'ruim'), text: t }); b.onclick = () => { grav.v = v; linhaParado.hidden = v !== 'bad'; seg.querySelectorAll('.oc-op').forEach(x => x.classList.toggle('on', x === b)); }; seg.append(b); });
    const msg = h('div', { class: 'msg' }), env = h('button', { class: 'btn', type: 'button', text: 'Enviar para a oficina' });
    env.onclick = async () => {
      mensagem(msg, ''); if (!placa.value) return mensagem(msg, 'Escolha o caminhão.'); if (desc.value.trim().length < 5) return mensagem(msg, 'Conte o que está errado.');
      env.disabled = true; env.textContent = 'Enviando…';
      try { await API.chamar('relatarDefeito', { placa: placa.value, item: item.value, descricao: desc.value.trim(), gravidade: grav.v, parado: grav.v === 'bad' && parado.checked ? 'SIM' : 'NAO', km: this.numero(km.value) || '' });
        if (this._rascDf) this._rascDf.limpar(); toast('Enviado! A oficina e a gestão já foram avisadas.'); App.recarregar(true); App.abrirAba('defeito'); }
      catch (e) { mensagem(msg, e.message); env.disabled = false; env.textContent = 'Enviar para a oficina'; }
    };
    const meus = (d.ocorrencias || []).filter(o => o.origem === 'relato').sort((a, b) => String(b.dataAbertura).localeCompare(String(a.dataAbertura))).slice(0, 10);
    const card = h('div', { class: 'card' });
    const rasc = this._rascDf = this.rascForm('defeito', card, { placa, item, km, desc, grav: { get: () => grav.v, set: v => { const b = [...seg.querySelectorAll('button')][v === 'bad' ? 1 : 0]; if (b) b.click(); } }, parado: { get: () => parado.checked ? '1' : '', set: v => { parado.checked = !!v; } } });
    card.append(h('h2', { text: 'Defeito no caminhão' }), rasc.aviso || '', h('p', { class: 'hint', text: 'Para algo errado no caminhão sem precisar fazer o checklist. Vai direto para a oficina.' }),
      h('div', { class: 'field' }, h('label', { text: 'Caminhão' }), this.caminhaoCampo(placa)), h('div', { class: 'row' }, h('div', { class: 'field' }, h('label', { text: 'O que é' }), item), this.campoKm(placa, km, 'KM')),
      h('div', { class: 'field' }, h('label', { text: 'Descreva' }), desc), h('div', { class: 'field' }, h('label', { text: 'Gravidade' }), seg), linhaParado, msg, h('div', { class: 'modal-actions' }, env));
    return h('div', {}, card,
      meus.length ? h('div', { class: 'card' }, h('h2', { text: 'Seus relatos' }), ...meus.map(o => this.linhaOc(o))) : null);
  },
  /** Gestão/oficina lança um ou vários defeitos de um caminhão (ficou sabendo do problema): vão para a lista como os dos motoristas. */
  lancarDefeitos(op) {
    op = op || {}; const d = this.d(), linhas = [], lista = h('div', { class: 'ld-lista' }), msg = h('div', { class: 'msg' });
    const placa = h('select', { 'aria-label': 'Caminhão' }, h('option', { value: '', text: 'Escolha…' }), (d.veiculos || []).filter(v => String(v.ativo || 'SIM').toUpperCase() !== 'NAO' || v.placa === op.placa).map(v => v.placa).sort().map(p => h('option', { value: p, text: p })));
    placa.value = op.placa || '';
    const mots = (d.motoristas || []).filter(m => String(m.status || 'Ativo').toLowerCase() !== 'inativo').sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
    // quem avisou: texto livre; os motoristas são só sugestão. Se o nome for de um motorista cadastrado, o defeito fica no nome dele.
    const quem = h('input', { type: 'text', maxlength: 60, placeholder: 'Opcional', 'aria-label': 'Quem avisou' }), chave = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
    const campoQuem = sugestoes(quem, () => mots.map(m => ({ v: nomeBonito(m.nome), d: 'motorista' }))), motDe = () => { const k = chave(quem.value), l = k ? mots.filter(m => chave(m.nome) === k) : []; return l.length === 1 ? l[0].id : ''; };
    const km = h('input', { type: 'text', inputmode: 'numeric', placeholder: 'Opcional', 'aria-label': 'KM' });
    const itens = () => { const vistos = {}; return this.DEF_ITENS.filter(x => x !== 'Outro').concat((d.ocorrencias || []).map(o => o.item).filter(x => x && !/^Outro/i.test(x) && x !== 'Defeito relatado')).filter(x => { const k = Servicos.chave(x); return vistos[k] ? false : (vistos[k] = true); }); };      // "Vazamento" e "Vazamentos": uma sugestão só
    const env = h('button', { class: 'btn', type: 'button' }), mais = h('button', { class: 'btn secondary ld-mais', type: 'button', text: '+ Outro defeito neste caminhão', onclick: () => { add(); linhas[linhas.length - 1].item.focus(); } });
    const pinta = () => { env.textContent = linhas.length > 1 ? 'Lançar ' + linhas.length + ' defeitos' : 'Lançar defeito'; mais.hidden = linhas.length >= 15; linhas.forEach((l, i) => { l.tit.textContent = 'Defeito ' + (i + 1); l.x.hidden = linhas.length < 2; }); };
    const add = () => {
      const l = { grav: 'warn' };
      l.item = h('input', { type: 'text', maxlength: 60, placeholder: 'Ex.: Freio, farol queimado…', 'aria-label': 'O que é' });
      l.desc = h('input', { type: 'text', maxlength: 600, placeholder: 'Detalhe (opcional)', 'aria-label': 'Detalhe' });
      l.parado = h('input', { type: 'checkbox' }); const lp = h('label', { class: 'df-parado', hidden: true }, l.parado, ' Sem condição de rodar (bloqueia o caminhão e abre OS)');
      const seg = h('div', { class: 'oc-seg df-seg' }, [['warn', '! Dá para rodar com cuidado'], ['bad', '✕ Grave']].map(([v, t]) => h('button', { type: 'button', class: 'oc-op ' + (v === 'warn' ? 'pendente on' : 'ruim'), text: t, onclick: e => { l.grav = v; lp.hidden = v !== 'bad'; seg.querySelectorAll('.oc-op').forEach(b => b.classList.toggle('on', b === e.currentTarget)); } })));
      l.tit = h('b'); l.x = h('button', { type: 'button', class: 'ld-x', text: 'Tirar', onclick: () => { linhas.splice(linhas.indexOf(l), 1); l.el.remove(); pinta(); } });
      l.el = h('div', { class: 'ld-item' }, h('div', { class: 'ld-cab' }, l.tit, l.x), h('div', { class: 'ld-campos' }, sugestoes(l.item, itens, { nome: true }), l.desc), seg, lp);
      linhas.push(l); lista.append(l.el); pinta();
    };
    const campo = (rot, el) => h('div', { class: 'field' }, h('label', { text: rot }), el), temAlgo = () => linhas.some(l => l.item.value.trim() || l.desc.value.trim());
    add();
    const md = abrirModal('Lançar defeito no caminhão', h('div', {}, h('div', { class: 'ld-topo' }, campo('Caminhão', placa), campo('Quem avisou', campoQuem), campo('KM', km)), lista, mais, msg,
      h('div', { class: 'modal-actions' }, h('button', { type: 'button', class: 'btn secondary', text: 'Cancelar', onclick: () => md.fechar() }), env)),
      { largo: true, cabFixo: true, podeFechar: () => env.disabled ? false : !temAlgo() || confirmarCustom('Sair sem lançar', 'O que você preencheu será perdido. Sair mesmo assim?') });
    env.onclick = async () => {
      mensagem(msg, ''); if (!placa.value) { mensagem(msg, 'Escolha o caminhão.'); return placa.focus(); }
      const falta = linhas.find(l => l.item.value.trim().length < 3); if (falta) { mensagem(msg, 'Diga o que é cada defeito.'); return falta.item.focus(); }
      const rot = env.textContent; env.disabled = true; env.textContent = 'Lançando…';
      try {
        const r = await API.chamar('lancarDefeitos', { placa: placa.value, motoristaId: motDe(), relator: motDe() ? '' : quem.value.trim(), km: this.numero(km.value) || '', defeitos: linhas.map(l => ({ item: l.item.value.trim(), descricao: l.desc.value.trim(), gravidade: l.grav, parado: l.grav === 'bad' && l.parado.checked ? 'SIM' : 'NAO' })) });
        const n = (r.defeitos || []).length, rep = (r.defeitos || []).filter(x => x.vezes > 1).length; md.fechar();
        toast((n > 1 ? n + ' defeitos lançados' : 'Defeito lançado') + ' no ' + placa.value + (rep ? ' · ' + rep + ' já estava' + (rep > 1 ? 'm' : '') + ' em aberto: somado' + (rep > 1 ? 's' : '') : '') + (r.bloqueado ? ' · caminhão bloqueado e OS aberta' : '') + '.');
        App.recarregar(true); if (op.aoSalvar) op.aoSalvar();
      } catch (e) { mensagem(msg, e.message); env.disabled = false; env.textContent = rot; }
    };
  },
  /* ---------- MANUTENÇÃO feita pelo motorista (com foto da nota, opcional): só entra no histórico depois da aprovação ---------- */
  manutencao() {
    const d = this.d(), esc = d.escalaHoje, hoje = Motorista.hoje(), placa = this.placaSel(esc ? esc.placa : '');
    const SUG = ['Engraxamento', 'Troca de óleo do motor', 'Troca de lâmpada', 'Borracharia (conserto de pneu)', 'Troca de pneu', 'Elétrica', 'Freio', 'Mangueira', 'Correia', 'Filtro', 'Lavagem', 'Aferição do tacógrafo'];
    const serv = h('input', { type: 'text', maxlength: 80, autocomplete: 'off', placeholder: 'Ex.: Engraxamento, troca de lâmpada…' }), lista = null;
    const data = h('input', { type: 'date', value: hoje, max: hoje }), km = h('input', { type: 'number', inputmode: 'numeric', min: 0, placeholder: 'KM do painel' });
    const val = h('input', { type: 'number', inputmode: 'decimal', step: '0.01', min: 0, placeholder: 'R$ (se pagou)' }), local = h('input', { type: 'text', maxlength: 80, placeholder: 'Oficina, posto, borracharia…' });
    const obs = h('textarea', { rows: 2, maxlength: 400, placeholder: 'Opcional' });
    // fotos da nota (opcional) e da garantia (obrigatória para bateria, alternador…): vão sendo enviadas enquanto ele preenche
    const caixaFoto = (emoji, rotulo, slot) => {
      const st = { f: null, rotulo }, caixa = h('div', { class: 'mm-foto' }), inp = h('input', { type: 'file', accept: 'image/*', hidden: true });
      inp.onchange = async () => { const arq = inp.files && inp.files[0]; inp.value = ''; if (!arq) return;
        try { const dados = await this.reduzirFoto(arq, 1600, 0.8); st.f = { tipo: 'nota', slot, dados, estado: 'enviando' }; st.f.aviso = pinta; this.enviarFoto(st.f, () => placa.value); pinta(); } catch (e) { toast(e.message); } };
      const pinta = () => {
        limpar(caixa); const f = st.f;
        if (!f) caixa.append(h('button', { type: 'button', class: 'ckf-add mm-add' + (st.obrig ? ' obrig' : ''), onclick: () => inp.click() }, h('b', { text: emoji }), h('span', { text: st.rotulo })));
        else caixa.append(h('div', { class: 'ckf-mini ' + f.estado, title: f.estado === 'erro' ? 'Toque para tentar de novo' : '', onclick: () => { if (f.estado === 'erro') this.enviarFoto(f, () => placa.value); } },
          h('img', { src: f.dados, alt: st.rotulo }), h('span', { class: 'ckf-st', text: f.estado === 'ok' ? '✓' : f.estado === 'erro' ? '!' : '…' }),
          h('button', { type: 'button', class: 'ckf-x', 'aria-label': 'Tirar a foto', onclick: ev => { ev.stopPropagation(); st.f = null; pinta(); } }, '×')));
        caixa.append(inp);
      };
      st.pinta = pinta; st.caixa = caixa; pinta(); return st;
    };
    const nota = caixaFoto('🧾', 'Foto da nota (opcional)', 'nota'), gar = caixaFoto('🛡️', 'Foto da garantia (obrigatória)', 'garantia'), caixa = nota.caixa;
    const PECAS_GARANTIA = ['bateria', 'alternador', 'motor de partida', 'motor de arranque', 'turbina', 'bomba injetora', 'compressor', 'radiador', 'embreagem'];
    const semAc = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const pedeGar = () => PECAS_GARANTIA.some(p => semAc(serv.value).indexOf(semAc(p)) >= 0);
    const campoGar = h('div', { class: 'field', hidden: true }, h('label', { text: 'Garantia' }), h('p', { class: 'hint', style: 'margin:0 0 6px', text: 'Esta peça tem garantia: tire a foto do certificado ou da etiqueta de garantia.' }), gar.caixa);
    serv.addEventListener('input', () => { const p = pedeGar(); campoGar.hidden = !p; gar.obrig = p; gar.pinta(); });
    const msg = h('div', { class: 'msg' }), env = h('button', { class: 'btn', type: 'button', text: 'Enviar para aprovação' });
    env.onclick = async () => {
      mensagem(msg, ''); if (!placa.value) return mensagem(msg, 'Escolha o caminhão.'); if (serv.value.trim().length < 3) return mensagem(msg, 'Diga qual serviço ou peça foi feito.');
      if (!data.value) return mensagem(msg, 'Informe a data.');
      env.disabled = true; env.textContent = 'Enviando…';
      try {
        if (pedeGar() && !gar.f) throw new Error('Tire a foto da garantia: ' + serv.value.trim().toLowerCase() + ' tem garantia.');
        for (const x of [nota, gar]) { if (x.f && x.f.estado === 'enviando') await x.f.pronta; if (x.f && x.f.estado === 'erro') throw new Error('A ' + x.rotulo.replace(/ \(.*\)/, '').toLowerCase() + ' não foi enviada. Toque nela para tentar de novo ou tire a foto.'); }
        await API.chamar('lancarManutMotorista', { placa: placa.value, servico: serv.value.trim(), data: data.value, km: this.numero(km.value) || '', valor: this.numero(val.value) || '', local: local.value.trim(), obs: obs.value.trim(), garantia: pedeGar() && gar.f ? gar.f.id : '', nota: nota.f ? nota.f.id : '' });
        if (this._rascMm) this._rascMm.limpar(); toast('Enviado! A gestão vai conferir e aprovar.'); App.recarregar(true); App.abrirAba('manutmot');
      } catch (e) { mensagem(msg, e.message); env.disabled = false; env.textContent = 'Enviar para aprovação'; }
    };
    const meus = (d.manutMotorista || []).slice().sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm))).slice(0, 10);
    const campo = (rot, el) => h('div', { class: 'field' }, h('label', { text: rot }), el);
    const card = h('div', { class: 'card' }), rasc = this._rascMm = this.rascForm('manut', card, { placa, data, serv, km, val, local, obs });
    card.append(h('h2', { text: 'Lançar manutenção' }), rasc.aviso || '', lista || '',
      h('p', { class: 'hint', text: 'Fez algum serviço no caminhão na rua (engraxamento, lâmpada, borracharia…)? Lance aqui. Ele só entra no histórico do caminhão depois que a gestão aprovar.' }),
      campo('Caminhão', this.caminhaoCampo(placa)), campo('Data', data), campo('O que foi feito', sugestoes(serv, () => SUG, { nome: true })),
      h('div', { class: 'row' }, this.campoKm(placa, km, 'KM'), campo('Valor', val)), campo('Onde foi feito', local), campo('Observação', obs),
      campo('Nota / recibo', caixa), campoGar, msg, h('div', { class: 'modal-actions' }, env));
    return h('div', {}, card,
      meus.length ? h('div', { class: 'card' }, h('h2', { text: 'Seus lançamentos' }), ...meus.map(x => this.linhaManut(x))) : null);
  },
  linhaManut(x) {
    const ST = { PENDENTE: ['⏳ aguardando aprovação', 'amber'], APROVADA: ['✅ aprovada', 'green'], RECUSADA: ['recusada', 'red'] }, st = ST[x.status] || [x.status, 'gray'];
    return h('div', { class: 'hist-lin' }, h('div', {}, h('b', { text: x.placa + ' · ' + x.servico }),
      h('small', { text: [this.dia(x.data), Number(x.valor) > 0 ? fmtMoeda(Number(x.valor)) : '', x.nota ? '🧾 com nota' : '', x.status === 'RECUSADA' && x.motivo ? 'Motivo: ' + x.motivo : ''].filter(Boolean).join(' · ') })),
      h('span', { class: 'badge ' + st[1], text: st[0] }));
  },
  /** Botãozinho "📷 Nota" que amplia a foto do cupom que o motorista mandou ao lançar o abastecimento. */
  btNotaAbast(a) {
    if (!a.fotoNota) return null;
    return h('button', { type: 'button', class: 'ab-nota-ver', title: 'Ver a foto da nota', 'aria-label': 'Ver a foto da nota', onclick: e => { e.stopPropagation(); Visor.abrir([{ src: urlFotoDrive(a.fotoNota, 1600), leg: 'Nota · ' + a.placa + ' · ' + this.dia(a.data) }], 0); } },
      h('img', { src: urlFotoDrive(a.fotoNota, 120), alt: '', loading: 'lazy' }), h('span', { text: 'Nota' }));
  },
  /** Diesel + Arla lançados juntos viram UM item na tela (no banco ficam 2 linhas, porque a fatura do posto traz cada produto separado). */
  juntarArla(lista) {
    const ehArla = a => /arla/i.test(a.produto || ''), chave = a => [a.motoristaId, a.placa, String(a.data).slice(0, 10), a.km, a.criadoEm].join('|'), arlas = {}, usados = new Set();
    lista.forEach(a => { if (ehArla(a) && a.origem === 'motorista' && a.criadoEm) (arlas[chave(a)] = arlas[chave(a)] || []).push(a); });
    const out = [];
    lista.forEach(a => {
      if (usados.has(a)) return;
      if (!ehArla(a) && a.origem === 'motorista' && a.criadoEm) { const par = (arlas[chave(a)] || []).find(x => !usados.has(x)); if (par) { usados.add(par); usados.add(a); a._arla = par; out.push(a); return; } }
      a._arla = null; out.push(a);
    });
    return out;
  },
  stAbast(a) { const ST = { provisorio: ['⏳ aguardando fatura', 'amber'], conferido: ['✅ conferido', 'green'], expirado: ['sem fatura', 'gray'] }; return ST[a.status] || [a.status, 'gray']; },
  /** Selo(s): um só quando diesel e Arla estão na mesma situação; senão um para cada. */
  selosAbast(a) {
    const s = this.stAbast(a), r = a._arla;
    if (!r || r.status === a.status) return [h('span', { class: 'badge ' + s[1], text: s[0] })];
    const sa = this.stAbast(r); return [h('span', { class: 'badge ' + s[1], text: 'Diesel: ' + s[0] }), h('span', { class: 'badge ' + sa[1], text: 'Arla: ' + sa[0] })];
  },
  txtArla(r) { return r ? 'Arla ' + (Number(r.litros) || 0).toLocaleString('pt-BR') + ' L · ' + fmtMoeda(Number(r.valor) || 0) : ''; },
  linhaAbast(a) {
    const r = a._arla;
    return h('div', { class: 'hist-lin' }, h('div', {}, h('b', { text: a.placa + ' · ' + a.produto + (r ? ' + Arla 32' : '') }), h('small', { text: [this.dia(a.data), Number(a.litros).toLocaleString('pt-BR') + ' L · ' + fmtMoeda(Number(a.valor)), this.txtArla(r)].filter(Boolean).join(' · ') })),
      h('div', { class: 'ab-lin-dir' }, this.btNotaAbast(a.fotoNota ? a : (r || a)), ...this.selosAbast(a)));
  },

  /* ---------- HISTÓRICO ---------- */
  filtroHist: 'tudo',
  historico(fonte) {
    const d = fonte || this.d(), ev = [], gest = !!fonte, gestor = gest && ['master', 'admin'].indexOf(this.d().perfil) >= 0 && !App.sessao.chefe;
    (d.checklists || []).forEach(c => ev.push({ t: 'checklist', ts: String(c.data).slice(0, 10) + ' ' + (c.hora || ''), el: () => gest ? this.linhaCheckGestao(c, gestor) : this.linhaCheck(c) }));
    this.juntarArla(d.abastecimentos || []).forEach(a => ev.push({ t: 'abastecimento', ts: String(a.data).slice(0, 10) + ' ' + (a.hora || ''), el: () => this.linhaAbast(a) }));
    (d.ocorrencias || []).forEach(o => ev.push({ t: 'ocorrencia', ts: String(o.dataAbertura).slice(0, 10) + ' 99', el: () => this.linhaOc(o) }));
    (d.manutMotorista || []).forEach(x => ev.push({ t: 'manutencao', ts: String(x.criadoEm), el: () => gest ? this.linhaManutGestao(x, false) : this.linhaManut(x) }));
    (d.pontos || []).forEach(p => ev.push({ t: 'pontos', ts: String(p.dataHora), el: () => h('div', { class: 'hist-lin' }, h('div', {}, h('b', { text: p.descricao || p.evento }), h('small', { text: this.dia(p.dataHora) })), h('b', { class: Number(p.pontos) < 0 ? 'neg' : 'pos', text: (Number(p.pontos) > 0 ? '+' : '') + p.pontos + ' pts' })) }));
    ev.sort((a, b) => b.ts.localeCompare(a.ts));
    const corpo = h('div', { class: 'card' }), chips = h('div', { class: 'chips' }), pinta = () => {
      limpar(corpo); const l = ev.filter(e => this.filtroHist === 'tudo' || e.t === this.filtroHist).slice(0, gest ? 300 : 120);
      if (!l.length) corpo.append(h('div', { class: 'empty', text: gest ? 'Nada deste tipo para este motorista.' : 'Nada por aqui ainda. Comece pelo checklist do dia! ✅' })); l.forEach(e => corpo.append(e.el()));
      $$('button', chips).forEach(b => b.classList.toggle('on', b.dataset.f === this.filtroHist));
    };
    [['tudo', 'Tudo'], ['checklist', 'Checklists'], ['abastecimento', 'Abastecimentos'], ['manutencao', 'Manutenções'], ['ocorrencia', 'Defeitos e ocorrências'], ['pontos', 'Pontos']].filter(([f]) => f === 'tudo' || ev.some(e => e.t === f)).forEach(([f, t]) => chips.append(h('button', { type: 'button', class: 'chip', dataset: { f }, text: t, onclick: () => { this.filtroHist = f; pinta(); } })));
    pinta(); return h('div', {}, chips, corpo);
  },
  STC: { OK: ['✅ tudo certo', 'green'], ATENCAO: ['⚠️ com atenção', 'amber'], CRITICO: ['❌ itens ruins', 'red'] },
  APR: { PENDENTE: ['aguardando aprovação', 'amber'], REJEITADO: ['devolvido', 'red'] },
  /** Situação para mostrar: aprovado (ou aprovado com irregularidade), aguardando, devolvido. */
  statusCheck(c) {
    if (c.aprovacao === 'APROVADO') return String(c.statusGeral || 'OK') === 'OK' ? ['✅ aprovado', 'green'] : ['✅ aprovado · irregular', 'amber'];
    return this.APR[c.aprovacao] || this.STC[c.statusGeral] || [c.statusGeral || '—', 'gray'];
  },
  fmtPts(v) { return (Math.round((Number(v) || 0) * 100) / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 }); },
  /** Mesma conta do servidor (_pontosChecklist_), para a gestão ver os pontos enquanto avalia as fotos. */
  calcPontos(c, itens, aval, na, R, rec, det, ex) {     // mesma conta do servidor (_pontosChecklist_)
    let f = null; try { f = JSON.parse(c.fotos || 'null'); } catch (e) { f = null; } f = f || {}; ex = ex || {};
    const P = Object.assign({ item: 0.5, itemFoto: 0.5, obrig: 1, extra: 0.5, limpeza: 1, falso: 2, semItem: 1, semOpc: 0.1 }, det.pesos || {}), cfg = det.fotosCfg || { carroceriaMin: 4, pneus: [], cabineItem: '' }, diario = c.tipo === 'DIARIO', qtds = det.qtds || [];
    const g = id => aval[id] || 'boa', vale = (id, cheio, meia) => g(id) === 'boa' ? cheio : g(id) === 'meia' ? (rec ? 0 : meia) : 0, min = diario ? 0 : cfg.carroceriaMin;
    const resp = itens.filter(i => ['ok', 'warn', 'bad'].indexOf(i.status) >= 0 && qtds.indexOf(i.item) < 0 && !/^Outro:/.test(i.item) && na.indexOf(i.item) < 0);
    const car = f.c || [], obrig = car.slice(0, min).concat(Object.values(f.p || {}), f.k ? [f.k] : []), extras = car.slice(min), fi = Object.keys(f.i || {}).filter(n => na.indexOf(n) < 0).map(n => f.i[n]);
    const comFoto = diario ? [] : resp.filter(i => (cfg.pneus || []).indexOf(i.item) < 0 && i.item !== cfg.cabineItem && i.item !== cfg.limpezaItem), nObrig = diario ? (det.diarioFotos || []).length : cfg.carroceriaMin + (cfg.pneus || []).length + 1;
    const itLz = !diario && cfg.limpezaItem ? resp.find(i => i.item === cfg.limpezaItem) : null, lz = ex.limpeza === 'sujo' ? 'sujo' : ex.limpeza === 'regular' ? 'regular' : 'limpo';
    if (!diario) { P.item = P.semItem; const base = resp.length * P.item + nObrig * P.obrig + (itLz ? P.limpeza : 0); P.itemFoto = P.extra = comFoto.length ? base * P.semOpc / (1 - P.semOpc) / comFoto.length : 0; }      // base (tudo feito) = 90%; as fotos opcionais completam os 10%
    const max = resp.length * P.item + comFoto.length * P.itemFoto + nObrig * P.obrig + (itLz ? P.limpeza : 0);
    let nota = resp.length * P.item + fi.reduce((a, id) => a + vale(id, P.itemFoto, P.itemFoto), 0) + obrig.reduce((a, id) => a + vale(id, P.obrig, P.obrig / 2), 0) + extras.reduce((a, id) => a + vale(id, P.extra, P.extra), 0)
      + (itLz ? (lz === 'limpo' ? P.limpeza : lz === 'regular' ? P.limpeza / 2 : 0) : 0);
    // Ok falso: o item vale 0 e ainda desconta o dobro do que valeria
    const falsos = {}, okDe = n => resp.some(i => i.item === n && i.status === 'ok');
    Object.keys(ex.itens || {}).forEach(n => { const v = ex.itens[n]; if ((v === 'warn' || v === 'bad') && okDe(n)) falsos[n] = v; });
    if (itLz && lz === 'sujo' && itLz.status === 'ok') falsos[cfg.limpezaItem] = 'bad';
    let desconto = 0;
    Object.keys(falsos).forEach(n => { const fv = f.i && f.i[n] && na.indexOf(n) < 0 ? vale(f.i[n], P.itemFoto, P.itemFoto) : 0; nota -= P.item + fv; desconto += P.falso * (P.item + (comFoto.some(i => i.item === n) ? P.itemFoto : 0)); });
    nota = Math.max(0, nota - desconto);
    const frac = max ? Math.min(1, nota / max) : 0, valor = diario ? R.diario : R.semanal;
    // por que não chegou a 100%: fotos de item que o motorista não tirou (opcionais, mas contam para o perfeito) e fotos meia boca/ruins
    const semFoto = comFoto.filter(i => !(f.i && f.i[i.item])).length, todas = obrig.concat(extras, fi), fracas = todas.filter(id => g(id) !== 'boa').length;
    const faltaObrig = Math.max(0, nObrig - obrig.length), pts = x => Math.round(x / (max || 1) * valor * 100) / 100;
    return { semFoto, perdeuFoto: pts(semFoto * P.itemFoto + faltaObrig * P.obrig), fracas, total: Math.round(frac * valor * 100) / 100, pct: Math.round(frac * 100), nFalsos: Object.keys(falsos).length, perdeu: Math.round((desconto + Object.keys(falsos).length * P.item) / (max || 1) * valor * 100) / 100, falsos };
  },
  linhaCheck(c) {
    const s = this.statusCheck(c), itens = (this.d().checklistItens || []).filter(i => String(i.checklistId) === String(c.id));
    // só avisa que há recado; o texto aparece com o checklist aberto
    const rec = this.temRecado(c) ? h('span') : null, pinta = () => { if (rec) { const novo = this.leituraRecado(c) === 'ainda não lido'; rec.className = 'ck-tem-rec' + (novo ? ' novo' : ''); rec.textContent = novo ? '💬 Recado novo' : '💬 Tem recado'; } }; pinta();
    return h('div', { class: 'hist-lin click', onclick: () => { this.detalheCheck(c, itens); pinta(); } }, h('div', {}, h('b', { text: (c.tipo === 'DIARIO' ? 'Diário' : 'Semanal') + ' · ' + c.placa }), h('small', { text: this.dia(c.data) + ' ' + (c.hora || '') + ' · ' + c.protocolo }), rec), h('span', { class: 'badge ' + s[1], text: s[0] }));
  },
  temRecado(c) { return ['APROVADO', 'REJEITADO'].indexOf(c.aprovacao) >= 0 && !!c.obsAprov; },
  hm(t) { t = String(t || ''); return this.dia(t) + (t.length > 10 ? ' às ' + t.slice(11, 16) : ''); },
  /** Recado que a gestão escreveu ao aprovar ou devolver: só aparece com o checklist aberto. */
  recadoDe(c) { return this.temRecado(c) ? h('div', { class: 'ck-recado' }, h('b', { text: '💬 Recado da gestão' + (c.aprovadoEm ? ' · ' + this.hm(c.aprovadoEm) : '') }), h('span', { text: c.obsAprov })) : null; },
  /** O motorista abriu o recado: o servidor guarda quando (só a primeira vez) e o aviso sai do Painel. Sem internet, o aviso volta e conta na próxima vez. */
  lerRecado(id) {
    if (App.sessao.perfil !== 'motorista') return; const d = App.dados, c = (d.checklists || []).find(x => String(x.id) === String(id));
    const av = (d.notificacoes || []).filter(n => String(n.refId) === String(id) && (n.tipo === 'recado' || /devolvido/i.test(n.titulo))); if (c && c.recadoLidoEm && !av.length) return;
    (d.notificacoes || []).forEach(n => { if (String(n.refId) === String(id) && n._falta) n._falta = n._falta.filter(t => t !== 'recado'); });
    d.notificacoes = (d.notificacoes || []).filter(n => av.indexOf(n) < 0 && !(n._falta && !n._falta.length)); av.forEach(n => { Inicio._lidos[n.id] = 1; });
    const antes = c && c.recadoLidoEm; if (c && !antes) { const x = new Date(), p = v => String(v).padStart(2, '0'); c.recadoLidoEm = this.hoje() + ' ' + p(x.getHours()) + ':' + p(x.getMinutes()) + ':00'; }
    API.chamar('lerRecado', { id }, { fundo: true }).then(r => { if (c && r.em) c.recadoLidoEm = r.em; }).catch(() => { if (c && !antes) c.recadoLidoEm = ''; av.forEach(n => { delete Inicio._lidos[n.id]; if (App.dados === d) d.notificacoes.push(n); }); });
  },
  /** Para a gestão: o motorista já abriu o recado? (antes de 23/12/2026 a hora não era guardada) */
  leituraRecado(c) { return !this.temRecado(c) ? '' : c.recadoLidoEm ? 'lido em ' + this.hm(c.recadoLidoEm) : String(c.aprovadoEm || '') < '2026-12-23' ? 'sem registro de leitura' : 'ainda não lido'; },
  detalheCheck(c, itens) {
    const ruins = itens.filter(i => i.status !== 'ok' && i.status), cx = h('div', {}, h('p', {}, h('b', { text: c.protocolo }), ' · ' + c.placa + ' · ' + this.dia(c.data) + ' ' + (c.hora || '') + ' · ' + Number(c.km).toLocaleString('pt-BR') + ' km'),
      h('p', { text: c.totalOk + ' ok · ' + c.totalWarn + ' atenção · ' + c.totalBad + ' ruins' }), this.recadoDe(c));
    ruins.forEach(i => cx.append(h('div', { class: 'hist-lin' }, h('div', {}, h('b', { text: i.item }), h('small', { text: i.descricao })), h('span', { class: 'badge ' + (i.status === 'bad' ? 'red' : 'amber'), text: i.status === 'bad' ? 'ruim' : 'atenção' }))));
    itens.filter(i => i.quantidade !== '' && i.quantidade != null).forEach(i => cx.append(h('div', { class: 'hist-lin' }, h('b', { text: i.item }), h('span', { text: String(i.quantidade) }))));
    if (!ruins.length) cx.append(h('div', { class: 'empty', text: 'Nenhum problema relatado.' })); cx.append(this.galeria(c, c.aprovacao === 'APROVADO' ? c.avaliacao : '', { fotosCfg: (this.d().checklistModelo || {}).fotos })); abrirModal('Checklist', cx); if (this.temRecado(c)) this.lerRecado(c.id);
  },
  /** Fotos guardadas no Drive: miniaturas que abrem em tamanho grande. */
  galeria(c, avaliacao, det) {
    let f = null; try { f = JSON.parse(c.fotos || 'null'); } catch (e) { f = null; }
    let avTudo = {}; try { avTudo = JSON.parse(avaliacao || 'null') || {}; } catch (e) { avTudo = {}; } const av = avTudo.fotos || {}, fal = avTudo.falsos || {}, cfgG = (det && det.fotosCfg) || {};
    if (!f) return h('div', { class: 'hint', text: 'Este checklist não tem fotos (foi enviado antes da exigência).' });
    const th = (id, tam) => 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w' + tam;
    const itens = []; (f.c || []).forEach((id, i) => itens.push({ id, leg: 'Carroceria ' + (i + 1) })); Object.keys(f.p || {}).forEach(n => itens.push({ id: f.p[n], leg: n })); if (f.k) itens.push({ id: f.k, leg: 'Cabine' }); Object.keys(f.i || {}).forEach(n => itens.push({ id: f.i[n], leg: n }));
    const foto = (x, i) => h('button', { class: 'ckf-gal', type: 'button', title: 'Ampliar: ' + x.leg, onclick: () => Visor.abrir(itens.map(y => ({ src: th(y.id, 1600), leg: y.leg })), i) }, h('img', { src: th(x.id, 320), alt: x.leg, loading: 'lazy', onerror: e => { const i = e.target; if (!i.dataset.tentou) { i.dataset.tentou = 1; i.src = 'https://lh3.googleusercontent.com/d/' + x.id + '=w320'; } } }), h('small', { text: x.leg + (av[x.id] === 'meia' ? ' · foto meia boca' : av[x.id] === 'ruim' ? ' · foto ruim' : '') + (fal[itemDe(x)] ? ' · ✕ não estava Ok' : '') }));
    const g = h('div', { class: 'ckf-galeria' }, h('div', { class: 'sec-t', text: 'Fotos' }));
    // o que a gestão viu nas fotos (itens Ok que não estavam e a limpeza)
    const nf = Object.keys(fal), obsF = avTudo.obsFalsos || {}, lzA = avTudo.limpeza;
    if (nf.length || (lzA && lzA !== 'limpo')) g.append(h('div', { class: 'ck-viu' }, h('b', { text: 'A gestão viu nas fotos' }),
      ...nf.map(n => h('div', { text: '✕ ' + n + ' não estava Ok (' + (fal[n] === 'bad' ? 'ruim' : 'atenção') + ')' + (obsF[n] ? ': ' + obsF[n] : '') })),
      lzA && lzA !== 'limpo' ? h('div', { text: '🧽 Limpeza do caminhão: ' + (lzA === 'sujo' ? 'suja' : 'regular') }) : null));
    const itemDe = x => x.leg === 'Cabine' ? cfgG.cabineItem || 'Limpeza da cabine' : x.leg;
    const lista = h('div', { class: 'ckf-grid' }); itens.forEach((x, i) => lista.append(foto(x, i)));
    g.append(lista); return g;
  },
  /** Caminhão marcado como parado pela oficina/gestão (só aparece para quem vê o GF). */
  paradoTag(placa) {
    if (App.sessao.perfil === 'motorista') return null;
    const v = ((typeof db !== 'undefined' && db.veiculos) || []).find(x => x.placa === placa);
    return v && v.paradoDesde ? h('span', { class: 'tag-parado', text: '🚫 Parado' }) : null;
  },
  /** O mesmo problema de novo: "2ª vez" (somado na que estava aberta) ou "Voltou" (já tinha sido resolvido há pouco). */
  seloRep(o) {
    const n = Number(o.vezes) || 1, t = n > 1 ? n + 'ª vez' : o.reincidencia ? 'Voltou' : '';
    return t ? h('span', { class: 'oc-rep', title: n > 1 ? 'Relatado ' + n + ' vezes' : o.reincidencia, text: '🔁 ' + t }) : null;
  },
  linhaOc(o, acao, comPlaca = true) {
    const ST = { ABERTA: ['pendente', 'amber'], EM_ANDAMENTO: ['em andamento na oficina', 'blue'], AGUARDANDO: ['aguardando aprovação', 'gray'], DESCARTADA: ['vista, sem reparo', 'gray'], RESOLVIDA: ['resolvida', 'green'] }, s = ST[String(o.status).toUpperCase()] || [o.status, 'gray'];
    const grave = o.prioridade === 'ALTA' || /sim/i.test(o.restringeCirculacao || '');
    return h('div', { class: 'oc-linha' + (grave && (o.status === 'ABERTA' || o.status === 'EM_ANDAMENTO') ? ' grave' : '') },
      h('div', { class: 'oc-tx' }, h('b', { text: (grave ? '🚨 ' : '⚠️ ') + o.item + (comPlaca ? ' · ' + o.placa : '') }, this.seloRep(o), this.paradoTag(o.placa)), h('p', { text: o.descricao || '' }),
        h('small', { text: [this.dia(o.dataAbertura), o.origem === 'relato' ? 'defeito relatado' : 'checklist', App.sessao.perfil === 'motorista' && /sim/i.test(o.restringeCirculacao || '') ? 'você indicou que não roda' : '', o.resolucao || ''].filter(Boolean).join(' · ') })),
      h('div', { class: 'oc-lado' }, h('span', { class: 'badge ' + s[1], text: s[0] }), acao || null));
  },


  /* ---------- ESCALAS (só leitura) ---------- */
  /** Escala: a mais recente lançada em destaque (com a equipe do dia) e, abaixo, o histórico do motorista. */
  escala() {
    const me = this.d().minhaEscala, hoje = Motorista.hoje(), cx = h('div');
    if (!me || !me.atual) { cx.append(h('div', { class: 'card' }, h('h2', { text: 'Escala' }), h('div', { class: 'empty', text: 'Nenhuma escala lançada para você ainda. Quando a gestão lançar, ela aparece aqui com o caminhão e o horário.' }))); return cx; }
    const a = me.atual, rot = dt => (dt === hoje ? 'Hoje, ' : dt > hoje ? (dt === this.somaDia(hoje, 1) ? 'Amanhã, ' : '') : '') + this.dia(dt);
    const atual = h('div', { class: 'card esc-atual' }, h('div', { class: 'esc-cab' }, h('div', {}, h('small', { text: 'Escala atual' }), h('h2', { text: rot(a.data) })), h('span', { class: 'badge ' + (a.definitiva ? 'green' : 'amber'), text: a.definitiva ? 'confirmada' : 'prévia' })));
    if (a.minhas.length) a.minhas.forEach(x => atual.append(this.blocoEscala(x)));
    else atual.append(h('div', { class: 'esc-folga' }, h('b', { text: 'Você não está nesta escala.' }), h('small', { text: a.definitiva ? 'Folga ou reserva neste dia. Dúvidas, fale com a gestão.' : 'A escala ainda é uma prévia e pode mudar.' })));
    const eq = h('details', { class: 'esc-equipe' }, h('summary', { text: 'Equipe do dia (' + a.equipe.length + ')' }));
    a.equipe.slice().sort((x, y) => (y.meu - x.meu) || x.nome.localeCompare(y.nome)).forEach(e => eq.append(h('div', { class: 'hist-lin' + (e.meu ? ' meu' : '') }, h('div', {}, h('b', { text: nomeBonito(e.nome) }), h('small', { text: [e.regiao, e.saida ? 'saída ' + e.saida : ''].filter(Boolean).join(' · ') })), h('span', { class: 'esc-placa', text: e.placa || '—' }))));
    atual.append(eq); cx.append(atual);
    const hist = h('div', { class: 'card' }, h('h2', { text: 'Histórico de escalas' }));
    if (!me.historico.length) hist.append(h('div', { class: 'empty', text: 'Ainda sem escalas anteriores.' }));
    me.historico.forEach(x => hist.append(h('div', { class: 'hist-lin' }, h('div', {}, h('b', { text: this.dia(x.data) + ' · ' + (x.placa || '—') }), h('small', { text: [x.carga ? 'carga ' + x.carga : '', x.regiao || x.rota, x.saida ? 'saída ' + x.saida : ''].filter(Boolean).join(' · ') })))));
    cx.append(hist);
    return cx;
  },
  somaDia(iso, n) { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); },
  blocoEscala(x) {
    const campo = (rot, v) => v ? h('div', { class: 'esc-campo' }, h('small', { text: rot }), h('b', { text: v })) : null;
    return h('div', { class: 'esc-bloco' }, h('div', { class: 'esc-topo' }, placaHtmlEl(x.placa || '—'), h('div', {}, h('b', { text: x.regiao || x.rota || 'Rota a definir' }), h('small', { text: x.carga ? 'Carga ' + x.carga : '' }))),
      h('div', { class: 'esc-grade' }, campo('Saída', x.saida), campo('Coleta', x.coleta), campo('Box', x.box), campo('Paradas', x.paradas), campo('Período', x.periodo), campo('Ajudante' + (x.ajudantes.length > 1 ? 's' : ''), x.ajudantes.map(nomeBonito).join(' e '))));
  },

  /* ---------- GESTÃO: listas ---------- */
  gestaoChecklists() {
    const pend = c => c.aprovacao === 'PENDENTE', gestor = ['master', 'admin'].indexOf(this.d().perfil) >= 0 && !App.sessao.chefe;
    const l = (this.d().checklists || []).slice().sort((a, b) => (pend(b) - pend(a)) || (String(b.data).slice(0, 10) + b.hora).localeCompare(String(a.data).slice(0, 10) + a.hora)).slice(0, 100);
    const np = l.filter(pend).length, cx = h('div', { class: 'card' }, h('h2', { text: 'Checklists enviados' }), np && gestor ? h('div', { class: 'aviso-aprov', text: np + (np > 1 ? ' checklists aguardam' : ' checklist aguarda') + ' sua aprovação' }) : null);
    if (!l.length) cx.append(h('div', { class: 'empty', text: 'Nenhum checklist enviado ainda. O do dia fica no Início: cada um enviado aparece aqui, com as fotos e a avaliação da gestão.' }));
    l.forEach(c => { const s = this.statusCheck(c);
      cx.append(h('div', { class: 'hist-lin click', onclick: () => this.abrirCheckGestao(c, gestor) }, h('div', {}, h('b', { text: c.placa + ' · ' + this.nomeMot(c.motoristaId) }), h('small', { text: (c.tipo === 'DIARIO' ? 'Diário' : 'Semanal') + ' · ' + this.dia(c.data) + ' ' + (c.hora || '') + ' · ' + c.totalWarn + ' atenção · ' + c.totalBad + ' ruins' + (this.temRecado(c) ? ' · 💬 recado ' + this.leituraRecado(c) : '') })), h('span', { class: 'badge ' + s[1], text: s[0] }))); });
    return cx;
  },
  /* Detalhes dos checklists pendentes já buscados: {id: {det, marca}}. A marca muda quando as ocorrências dele mudam (aí busca de novo). */
  _dets: {},
  marcaDet(c) { return c.aprovacao + '|' + (this.d().ocorrencias || []).filter(o => String(o.checklistId) === String(c.id)).map(o => o.id + o.status).sort().join(); },
  detGuardado(c) { const g = this._dets[c.id]; return g && g.marca === this.marcaDet(c) && Date.now() - g.em < 2 * 36e5 ? g.det : null; },
  adiantarDetalhes() {
    const d = this.d(); if (!d || ['master', 'admin'].indexOf(d.perfil) < 0 || (App.sessao && App.sessao.chefe)) return;
    const l = (d.checklists || []).filter(c => c.aprovacao === 'PENDENTE' && !this.detGuardado(c)).slice(-10); if (!l.length || this._adiantando) return;
    const marcas = {}; l.forEach(c => { marcas[c.id] = this.marcaDet(c); }); this._adiantando = true;
    API.chamar('checklistDetalhe', { ids: l.map(c => c.id) }, { fundo: true }).then(r => { const x = r.detalhes || {}; Object.keys(x).forEach(id => { this._dets[id] = { det: x[id], marca: marcas[id], em: Date.now() }; }); }).catch(() => {}).finally(() => { this._adiantando = false; });
  },
  /** Abre o checklist com itens, ocorrências e fotos; admin/master aprovam ou devolvem. */
  async abrirCheckGestao(c, gestor) {
    const st = this.statusCheck(c), cx = h('div', {}, h('p', {}, h('b', { text: c.protocolo }), ' · ' + this.nomeMot(c.motoristaId) + ' · ' + this.dia(c.data) + ' ' + (c.hora || '') + ' · ' + Number(c.km).toLocaleString('pt-BR') + ' km'),
      h('p', {}, h('span', { class: 'badge tipo', text: c.tipo === 'DIARIO' ? 'Diário' : 'Semanal' }), ' ', h('span', { class: 'badge ' + st[1], text: st[0] }), ' ' + c.totalOk + ' ok · ' + c.totalWarn + ' atenção · ' + c.totalBad + ' ruins' + (c.pontos !== '' && c.pontos != null && c.aprovacao === 'APROVADO' ? ' · ' + this.fmtPts(c.pontos) + '\u00a0pts' : '')));
    const m = abrirModal('Checklist · ' + c.placa, cx), corpo = h('div', {}, h('div', { class: 'hint', text: 'Carregando…' })); cx.append(corpo);
    let det = c.aprovacao === 'PENDENTE' ? this.detGuardado(c) : null; if (!det) try { det = await API.chamar('checklistDetalhe', { id: c.id }, { mudo: true }); if (c.aprovacao === 'PENDENTE') this._dets[c.id] = { det, marca: this.marcaDet(c), em: Date.now() }; } catch (e) { corpo.textContent = e.message; return; }
    corpo.textContent = '';
    // cada ocorrência: Pendente (vai para a oficina no GF) ou Resolvido (já foi resolvido, não vira pendência)
    const todas = det.ocorrencias || [], decide = c.aprovacao === 'PENDENTE' && gestor;
    // ✕ em item impeditivo: já virou OS P1 e bloqueou o caminhão. A gestão confere e pode revogar.
    const imp = todas.filter(o => String(o.criticidade).toUpperCase() === 'P1' && (o.status === 'ABERTA' || o.status === 'EM_ANDAMENTO')), ocs = todas.filter(o => imp.indexOf(o) < 0);
    if (imp.length) {
      const v = ((typeof db !== 'undefined' && db.veiculos) || []).find(x => x.placa === c.placa), bloq = !!(v && v.paradoDesde);
      const rev = gestor && bloq ? h('button', { class: 'btn small', type: 'button', text: '✅ Revogar bloqueio', onclick: async () => {
        const mt = await pedirTextoCustom('Revogar bloqueio de ' + c.placa, 'Por que o caminhão pode rodar? Fica registrado.'); if (mt === null) return; if (String(mt).trim().length < 3) return toast('Escreva o motivo.', true);
        try { await API.chamar('revogarBloqueio', { placa: c.placa, motivo: String(mt).trim() }); toast(c.placa + ' liberado.'); m.fechar(); App.recarregar(true); } catch (e) { toast(e.message, true); } } }) : null;
      corpo.append(h('div', { class: 'ck-bloq gestao' }, h('div', {}, h('b', { text: bloq ? '🔴 Caminhão bloqueado automaticamente' : 'Bloqueio automático (já liberado)' }),
        h('span', { text: ' Item impeditivo marcado como ruim: ' + imp.map(o => o.item + (o.descricao ? ' (' + o.descricao + ')' : '')).join(', ') + '. Já está na oficina como OS P1.' })), rev));
    }
    // o que já está aberto neste caminhão: se o relato parece com algum, a gestão diz se é o mesmo (junta) ou se é outro
    const jaAbertas = (this.d().ocorrencias || []).filter(x => x.placa === c.placa && String(x.checklistId) !== String(c.id) && ['ABERTA', 'EM_ANDAMENTO'].indexOf(String(x.status).toUpperCase()) >= 0);
    const dma = x => this.dia(x.dataAbertura), estado = {};
    const linhaOc = e => {
      const seg = h('div', { class: 'oc-seg', role: 'radiogroup', 'aria-label': 'Situação de ' + e.item }), par = h('div', { class: 'oc-par' });
      [['pendente', 'Pendente'], ['visto', 'Ok, visto'], ['resolvido', 'Resolvido']].forEach(([v, t]) => { const b = h('button', { type: 'button', class: 'oc-op ' + v + (v === 'pendente' ? ' on' : ''), role: 'radio', 'aria-checked': v === 'pendente' ? 'true' : 'false', text: t });
        b.onclick = () => { e.sit = v; par.hidden = v !== 'pendente'; seg.querySelectorAll('.oc-op').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on ? 'true' : 'false'); }); }; seg.append(b); });
      const igual = !e.parte && jaAbertas.find(x => Servicos.chave(x.item) === Servicos.chave(e.item)), cand = igual ? [] : Servicos.parecidas(e.parte ? e.item + ' , ' + e.descricao : (/^Outro/i.test(e.item) ? '' : e.item + ' , ') + e.descricao, jaAbertas).slice(0, 3);
      if (igual) par.append(h('small', { text: '🔁 Já está aberta desde ' + dma(igual) + ': vai contar como ' + ((Number(igual.vezes) || 1) + 1) + 'ª vez.' }));
      cand.forEach(x => {
        e.falta = true;
        par.append(h('div', { class: 'oc-par-tx' }, h('b', { text: '🔁 Parece com "' + x.item + '", aberta em ' + dma(x) }), x.descricao ? h('small', { text: x.descricao }) : null));
        par.append(h('button', { type: 'button', class: 'oc-par-bt', 'aria-pressed': 'false', dataset: { v: x.id }, text: 'É a mesma: juntar' }));
      });
      if (cand.length) {
        if (cand.length > 1) par.append(h('small', { class: 'oc-par-dica', text: 'O relato fala de mais de um problema? Marque todas as que forem a mesma.' }));
        par.append(h('button', { type: 'button', class: 'oc-par-bt', 'aria-pressed': 'false', dataset: { v: 'nao' }, text: 'É outra: deixar separada' }));
        $$('.oc-par-bt', par).forEach(b => { b.onclick = () => {
          // dá para juntar com mais de uma; "É outra" vale sozinha. Tocar de novo desmarca.
          const v = b.dataset.v, tinha = [].concat(e.juntar || []), l = tinha.indexOf(v) >= 0 ? tinha.filter(x => x !== v) : v === 'nao' ? ['nao'] : tinha.filter(x => x !== 'nao').concat(v);
          e.juntar = l; e.falta = !l.length; if (l.length) par.classList.remove('falta');
          $$('.oc-par-bt', par).forEach(y => { const on = l.indexOf(y.dataset.v) >= 0; y.classList.toggle('on', on); y.setAttribute('aria-pressed', on ? 'true' : 'false'); });
        }; });
      } else if (!igual) par.hidden = true;
      e.par = par;
      return h('div', { class: 'oc-bloco' }, h('div', { class: 'hist-lin oc-lin' }, h('div', {}, h('b', { text: '⚠️ ' + e.item }), h('small', { text: e.descricao })), seg), par);
    };
    ocs.forEach(o => {
      if (!decide) return corpo.append(h('div', { class: 'hist-lin oc-lin' }, h('div', {}, h('b', { text: '⚠️ ' + o.item }), h('small', { text: o.descricao })), h('span', { class: 'badge ' + (o.prioridade === 'ALTA' ? 'red' : 'amber'), text: o.prioridade === 'ALTA' ? 'ruim' : 'atenção' })));
      const cx = h('div', { class: 'oc-grupo' }), inteiro = () => [{ item: o.item, descricao: o.descricao, sit: 'pendente', juntar: '' }], ps = /^Outro/i.test(o.item) ? Servicos.problemas(o.descricao) : [];
      const pinta = separar => {
        limpar(cx); cx.classList.toggle('sep', separar); const l = estado[o.id] = separar ? ps.map(p => ({ item: p.item, descricao: p.descricao, sit: 'pendente', juntar: '', parte: true })) : inteiro();
        if (ps.length > 1) cx.append(h('div', { class: 'oc-sep' }, h('div', {}, h('b', { text: separar ? '✂️ Separei em ' + ps.length + ' problemas' : 'Um relato com mais de um problema' }), h('small', { text: 'O motorista escreveu: "' + o.descricao + '"' })),
          h('button', { type: 'button', class: 'btn small secondary', text: separar ? 'Não separar' : 'Separar em ' + ps.length, onclick: () => pinta(!separar) })));
        l.forEach(e => cx.append(linhaOc(e)));
      };
      pinta(ps.length > 1); corpo.append(cx);
    });
    const estados = () => [].concat(...Object.keys(estado).map(k => estado[k]));
    if (ocs.length && decide) corpo.append(h('small', { class: 'hint', text: 'Pendente vai para a oficina (GF). Ok, visto: a gestão viu e não precisa de reparo. Resolvido: já foi consertado.' }));
    if (!ocs.length && !imp.length) corpo.append(h('div', { class: 'empty', text: 'Nenhum problema relatado.' }));
    // ---- itens que o caminhão não tem: o motorista marca "não tem", a gestão confirma (some dos próximos checklists) ----
    const naMot = (det.itens || []).filter(i => i.status === 'na').map(i => i.item), naSel = new Set((det.naoAplica || []).concat(naMot)), naPode = det.naPode || [];
    const R = det.regras || { semanal: 60, diario: 10 }, aval = {}, ptsEl = h('b'), falsoEl = h('small', { class: 'pts-falso' }), ia = { itens: {}, obs: {}, limpeza: 'limpo' };
    const recalc = () => { const p = this.calcPontos(c, det.itens || [], aval, Array.from(naSel), R, det.recorrente, det, ia); ptsEl.textContent = this.fmtPts(p.total) + '\u00a0pontos\u00a0(' + p.pct + '%\u00a0do\u00a0perfeito)';
      falsoEl.textContent = (p.nFalsos ? ' · ' + p.nFalsos + (p.nFalsos > 1 ? ' itens Ok que não estavam' : ' item Ok que não estava') + ' (−' + this.fmtPts(p.perdeu) + ' pts)' : '')
        + (p.semFoto ? ' · ' + p.semFoto + (p.semFoto > 1 ? ' itens sem foto' : ' item sem foto') + ' (−' + this.fmtPts(p.perdeuFoto) + ' pts)' : '')
        + (p.fracas ? ' · ' + p.fracas + (p.fracas > 1 ? ' fotos meia boca ou ruins' : ' foto meia boca ou ruim') : ''); return p; };
    if (gestor && (decide || naSel.size)) {
      const chips = h('div', { class: 'na-chips' }), pinta = () => { limpar(chips); Array.from(naSel).sort().forEach(n => chips.append(h('span', { class: 'na-chip' + (naMot.indexOf(n) >= 0 && (det.naoAplica || []).indexOf(n) < 0 ? ' novo' : '') }, n,
        decide ? h('button', { type: 'button', 'aria-label': 'Tirar ' + n, text: '×', onclick: () => { naSel.delete(n); pinta(); recalc(); } }) : null))); if (!naSel.size) chips.append(h('span', { class: 'hint', text: 'Nenhum. Todos os itens se aplicam a este caminhão.' })); };
      const add = decide ? h('select', { class: 'na-add', 'aria-label': 'Marcar item que não se aplica', onchange: e => { if (e.target.value) { naSel.add(e.target.value); e.target.value = ''; pinta(); recalc(); } } },
        h('option', { value: '', text: '+ marcar item que este caminhão não tem' }), naPode.map(n => h('option', { value: n, text: n }))) : null;
      pinta();
      corpo.append(h('div', { class: 'na-box' }, h('b', { text: 'Não se aplica a ' + c.placa }), h('small', { class: 'hint', text: naMot.length ? 'O motorista marcou que o caminhão não tem: ' + naMot.join(', ') + '. Ao aprovar, fica salvo e some dos próximos checklists (e o que estava aberto desses itens é encerrado).' : 'Itens que este caminhão não tem: somem do checklist dele.' }), chips, add));
    }
    // ---- fotos: a gestão avalia (boa, meia boca, ruim); cada foto boa vale pontos ----
    corpo.append(decide ? this.galeriaAvaliar(c, aval, recalc, det, ia) : this.galeria(c, c.avaliacao, det));
    if (c.aprovacao === 'APROVADO' || c.aprovacao === 'REJEITADO') corpo.append(h('p', { class: 'hint', text: (c.aprovacao === 'APROVADO' ? 'Aprovado' : 'Devolvido') + ' por ' + c.aprovadoPor + (c.aprovadoEm ? ' em ' + String(c.aprovadoEm).slice(0, 16).split(' ').map((x, i) => i ? x : x.split('-').reverse().join('/')).join(' ') : '') + (c.obsAprov ? ' · ' + c.obsAprov : '') }), this.temRecado(c) ? h('p', { class: 'ck-leitura' + (c.recadoLidoEm ? ' lido' : ''), text: (c.recadoLidoEm ? '✓ ' : '💬 ') + 'Recado ' + this.leituraRecado(c) + (c.recadoLidoEm ? ' pelo motorista' : '') + '.' }) : '');
    if (decide) {
      const msg = h('div', { class: 'msg' }), mot = h('input', { type: 'text', id: 'ckMotivo', placeholder: 'Ex.: em "Outros", diga onde é o problema', maxlength: 200 });
      const ok = h('button', { class: 'btn', type: 'button', text: 'Aprovar e liberar pontos' }), no = h('button', { class: 'btn sec', type: 'button', text: 'Devolver' });
      const resumo = h('div', { class: 'pts-prev' }, h('span', { text: 'O motorista vai ganhar ' }), ptsEl, falsoEl, det.recorrente ? h('small', { text: ' · meia boca recorrente: fotos meia boca valem 0' }) : null); recalc();
      const enviar = async (decisao) => {
        const falta = decisao === 'aprovar' ? estados().find(e => e.falta && e.sit === 'pendente') : null;
        if (falta) { falta.par.classList.add('falta'); falta.par.scrollIntoView({ block: 'center', behavior: 'smooth' }); return mensagem(msg, 'Diga se "' + falta.item.replace(/^Outro:\s*/i, '') + '" é a mesma ocorrência que já está aberta ou se é outra.'); }
        mensagem(msg, ''); ok.disabled = no.disabled = true;
        const so = o => estado[o.id].length === 1 ? estado[o.id][0] : {}, juntar = {}, partes = {};
        // juntou com duas ou mais: vai uma parte para cada, e o servidor soma o relato em todas
        ocs.forEach(o => { const l = [].concat(...estado[o.id].map(e => { const j = e.sit === 'pendente' ? [].concat(e.juntar || []) : []; return (j.length ? j : ['']).map(v => ({ item: e.item, descricao: e.descricao, sit: e.sit, juntar: v })); }));
          if (l.length > 1) partes[o.id] = l; else if (l[0].juntar) juntar[o.id] = l[0].juntar; });
        if (decisao === 'devolver' && !mot.value.trim()) { ok.disabled = no.disabled = false; mot.focus(); return mensagem(msg, 'Explique o motivo para o motorista.'); }
        // some da tela na hora; a gravação segue por trás e, se der erro, o checklist volta como estava
        const dados = { id: c.id, decisao, motivo: mot.value, juntar, partes, resolvidas: ocs.filter(o => so(o).sit === 'resolvido').map(o => o.id), descartar: ocs.filter(o => so(o).sit === 'visto').map(o => o.id), naoAplica: Array.from(naSel), fotosAval: aval, itensAval: ia.itens, itensObs: ia.obs, limpeza: ia.limpeza }, antes = { aprovacao: c.aprovacao, aprovadoPor: c.aprovadoPor, obsAprov: c.obsAprov };
        Object.assign(c, { aprovacao: decisao === 'aprovar' ? 'APROVADO' : 'REJEITADO', aprovadoPor: (App.sessao && App.sessao.nome) || '', obsAprov: mot.value });
        const quem = (App.dados.checklists || []).find(x => x.id === c.id); if (quem && quem !== c) Object.assign(quem, { aprovacao: c.aprovacao, aprovadoPor: c.aprovadoPor, obsAprov: c.obsAprov });
        const redesenha = () => { if (!$('.overlay.show')) App.abrirAba(App.aba); };
        Atras.gravar(m, () => { redesenha(); toast(decisao === 'aprovar' ? 'Aprovando o checklist do ' + c.placa + '…' : 'Devolvendo o checklist do ' + c.placa + '…'); return API.chamar('decidirChecklist', dados, { mudo: true, manter: true }); }, r => {
          const at = (App.dados.checklists || []).find(x => x.id === c.id); [c, at].forEach(x => { if (x && r && r.calculo) x.pontos = r.calculo.total; });
          (App.dados.checklists || []).forEach(x => { if (x.placa === c.placa || x.motoristaId === c.motoristaId) delete this._dets[x.id]; });
          toast(decisao === 'aprovar' ? 'Checklist aprovado' + (r && r.pontos ? ' · +' + this.fmtPts(r.pontos) + ' pts para o motorista' : r && r.motivoZero ? '. Sem pontos: ' + r.motivoZero : '') : 'Checklist devolvido ao motorista'); App.recarregar(true);
        }, e => { const at = (App.dados.checklists || []).find(x => x.id === c.id); [c, at].forEach(x => { if (x) Object.assign(x, antes); }); ok.disabled = no.disabled = false; mensagem(msg, e.message); App.recarregar(true); });
      };
      ok.onclick = () => enviar('aprovar'); no.onclick = () => enviar('devolver');
      corpo.append(resumo, h('label', { class: 'hint', for: 'ckMotivo', text: 'Recado para o motorista (obrigatório se devolver)' }), mot, msg, h('div', { class: 'modal-actions' }, no, ok));
    }
  },
  /** Fotos para avaliar, em duas coisas: a FOTO (boa, meia, ruim: está nítida e certa?) e o ITEM que ela mostra (o motorista marcou Ok:
      está Ok mesmo?). Item Ok que não está vira pendência da oficina e o motorista perde pontos (Ok falso).
      No semanal, a limpeza do caminhão é avaliada pelas fotos da carroceria: Limpo, Regular ou Sujo. */
  galeriaAvaliar(c, aval, recalc, det, ia) {
    let f = null; try { f = JSON.parse(c.fotos || 'null'); } catch (e) { f = null; }
    if (!f) return h('div', { class: 'hint', text: 'Este checklist não tem fotos.' });
    ia = ia || { itens: {}, obs: {}, limpeza: 'limpo' };
    const th = (id, tam) => 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w' + tam, cfg = det.fotosCfg || {}, min = cfg.carroceriaMin || 4, itens = [];
    const st = {}; (det.itens || []).forEach(i => { st[i.item] = i.status; });
    (f.c || []).forEach((id, i) => itens.push({ id, leg: 'Carroceria ' + (i + 1) + (i >= min ? ' (extra)' : ''), grupo: 'c' }));
    Object.keys(f.p || {}).forEach(n => itens.push({ id: f.p[n], leg: n, item: n, grupo: 'p' })); if (f.k) itens.push({ id: f.k, leg: 'Cabine', item: cfg.cabineItem, grupo: 'p' });
    Object.keys(f.i || {}).forEach(n => itens.push({ id: f.i[n], leg: n, item: n, grupo: 'i' }));
    const visor = i => Visor.abrir(itens.map(y => ({ src: th(y.id, 1600), leg: y.leg })), i);
    const seg = (rot, ops, atual, aoMudar, cls) => { const sg = h('div', { class: 'aval-seg ' + (cls || ''), role: 'radiogroup', 'aria-label': rot });
      const pinta = v => $$('button', sg).forEach(b => { const on = b.dataset.v === v; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); });
      ops.forEach(([v, t]) => sg.append(h('button', { type: 'button', role: 'radio', dataset: { v }, text: t, onclick: () => { pinta(v); aoMudar(v); } }))); pinta(atual); return sg; };
    // o item que a foto mostra: o motorista marcou Ok → a gestão pode dizer que não está
    const itemCtl = (nome, aoMudar) => {
      const s0 = st[nome]; if (!s0 || s0 === 'na') return null;
      if (s0 !== 'ok') return h('div', { class: 'ck-it-st ' + s0, text: 'Item: motorista marcou ' + (s0 === 'bad' ? 'Ruim' : 'Atenção') });
      const box = h('div', { class: 'ck-it' }), det2 = h('div', { class: 'ck-it-det', hidden: true });
      const bt = h('button', { type: 'button', class: 'ck-falso', 'aria-pressed': 'false', text: '✕ Não está Ok' });
      const obs = h('input', { type: 'text', maxlength: 200, placeholder: 'O que você viu? (opcional)', 'aria-label': 'O que você viu em ' + nome, oninput: e => { ia.obs[nome] = e.target.value; } });
      const pinta = () => { const on = !!ia.itens[nome]; bt.setAttribute('aria-pressed', on ? 'true' : 'false'); bt.textContent = on ? '↩︎ Está Ok' : '✕ Não está Ok'; det2.hidden = !on; box.classList.toggle('on', on); if (aoMudar) aoMudar(on); };
      bt.onclick = () => { if (ia.itens[nome]) { delete ia.itens[nome]; delete ia.obs[nome]; obs.value = ''; } else ia.itens[nome] = 'warn'; pinta(); recalc(); };
      det2.append(seg('Como está ' + nome, [['warn', 'Atenção'], ['bad', 'Ruim']], 'warn', v => { ia.itens[nome] = v; recalc(); }, 'dois'), obs);
      box.append(h('div', { class: 'ck-it-l' }, h('span', { text: '✓ Ok pelo motorista' }), bt), det2); pinta(); return box;
    };
    const cartao = (x, i) => {
      const card = h('div', { class: 'ckf-aval' }), qual = seg('Foto ' + x.leg, [['boa', 'Boa'], ['meia', 'Meia'], ['ruim', 'Ruim']], aval[x.id] || 'boa', v => { if (v === 'boa') delete aval[x.id]; else aval[x.id] = v; card.dataset.g = v; recalc(); });
      card.dataset.g = aval[x.id] || 'boa';
      card.append(h('button', { class: 'ckf-gal', type: 'button', title: 'Ampliar: ' + x.leg, onclick: () => visor(i) }, h('img', { src: th(x.id, 320), alt: x.leg, loading: 'lazy', onerror: e => { const im = e.target; if (!im.dataset.tentou) { im.dataset.tentou = 1; im.src = 'https://lh3.googleusercontent.com/d/' + x.id + '=w320'; } } }), h('small', { text: x.leg })),
        h('div', { class: 'ck-av-rot', text: 'Foto' }), qual); const ctl = x.item ? itemCtl(x.item, on => card.classList.toggle('falso', on)) : null; if (ctl) card.append(ctl);
      return card;
    };
    const grade = grupo => { const g = h('div', { class: 'ckf-grid aval' }); itens.forEach((x, i) => { if (x.grupo === grupo) g.append(cartao(x, i)); }); return g.children.length ? g : null; };
    // limpeza do caminhão (semanal): pelas fotos da carroceria
    const lz = cfg.limpezaItem && st[cfg.limpezaItem] && st[cfg.limpezaItem] !== 'na' ? cfg.limpezaItem : '';
    const lzBox = lz ? h('div', { class: 'ck-limp' }, h('div', {}, h('b', { text: '🧽 Limpeza do caminhão (por fora e baú)' }),
      h('small', { text: 'O motorista marcou: ' + ({ ok: 'Ok', warn: 'Atenção', bad: 'Ruim' }[st[lz]] || '—') + '. Confira nas fotos da carroceria.' + (st[lz] === 'ok' ? ' Se estiver sujo, conta como Ok falso.' : '') })),
      seg('Limpeza do caminhão', [['limpo', 'Limpo'], ['regular', 'Regular'], ['sujo', 'Sujo']], ia.limpeza, v => { ia.limpeza = v; recalc(); }, 'limp')) : null;
    // itens Ok sem foto própria: dá para contestar também
    const semFoto = (det.itens || []).filter(i => i.status === 'ok' && !itens.some(x => x.item === i.item) && i.item !== lz && (det.qtds || []).indexOf(i.item) < 0).map(i => i.item);
    const extrasBox = h('div', { class: 'ck-it-extra' });
    const addSel = semFoto.length ? h('select', { class: 'na-add', 'aria-label': 'Item marcado Ok que não está', onchange: e => { const n = e.target.value; e.target.value = ''; if (!n || extrasBox.querySelector('[data-it="' + CSS.escape(n) + '"]')) return;
      ia.itens[n] = 'warn'; const lin = h('div', { class: 'ck-it-sf', dataset: { it: n } }, h('b', { text: n }), seg('Como está ' + n, [['warn', 'Atenção'], ['bad', 'Ruim']], 'warn', v => { ia.itens[n] = v; recalc(); }, 'dois'),
        h('input', { type: 'text', maxlength: 200, placeholder: 'O que você viu? (opcional)', oninput: ev => { ia.obs[n] = ev.target.value; } }), h('button', { type: 'button', class: 'ck-it-x', 'aria-label': 'Tirar ' + n, text: '×', onclick: () => { delete ia.itens[n]; delete ia.obs[n]; lin.remove(); recalc(); } }));
      extrasBox.append(lin); recalc(); } }, h('option', { value: '', text: '+ outro item marcado Ok que não está (sem foto)' }), semFoto.map(n => h('option', { value: n, text: n }))) : null;
    const tit = t => h('div', { class: 'sec-t', text: t });
    return h('div', { class: 'ckf-galeria' }, h('p', { class: 'hint ck-av-ajuda', text: 'Em cada foto: a FOTO está boa (nítida, mostrando o certo)? E o ITEM está mesmo Ok? Item Ok que não está vai para a oficina e o motorista perde pontos.' }),
      tit('Carroceria'), lzBox, grade('c'), grade('p') ? tit('Pneus e cabine') : null, grade('p'), grade('i') ? tit('Itens') : null, grade('i'), addSel, extrasBox);
  },
  /** Ocorrências: lista geral ou por caminhão, filtro por situação; Resolvido e Reabrir. */
  filtroOc: { placa: '', st: 'pendentes', origem: '' },
  /** Gestão: o mesmo histórico que o motorista vê, de um motorista escolhido (checklists, abastecimentos, manutenções, defeitos e pontos). */
  historicoDe(m) {
    const d = this.d(), id = String(m.id), meu = x => String(x.motoristaId) === id;
    const fonte = { checklists: (d.checklists || []).filter(meu), abastecimentos: (d.abastecimentos || []).filter(a => a.origem === 'motorista' && meu(a)),
      ocorrencias: (d.ocorrencias || []).filter(meu), manutMotorista: (d.manutMotorista || []).filter(meu), pontos: (d.pontos || []).filter(meu) };
    this.filtroHist = 'tudo';
    abrirModal('Histórico — ' + nomeBonito(m.nome), h('div', { class: 'hist-gestao' }, h('p', { class: 'hint', text: 'Tudo o que ' + primeiroNome(m.nome) + ' lançou nos últimos 6 meses.' }), this.historico(fonte)), { largo: true });
  },
  linhaCheckGestao(c, gestor) {
    const s = this.statusCheck(c);
    return h('div', { class: 'hist-lin click', onclick: () => this.abrirCheckGestao(c, gestor) }, h('div', {}, h('b', { text: (c.tipo === 'DIARIO' ? 'Diário' : 'Semanal') + ' · ' + c.placa }), h('small', { text: this.dia(c.data) + ' ' + (c.hora || '') + ' · ' + c.totalWarn + ' atenção · ' + c.totalBad + ' ruins' + (this.temRecado(c) ? ' · 💬 recado ' + this.leituraRecado(c) : '') })), h('span', { class: 'badge ' + s[1], text: s[0] }));
  },
  linhaAbastGestao(a) {
    const l = Number(a.litros) || 0, v = Number(a.valor) || 0, r = a._arla;
    return h('div', { class: 'hist-lin' }, h('div', {}, h('b', { text: a.placa + ' · ' + (a.produto || 'Diesel') + (r ? ' + Arla 32' : '') + ' · ' + this.nomeMot(a.motoristaId) }),
      h('small', { text: [this.dia(a.data) + (a.hora ? ' ' + String(a.hora).slice(0, 5) : ''), l ? l.toLocaleString('pt-BR') + ' L' : '', fmtMoeda(v), l && v ? fmtMoeda(v / l) + '/L' : '', this.txtArla(r), Number(a.km) > 0 ? Number(a.km).toLocaleString('pt-BR') + ' km' : ''].filter(Boolean).join(' · ') })),
      h('div', { class: 'ab-lin-dir' }, this.btNotaAbast(a.fotoNota ? a : (r || a)), ...this.selosAbast(a)));
  },
  linhaManutGestao(x, comNome = true) {
    const ST = { PENDENTE: ['⏳ aguardando aprovação', 'amber'], APROVADA: ['✅ aprovada', 'green'], RECUSADA: ['recusada', 'red'] }, st = ST[x.status] || [x.status, 'gray'];
    const gestor = ['master', 'admin'].indexOf(this.d().perfil) >= 0 && !App.sessao.chefe;
    const bt = (t, f) => h('button', { type: 'button', class: 'btn small secondary', text: t, onclick: e => { e.stopPropagation(); f(); } });
    return h('div', { class: 'hist-lin' }, h('div', {}, h('b', { text: x.placa + ' · ' + x.servico + (comNome ? ' · ' + (nomeBonito(x.motoristaNome) || this.nomeMot(x.motoristaId)) : '') }),
      h('small', { text: [this.dia(x.data), Number(x.km) > 0 ? Number(x.km).toLocaleString('pt-BR') + ' km' : '', Number(x.valor) > 0 ? fmtMoeda(Number(x.valor)) : '', nomeAlto(x.local), x.status !== 'PENDENTE' && x.decididoPor ? (x.status === 'APROVADA' ? 'aprovada' : 'recusada') + ' por ' + x.decididoPor : '', x.status === 'RECUSADA' && x.motivo ? 'Motivo: ' + x.motivo : ''].filter(Boolean).join(' · ') })),
      h('div', { class: 'hist-acoes' }, x.nota ? bt('🧾 Nota', () => verNota(x.nota, x.servico)) : null, x.garantia ? bt('🛡️ Garantia', () => verNota(x.garantia, x.servico, 'Garantia')) : null,
        x.status === 'PENDENTE' && gestor ? h('button', { type: 'button', class: 'btn small', text: 'Conferir', onclick: e => { e.stopPropagation(); $$('.overlay.show').forEach(o => o.remove()); abrirAprovarManut(x.id); } }) : null,
        h('span', { class: 'badge ' + st[1], text: st[0] })));
  },
  filtroLanc: { abast: { placa: '', st: 'todos', mot: '' }, manut: { placa: '', st: 'pendentes', mot: '' } },
  /** Gestão: abastecimentos e manutenções lançados pelos motoristas, separados por caminhão e situação (igual à tela de Ocorrências). */
  gestaoLanc(tipo) {
    const d = this.d(), f = this.filtroLanc[tipo], ab = tipo === 'abast', aba = ab ? 'fleet-abast' : 'fleet-manut', refaz = () => App.abrirAba(aba);
    const todas = (ab ? (d.abastecimentos || []).filter(a => a.origem === 'motorista') : (d.manutMotorista || []).slice())
      .sort((a, b) => (String(b.data).slice(0, 10) + String(b.criadoEm)).localeCompare(String(a.data).slice(0, 10) + String(a.criadoEm)));
    const ST = ab ? { todos: ['Todos', () => true], aguardando: ['Aguardando fatura', a => a.status === 'provisorio'], conferidos: ['Conferidos', a => a.status === 'conferido'], semfatura: ['Sem fatura', a => a.status === 'expirado'] }
      : { pendentes: ['Pendentes', x => x.status === 'PENDENTE'], aprovadas: ['Aprovadas', x => x.status === 'APROVADA'], recusadas: ['Recusadas', x => x.status === 'RECUSADA'], todas: ['Todas', () => true] };
    if (!ST[f.st]) f.st = Object.keys(ST)[0];
    const atencao = x => ab ? x.status === 'provisorio' : x.status === 'PENDENTE';
    const placas = Array.from(new Set(todas.map(x => x.placa))).sort(), n = p => todas.filter(x => (!p || x.placa === p) && atencao(x)).length;
    const chip = (rot, ativo, k, clique) => h('button', { class: 'chip' + (ativo ? ' active' : ''), type: 'button', onclick: clique }, rot, k ? h('span', { class: 'n', text: String(k) }) : null);
    const chipsPl = h('div', { class: 'chips oc-chips' }, chip('Geral', !f.placa, n(''), () => { f.placa = ''; refaz(); }), ...placas.map(p => chip(p, f.placa === p, n(p), () => { f.placa = p; refaz(); })));
    const chipsSt = h('div', { class: 'oc-st' }, ...Object.keys(ST).map(k => h('button', { type: 'button', class: 'oc-op' + (f.st === k ? ' on' : ''), text: ST[k][0], onclick: () => { f.st = k; refaz(); } })));
    const mids = Array.from(new Set(todas.map(x => String(x.motoristaId)))).filter(Boolean).map(id => ({ id, nome: this.nomeMot(id) !== '-' ? this.nomeMot(id) : nomeBonito((todas.find(x => String(x.motoristaId) === id) || {}).motoristaNome || id) })).sort((a, b) => a.nome.localeCompare(b.nome));
    const selMot = h('select', { class: 'lanc-mot', 'aria-label': 'Motorista', onchange: e => { f.mot = e.target.value; refaz(); } }, h('option', { value: '', text: 'Todos os motoristas' }), mids.map(m => h('option', { value: m.id, text: m.nome, selected: f.mot === m.id ? true : null })));
    const l0 = todas.filter(x => (!f.placa || x.placa === f.placa) && (!f.mot || String(x.motoristaId) === f.mot) && ST[f.st][1](x)), l = ab ? this.juntarArla(l0) : l0;
    const tot = l0.reduce((t, a) => t + (Number(a.valor) || 0), 0), lit = ab ? l0.filter(a => !/arla/i.test(a.produto || '')).reduce((t, a) => t + (Number(a.litros) || 0), 0) : 0;
    const cx = h('div', { class: 'card' }, h('h2', { text: (ab ? 'Abastecimentos dos motoristas' : 'Manutenções dos motoristas') + (f.placa ? ' · ' + f.placa : '') }), chipsPl, h('div', { class: 'lanc-barra' }, chipsSt, selMot),
      l.length ? h('p', { class: 'hint lanc-tot', text: l.length + (l.length > 1 ? ' lançamentos' : ' lançamento') + (ab ? ' · ' + lit.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' L de diesel' : '') + (tot ? ' · ' + fmtMoeda(tot) : '') }) : null);
    if (!l.length) cx.append(h('div', { class: 'empty', text: ab ? 'Nenhum abastecimento com esse filtro.' : (f.st === 'pendentes' ? 'Nenhuma manutenção aguardando aprovação. ✅' : 'Nada com esse filtro.') }));
    l.slice(0, 200).forEach(x => cx.append(ab ? this.linhaAbastGestao(x) : this.linhaManutGestao(x)));
    if (l.length > 200) cx.append(h('p', { class: 'hint', text: 'Mostrando os 200 mais recentes. Use os filtros para achar os outros.' }));
    return cx;
  },
  /** Ocorrências do checklist e defeitos relatados. Com origemFixa = 'relato': a aba "Defeitos relatados" (só o que o motorista relatou pela tela dele). */
  gestaoOcorrencias(origemFixa) {
    const soRelato = origemFixa === 'relato', aba = soRelato ? 'fleet-defeitos' : 'ocorrencias';
    const todas = (this.d().ocorrencias || []).filter(o => !soRelato || o.origem === 'relato').slice().sort((a, b) => String(b.dataAbertura).localeCompare(String(a.dataAbertura)));
    if (soRelato && !this.filtroDef) this.filtroDef = { placa: '', st: 'pendentes', origem: '' };
    const f = soRelato ? this.filtroDef : this.filtroOc, ST = { pendentes: o => o.status === 'ABERTA' || o.status === 'EM_ANDAMENTO', aguardando: o => o.status === 'AGUARDANDO', resolvidas: o => o.status === 'RESOLVIDA' || o.status === 'DESCARTADA', todas: () => true };
    const pode = ['master', 'admin', 'mecanico'].indexOf(this.d().perfil) >= 0, raiz = h('div');
    const refaz = () => App.abrirAba(aba);
    // caminhões: geral + um chip por placa (com quantas pendentes)
    const placas = Array.from(new Set(todas.map(o => o.placa))).sort(), pend = p => todas.filter(o => o.placa === p && (o.status === 'ABERTA' || o.status === 'EM_ANDAMENTO')).length;
    const chip = (rot, ativo, n, clique) => h('button', { class: 'chip' + (ativo ? ' active' : ''), type: 'button', onclick: clique }, rot, n ? h('span', { class: 'n', text: String(n) }) : null);
    const chipsPl = h('div', { class: 'chips oc-chips' }, chip('Geral', !f.placa, todas.filter(o => o.status === 'ABERTA' || o.status === 'EM_ANDAMENTO').length, () => { f.placa = ''; refaz(); }), ...placas.map(p => chip(p, f.placa === p, pend(p), () => { f.placa = p; refaz(); })));
    const nAg = todas.filter(o => o.status === 'AGUARDANDO').length;
    const chipsSt = h('div', { class: 'oc-st' }, ...[['pendentes', 'Pendentes'], ['aguardando', 'Aguardando aprovação'], ['resolvidas', 'Resolvidas'], ['todas', 'Todas']].filter(([k]) => k !== 'aguardando' || nAg)
      .map(([k, t]) => h('button', { type: 'button', class: 'oc-op' + (f.st === k ? ' on' : ''), text: t, onclick: () => { f.st = k; refaz(); } })));
    const selOrig = h('select', { class: 'lanc-mot', 'aria-label': 'De onde veio', onchange: e => { f.origem = e.target.value; refaz(); } }, [['', 'Checklist e defeitos relatados'], ['checklist', 'Só do checklist'], ['relato', 'Só defeitos relatados']].map(([v, t]) => h('option', { value: v, text: t, selected: (f.origem || '') === v ? true : null })));
    const l = todas.filter(o => (!f.placa || o.placa === f.placa) && ST[f.st](o) && (!f.origem || (f.origem === 'relato' ? o.origem === 'relato' : o.origem !== 'relato'))).slice(0, 150);
    const cx = h('div', { class: 'card' }, h('h2', { text: (soRelato ? 'Defeitos relatados' : 'Ocorrências') + (f.placa ? ' · ' + f.placa : '') }),
      pode && !App.sessao.chefe ? h('div', { class: 'ld-barra' }, h('button', { class: 'btn', type: 'button', text: '⚠️ Lançar defeito', onclick: () => this.lancarDefeitos({ placa: f.placa, aoSalvar: refaz }) })) : null,
      soRelato ? h('p', { class: 'hint', text: 'Defeitos mandados pelos motoristas ou lançados pela gestão, fora do checklist. Também aparece no Painel e em Ocorrências.' }) : null, chipsPl, h('div', { class: 'lanc-barra' }, chipsSt, soRelato ? null : selOrig));
    if (!l.length) cx.append(h('div', { class: 'empty', text: f.st === 'pendentes' ? (soRelato ? 'Nenhum defeito relatado pendente' : 'Nenhuma ocorrência pendente') + (f.placa ? ' neste caminhão' : '') + '. ✅' : 'Nada por aqui.' }));
    const acao = async (nome, o, ok) => { try { await API.chamar(nome, { id: o.id }); toast(ok); App.recarregar(true); } catch (e) { toast(e.message, true); } };
    l.forEach(o => {
      const st = String(o.status).toUpperCase(), btn = !pode ? null : st === 'ABERTA' || st === 'EM_ANDAMENTO' ? h('button', { class: 'btn small', type: 'button', text: 'Resolvido', onclick: () => abrirResolverOcorrencia(o, () => App.recarregar(true)) })
        : (st === 'RESOLVIDA' || st === 'DESCARTADA') ? h('button', { class: 'btn small secondary', type: 'button', text: 'Reabrir', onclick: () => acao('reabrirOcorrencia', o, 'Reaberta: voltou para pendente no GF.') }) : null;
      const gest = ['master', 'admin'].indexOf(this.d().perfil) >= 0 && !App.sessao.chefe && st !== 'AGUARDANDO';
      const apaga = gest ? h('button', { class: 'btn small secondary oc-apagar', type: 'button', title: 'Apagar ocorrência', 'aria-label': 'Apagar ocorrência', text: '🗑', onclick: () => apagarOcorrenciaGF(o.id, o) }) : null;
      cx.append(this.linhaOc(o, btn || apaga ? h('div', { class: 'oc-bts' }, apaga, btn) : null, !f.placa));
    });
    raiz.append(cx); return raiz;
  },

};
