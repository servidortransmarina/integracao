/* ================= ORDENS DE SERVIÇO (OS) =================
   Uma OS por caminhão. Status: ABERTA → EM_ATENDIMENTO → (AGUARDANDO_PECA ↔ EM_ATENDIMENTO) → CONCLUIDA · CANCELADA.
   Prazo (SLA) em horas corridas a partir da abertura; aguardando peça pausa o prazo da oficina e corre o de Compras.
   O servidor (OS.gs) é quem grava e quem avisa os atrasos; aqui só mostramos e chamamos as ações. */
const OS_SLA_PADRAO = { P1: { tri: 30, interna: 240, terceira: 1440 }, P2: { tri: 120, interna: 1440, terceira: 2880 }, P3: { tri: 1440, interna: 10080, terceira: 14400 }, P4: { tri: 2880, interna: 43200, terceira: null } };
const OS_ST = { ABERTA: ['Aberta', 'aberta'], EM_ATENDIMENTO: ['Na oficina', 'oficina'], AGUARDANDO_PECA: ['Pendente', 'peca'], CONCLUIDA: ['Concluída', 'feita'], CANCELADA: ['Cancelada', 'cancelada'] };
let osFiltro = 'abertas';

function osSla() { return (App.dados && App.dados.osSla) || OS_SLA_PADRAO; }
function osLista() { return ((App.dados && App.dados.os) || []); }
function osItensDe(o) { return Array.isArray(o.itens) ? o.itens : parseJsonSeguro(o.itens, []); }
function msDe(dh) { const t = String(dh || ''); if (!t) return 0; const d = new Date(t.replace(' ', 'T') + (t.length <= 10 ? 'T12:00:00' : '') + '-03:00'); return isNaN(d) ? 0 : d.getTime(); }
function tempoTxt(min) {
  min = Math.round(Math.abs(min)); if (min < 60) return min + ' min';
  const h = Math.floor(min / 60), m = min % 60; if (h < 48) return h + 'h' + (m ? String(m).padStart(2, '0') : ''); return Math.round(h / 24) + ' dias';
}
/** Prazos da OS: triagem (até alguém classificar) e oficina (descontando o tempo aguardando peça). */
function osPrazos(o, agora) {
  agora = agora || Date.now();
  const sla = osSla()[normCrit(o.criticidade)] || osSla().P3, ini = msDe(o.abertaEm), fim = o.concluidaEm ? msDe(o.concluidaEm) : agora;
  const pausaAtual = o.pecaDesde ? Math.max(0, (agora - msDe(o.pecaDesde)) / 60000) : 0, pausa = (Number(o.pausaMin) || 0) + pausaAtual;
  const usado = Math.max(0, (fim - ini) / 60000 - pausa), prazo = sla[o.oficina === 'terceira' ? 'terceira' : 'interna'];
  const triado = !!o.triadaEm, triUsado = ((triado ? msDe(o.triadaEm) : agora) - ini) / 60000;
  return { prazo, usado, resta: prazo == null ? null : prazo - usado, pct: prazo ? Math.min(100, usado / prazo * 100) : 0, pausado: !!o.pecaDesde, compras: (Number(o.compraMin) || 0) + pausaAtual,
    triado, triPrazo: sla.tri, triResta: sla.tri - triUsado };
}
/** Contador da aba: OS com prazo estourado ou sem triagem no prazo. */
function contarOSAtencao() {
  try { return osAbertas().filter(o => { const p = osPrazos(o); return (!p.triado && p.triResta < 0) || (p.resta != null && p.resta < 0 && !p.pausado && normCrit(o.criticidade) !== 'P4'); }).length; } catch (e) { return 0; }
}
function osPeso(o) { return (CRITS[normCrit(o.criticidade)] || CRITS.P3).n; }

let osBusca = '', osColMob = 'aberta';      // no celular as 3 colunas viram abas (uma de cada vez)
/** Quadro único da oficina (a antiga aba Alertas entrou aqui):
    • Atrasados e abertas — OS abertas, ocorrências, serviços atrasados e o que os motoristas lançaram para aprovar
    • Em andamento        — OS na oficina, ocorrências e serviços em andamento
    • Pendente            — OS pendentes (peça, instalação…: o prazo pausa) e os serviços agendados / a vencer
    "Concluídas" mostra as OS fechadas e todo o histórico resolvido. */
function renderOS() {
  const box = document.getElementById('osPainel'); if (!box) return;
  const termo = osBusca.trim().toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const bateOS = o => !termo || (o.placa + ' ' + o.numero + ' ' + osItensDe(o).map(i => i.nome + ' ' + (i.pend || '')).join(' ') + ' ' + (o.pecaMotivo || '') + ' ' + (o.peca || '')).toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(termo);
  const todas = osLista().filter(bateOS), abertas = todas.filter(o => ['ABERTA', 'EM_ATENDIMENTO', 'AGUARDANDO_PECA'].includes(o.status));
  const fechadas = todas.filter(o => !abertas.includes(o)).sort((a, b) => String(b.concluidaEm).localeCompare(String(a.concluidaEm)));
  const q = typeof quadroAlertas === 'function' ? quadroAlertas(termo) : { aprovar: [], ocs: [], ocsAnd: [], ocsPend: [], atrasados: [], pendentes: [], andamento: [], resolvidos: [], ocsRes: [] };
  const ordOS = st => abertas.filter(o => o.status === st).sort((a, b) => (osPeso(a) - osPeso(b)) || String(a.abertaEm).localeCompare(String(b.abertaEm))).map(cartaoOS);
  const sub = (k, tit, l) => l.length ? `<div class="os-bloco os-b-${k}"><div class="os-sub">${tit} <b>${l.length}</b></div>${l.join('')}</div>` : '';
  const chip = (k, t, n) => `<button type="button" class="os-fchip${osFiltro === k ? ' on' : ''}" onclick="osFiltro='${k}';renderOS()">${t}${n != null ? ` <b>${n}</b>` : ''}</button>`;
  const c1 = [ordOS('ABERTA'), q.aprovar, q.ocs, q.atrasados], c2 = [ordOS('EM_ATENDIMENTO'), q.ocsAnd, q.andamento], c3 = [ordOS('AGUARDANDO_PECA'), q.ocsPend, q.pendentes];
  const n = l => l.reduce((t, x) => t + x.length, 0), nAbertas = n(c1) + n(c2) + n(c3), nFechadas = fechadas.length + q.resolvidos.length + q.ocsRes.length;
  let corpo = '';
  if (osFiltro === 'abertas') {
    const col = (cls, tit, partes, html) => `<div class="os-col os-col-${cls}${osColMob === cls ? ' on' : ''}"><div class="os-col-tit">${tit} <span>${n(partes)}</span></div>${html || '<p class="os-vazio">—</p>'}</div>`;
    const aba = (cls, tit, partes) => `<button type="button" class="os-mtab${osColMob === cls ? ' on' : ''}" onclick="osColMob='${cls}';renderOS()">${tit} <b>${n(partes)}</b></button>`;
    corpo = `<div class="os-mtabs">${aba('aberta', '🔴 Atrasados', c1)}${aba('oficina', '🔧 Andamento', c2)}${aba('peca', '⏸️ Pendente', c3)}</div><div class="os-board">${col('aberta', '🔴 Atrasados e abertas', c1, sub('osab', '🧾 OS abertas', c1[0]) + sub('aprovar', '📝 Para aprovar (lançadas pelos motoristas)', c1[1]) + sub('ocs', '📣 Ocorrências', c1[2]) + sub('atrasados', '⏰ Serviços atrasados', c1[3]))}`
      + `${col('oficina', '🔧 Em andamento', c2, sub('osof', '🧾 OS na oficina', c2[0]) + sub('ocsand', '📣 Ocorrências', c2[1]) + sub('andamento', '🛠️ Serviços', c2[2]))}`
      + `${col('peca', '⏸️ Pendente', c3, sub('ospend', '🧾 OS pendentes', c3[0]) + sub('ocspend', '📣 Ocorrências', c3[1]) + sub('agend', '🗓️ Agendados e a vencer', c3[2]))}</div>`;
  } else {
    const hist = typeof htmlResolvidos === 'function' ? htmlResolvidos(q.resolvidos, q.ocsRes) : '';
    corpo = (fechadas.length ? `<div class="os-sub">🧾 Ordens de serviço <b>${fechadas.length}</b></div><div class="os-fechadas">${fechadas.map(cartaoOS).join('')}</div>` : '')
      + (hist ? `<div class="os-sub">🟢 Resolvidos (histórico) <b>${q.resolvidos.length + q.ocsRes.length}</b></div><div class="os-resolvidos">${hist}</div>` : '')
      || '<p class="empty">Nada concluído ainda. As OS finalizadas aparecem aqui por 60 dias.</p>';
  }
  const foco = document.activeElement && document.activeElement.id === 'osBusca' ? document.activeElement.selectionStart : null;
  box.innerHTML = `<div class="card os-topo"><div class="os-topo-l"><h2>Ordens de serviço</h2><p class="hint">Prazo em horas corridas desde a abertura. P1 ${tempoTxt(osSla().P1.interna)} · P2 ${tempoTxt(osSla().P2.interna)} · P3 ${tempoTxt(osSla().P3.interna)} · P4 até 30 dias (oficina interna). Pendente pausa o prazo.</p></div>
    <div class="os-topo-r">${chip('abertas', 'No quadro', nAbertas)}${chip('fechadas', 'Concluídas', nFechadas)}<button class="btn" type="button" onclick="imprimirRelatorioMecanico()">＋ Nova OS</button></div>
    <input type="search" id="osBusca" class="os-busca" placeholder="🔎 Filtrar por placa, serviço ou OS…" autocomplete="off" value="${escAttr(osBusca)}"></div>${corpo}`;
  const b = document.getElementById('osBusca');
  b.oninput = () => { osBusca = b.value; clearTimeout(renderOS._t); renderOS._t = setTimeout(renderOS, 200); };
  if (foco !== null) { b.focus(); try { b.setSelectionRange(foco, foco); } catch (e) {} }
}

/** Ocorrência dentro da OS: o que o motorista relatou (o cartão dela não aparece mais repetido embaixo). */
function osOcRelato(i) {
  if (i.ref !== 'oc') return ''; const x = (App.dados.ocorrencias || []).find(q => String(q.id) === String(i.id)); if (!x) return '';
  return `<div class="os-relato">${seloRepeticao(x)}${x.descricao ? escHtml(x.descricao) + ' · ' : ''}${fmtData(String(x.dataAbertura || '').slice(0, 10))}</div>`;
}
/** Observação do que já foi resolvido (OS, serviço ou ocorrência). */
function obsFeito(t, rot) { t = String(t || '').trim(); return t && t !== '-' ? `<div class="os-obs">📝 ${rot ? `<b>${rot}</b> ` : ''}${escHtml(t)}</div>` : ''; }
function cartaoOS(o) {
  const c = normCrit(o.criticidade) || 'P3', cr = CRITS[c], p = osPrazos(o), aberta = ['ABERTA', 'EM_ATENDIMENTO', 'AGUARDANDO_PECA'].includes(o.status), itens = osItensDe(o);
  let prazo = '';
  if (aberta) {
    if (p.prazo == null) prazo = `<div class="os-prazo ok">Sem prazo rígido · fazer na próxima parada</div>`;
    else { const atr = p.resta < 0, perto = !atr && p.pct >= 75;
      prazo = `<div class="os-prazo ${atr ? 'atrasada' : perto ? 'perto' : 'ok'}"><div class="os-sla-barra"><i style="width:${p.pct.toFixed(0)}%"></i></div>
        <span>${p.pausado ? '⏸️ Prazo pausado (pendente há ' + tempoTxt(p.compras) + ') · ' : ''}${atr ? '⏰ Atrasada ' + tempoTxt(-p.resta) : 'Faltam ' + tempoTxt(p.resta)} · prazo ${tempoTxt(p.prazo)} (${o.oficina === 'terceira' ? 'terceira' : 'interna'})</span></div>`; }
    if (!p.triado) prazo += `<div class="os-tri ${p.triResta < 0 ? 'atrasada' : ''}">⏱️ Triagem: ${p.triResta < 0 ? 'atrasada ' + tempoTxt(-p.triResta) : 'classificar em até ' + tempoTxt(p.triResta)} — confira o tipo e a criticidade</div>`;
  } else prazo = `<div class="os-prazo fim">${o.status === 'CONCLUIDA' ? '✅ Concluída' : '✖️ Cancelada'} em ${fmtQuando(o.concluidaEm)}${o.concluidaPor ? ' por ' + escHtml(o.concluidaPor) : ''} · ${tempoTxt(p.usado)} de oficina${Number(o.compraMin) > 0 ? ' · ' + tempoTxt(o.compraMin) + ' aguardando peça' : ''}${o.status === 'CONCLUIDA' && Number(o.valor) > 0 ? ' · ' + fmtMoeda(Number(o.valor)) : ''}${o.motivo ? ' — ' + escHtml(o.motivo) : ''}</div>`;
  const op = aberta && c !== 'P4' ? backlogP4(o.placa) : [];
  const gest = GF.perfil() !== 'mecanico', id = escAttr(o.id), b = (t, f, cls) => `<button type="button" class="btn small ${cls || ''}" onclick="${f}('${id}')">${t}</button>`;
  let acoes = '';
  const comPecas = osPecasDe(o).length > 0;
  if (o.status === 'ABERTA') acoes = b('Classificar', 'osClassificar', 'secondary') + b('🔧 Entrou na oficina', 'osIniciar') + b('⏸️ Pendente', 'osPendente', 'secondary');
  else if (o.status === 'EM_ATENDIMENTO') acoes = b('🛒 Aguardando peça', 'osPeca', 'secondary') + b('⏸️ Outra pendência', 'osPendente', 'secondary') + b('✅ Concluir', 'osConcluir');
  else if (o.status === 'AGUARDANDO_PECA') acoes = (comPecas ? b('✏️ Editar peças', 'osEditarPeca', 'secondary') + b('📦 Peça chegou', 'osPecaChegou', 'secondary')
    : b('✏️ Motivo', 'osPendente', 'secondary') + b('▶️ Retomar', 'osRetomar', 'secondary')) + b('✅ Concluir', 'osConcluir');
  if (aberta && o.status !== 'ABERTA') acoes = b('Classificar', 'osClassificar', 'secondary') + acoes;
  if (aberta && itens.length === 1 && itens[0].ref === 'oc') acoes += `<button type="button" class="btn small secondary" title="O mesmo problema em outros caminhões" onclick="copiarOcorrenciaGF('${escAttr(itens[0].id)}')">📋 Copiar</button>`;
  acoes += b('🖨️', 'osImprimirUma', 'secondary os-imp') + (aberta && gest ? b('Cancelar', 'osCancelar', 'secondary os-canc') : '');
  return `<div class="os-card ${cr.cls}${aberta ? '' : ' fechada'}">
    <div class="os-card-top"><span class="os-num">${escHtml(o.numero || '')}</span>${placaClicavel(o.placa)}<span class="crit-chip ${cr.cls}">${cr.ic} ${c}</span>${tagClasse(normClasse(o.tipo) || 'CORR-PL')}${o.status !== 'CONCLUIDA' && o.status !== 'CANCELADA' ? '' : ''}</div>
    <ul class="os-itens">${itens.map(i => `<li>${escHtml(i.nome)}${i.crit && i.crit !== c ? ` <small>(${escHtml(i.crit)})</small>` : ''}${aberta ? osOcRelato(i) : ''}${o.status === 'AGUARDANDO_PECA' && i.pend ? `<div class="os-peca-mot">⏸️ ${escHtml(i.pend)}</div>` : ''}</li>`).join('')}</ul>
    ${o.status === 'AGUARDANDO_PECA' ? osPecaHtml(o) : ''}
    ${op.length ? `<div class="oport-faixa mini">♻️ Aproveite a parada: ${op.length} item(ns) P4 deste caminhão. <button type="button" class="btn-link" onclick="osAdicionarP4('${id}')">Incluir nesta OS</button></div>` : ''}
    ${aberta ? '' : obsFeito(o.servicoFeito) + obsFeito(o.obs, 'Na abertura:')}${prazo}
    <div class="os-meta">Aberta ${fmtQuando(o.abertaEm)}${o.abertaPor ? ' por ' + escHtml(o.abertaPor) : ''}${o.prestador ? ' · ' + escHtml(o.prestador) : ''}${o.agendadaPara ? ' · agendada para ' + fmtData(String(o.agendadaPara).slice(0, 10)) : ''}</div>
    <div class="os-acoes">${acoes}</div></div>`;
}

/* ---------- ações (servidor grava; aqui atualizamos a lista com o que voltou) ---------- */
function osAtual(id) { return osLista().find(o => o.id === id); }
async function osAcao(id, dados, msg) {
  try {
    const r = await apiPost('atualizarOS', Object.assign({ id }, dados));
    const l = osLista(), i = l.findIndex(o => o.id === id); if (r && r.os && i >= 0) l[i] = r.os;
    toast(msg + (r && r.liberou ? ' Caminhão liberado.' : '')); renderTelaAtual();
    if (dados.acao === 'concluir' || dados.acao === 'cancelar' || (r && r.liberou) || dados.criticidade) App.recarregar(true);
    return true;
  } catch (e) { toast(e.message, true); return false; }
}
function osClassificar(id) {
  const o = osAtual(id); if (!o) return;
  const sel = (op, v) => { const s = h('select', {}, ...Object.keys(op).map(k => h('option', { value: k, text: op[k] }))); s.value = v; return s; };
  const tipo = sel(CLASSES, normClasse(o.tipo) || 'CORR-PL'), crit = sel(Object.fromEntries(Object.keys(CRITS).map(k => [k, CRITS[k].ic + ' ' + CRITS[k].t])), normCrit(o.criticidade) || 'P3');
  const ofi = sel({ interna: 'Oficina interna', terceira: 'Oficina terceira' }, o.oficina || 'interna'), prest = h('input', { type: 'text', maxlength: 80, value: o.prestador || '', placeholder: 'Nome da oficina de fora (se for terceira)' });
  const ag = h('input', { type: 'date', value: o.agendadaPara ? String(o.agendadaPara).slice(0, 10) : '' });
  const campo = (t, el) => h('div', { class: 'field' }, h('label', { text: t }), el), salvar = h('button', { class: 'btn', type: 'button', text: 'Salvar' });
  const m = abrirModal('Classificar ' + o.numero + ' · ' + o.placa, h('div', {}, h('div', { class: 'row' }, campo('Criticidade', crit), campo('Tipo de manutenção', tipo)), h('div', { class: 'row' }, campo('Onde', ofi), campo('Agendada para (P3)', ag)), campo('Oficina terceira', prest),
    h('p', { class: 'hint', text: 'P1 bloqueia o caminhão (proibido escalar). P2: operação restrita. Prazos contam da abertura da OS.' }), h('div', { class: 'modal-actions' }, salvar)));
  salvar.onclick = async () => { salvar.disabled = true; if (await osAcao(id, { acao: 'triar', tipo: tipo.value, criticidade: crit.value, oficina: ofi.value, prestador: prest.value.trim(), agendadaPara: ag.value }, 'OS classificada.')) m.fechar(); else salvar.disabled = false; };
}
function osIniciar(id) {
  const o = osAtual(id); if (!o) return;
  const ofi = h('select', {}, h('option', { value: 'interna', text: 'Oficina interna (nossa)' }), h('option', { value: 'terceira', text: 'Oficina terceira (de fora)' })); ofi.value = o.oficina || 'interna';
  const prest = h('input', { type: 'text', maxlength: 80, value: o.prestador || '', placeholder: 'Ex.: Retífica Sul' }), ok = h('button', { class: 'btn', type: 'button', text: 'Confirmar entrada' });
  const m = abrirModal('Caminhão entrou na oficina · ' + o.placa, h('div', {}, h('div', { class: 'field' }, h('label', { text: 'Onde' }), ofi), h('div', { class: 'field' }, h('label', { text: 'Oficina terceira (se for de fora)' }), prest), h('div', { class: 'modal-actions' }, ok)));
  ok.onclick = async () => { ok.disabled = true; if (await osAcao(id, { acao: 'iniciar', oficina: ofi.value, prestador: prest.value.trim() }, 'Em atendimento.')) m.fechar(); else ok.disabled = false; };
}
/** Peças em espera (lista) e o motivo, no cartão da OS. */
function osPecasDe(o) { const l = parseJsonSeguro(o.pecasEspera, []); return l.length ? l : (o.peca ? [{ nome: o.peca, qtd: 1 }] : []); }
function osPecaHtml(o) {
  const l = osPecasDe(o); if (!l.length) return o.pecaMotivo ? `<div class="os-peca">⏸️ <b>Pendente:</b> ${escHtml(o.pecaMotivo)}</div>` : '';
  const nome = p => escHtml(p.nome) + (Number(p.qtd) !== 1 ? ' ×' + escHtml(String(p.qtd).replace('.', ',')) : '');
  const mot = p => p.motivo || o.pecaMotivo || '', ms = l.map(mot), umSo = ms.every(m => m === ms[0]);
  // um motivo para todas: uma linha só; motivos diferentes: cada peça com o seu
  if (umSo) return `<div class="os-peca">🛒 <b>Aguardando:</b> ${l.map(nome).join(' · ')}${ms[0] ? `<div class="os-peca-mot">Motivo: ${escHtml(ms[0])}</div>` : ''}</div>`;
  return `<div class="os-peca">🛒 <b>Aguardando:</b><ul class="os-peca-l">${l.map(p => `<li>${nome(p)}${mot(p) ? ` <span class="os-peca-mot">— ${escHtml(mot(p))}</span>` : ''}</li>`).join('')}</ul></div>`;
}
const OS_MOTIVOS_PECA = ['Não tem no estoque', 'Encomendada no fornecedor (aguardando entrega)', 'Aguardando orçamento / aprovação da compra', 'Peça em garantia (aguardando troca)', 'Peça errada, aguardando a certa'];
/** Campos de "aguardando peça": uma linha por peça, com quantidade e a justificativa DESSA peça (cada uma pode esperar por um motivo).
    ler() devolve as peças, ou null se faltar algo (a mensagem aparece em msg). */
function osPecasCampos(iniciais, motivoGeral, msg) {
  const tem = typeof Almox !== 'undefined', mk = a => tem ? Almox.txt(a) : h('input', Object.assign({ type: 'text', autocomplete: 'off' }, a));
  const linhas = h('div', { class: 'osp-linhas' }), rows = [];
  const partes = m => { m = m || ''; const base = OS_MOTIVOS_PECA.find(x => m === x || m.indexOf(x + ' — ') === 0) || (m ? 'Outro' : ''); return { base, det: base === 'Outro' ? m : (base && m.length > base.length ? m.slice(base.length + 3) : '') }; };
  const nova = (p, foco) => {
    p = p || {}; const nome = mk({ maxlength: 80, placeholder: 'Ex.: Lona de freio traseira', value: p.nome || '', 'aria-label': 'Peça' }), qtd = mk({ inputmode: 'decimal', placeholder: '1', value: p.qtd && Number(p.qtd) !== 1 ? String(p.qtd).replace('.', ',') : '', 'aria-label': 'Quantidade' });
    const info = h('small', { class: 'osp-info' }), x = h('button', { type: 'button', class: 'ax-x', 'aria-label': 'Tirar esta peça', text: '✕' });
    // peça nova já vem com o motivo da anterior (quase sempre é o mesmo); dá para trocar
    const ant = rows.length ? rows[rows.length - 1] : null, m0 = partes(p.motivo !== undefined ? p.motivo : (p.nome ? motivoGeral : ant ? ant.motivo() : ''));
    const motSel = h('select', { 'aria-label': 'Por que está esperando esta peça' }, h('option', { value: '', text: 'Por que está esperando?' }), OS_MOTIVOS_PECA.concat(['Outro']).map(m => h('option', { value: m, text: m })));
    const det = mk({ maxlength: 120, placeholder: 'Detalhe (ex.: previsão sexta, fornecedor X)', 'aria-label': 'Detalhe do motivo' });
    motSel.value = m0.base; det.value = m0.det;
    const r = { nome, qtd, motSel, det, motivo: () => motSel.value === 'Outro' ? det.value.trim() : motSel.value ? motSel.value + (det.value.trim() ? ' — ' + det.value.trim() : '') : '' }; rows.push(r);
    motSel.onchange = () => { mensagem(msg, ''); el.classList.remove('falta'); if (motSel.value === 'Outro') det.focus(); };
    const pinta = () => { const pc = tem ? Almox.porNome(nome.value) : null, q = parseNumeroBR(qtd.value) || 1; info.textContent = pc ? (Almox.qtd(pc) >= q ? '✓ Tem ' + Almox.num(Almox.qtd(pc)) + ' ' + Almox.un(pc) + ' no estoque' : 'No estoque: ' + Almox.num(Almox.qtd(pc)) + ' ' + Almox.un(pc)) : ''; info.className = 'osp-info' + (pc && Almox.qtd(pc) >= q ? ' ok' : ''); };
    [nome, qtd].forEach(i => i.addEventListener('input', pinta));
    const el = h('div', { class: 'osp-item' }, h('div', { class: 'osp-lin' }, tem ? Almox.ac(nome, () => Almox.fontePecas()) : nome, qtd, x, info), h('div', { class: 'osp-mot' }, motSel, det));
    x.onclick = () => { if (rows.length === 1) { nome.value = ''; qtd.value = ''; pinta(); return; } rows.splice(rows.indexOf(r), 1); el.remove(); };
    linhas.append(el); pinta(); if (foco) nome.focus(); return r;
  };
  iniciais.forEach(p => nova(p)); if (!rows.length) nova();
  const ler = () => {
    const pecas = [], erro = (t, i) => { mensagem(msg, t); i.focus(); return null; };
    for (const r of rows) { const n = r.nome.value.trim(); if (!n && !r.qtd.value.trim()) continue; if (n.length < 2) return erro('Diga o nome de cada peça.', r.nome);
      const q = r.qtd.value.trim() ? parseNumeroBR(r.qtd.value) : 1; if (isNaN(q) || q <= 0) return erro('Quantidade inválida em "' + n + '".', r.qtd);
      if (!r.motSel.value) { r.motSel.closest('.osp-item').classList.add('falta'); return erro('Escolha por que está esperando: ' + n + '.', r.motSel); }
      if (r.motSel.value === 'Outro' && r.det.value.trim().length < 3) return erro('Escreva o motivo de "' + n + '".', r.det);
      pecas.push({ nome: n, qtd: q, motivo: r.motivo() }); }
    return pecas.length ? pecas : erro('Diga qual peça está faltando.', rows[0].nome);
  };
  return { ler, foco: () => rows[0].nome.focus(), el: h('div', { class: 'osp' }, h('div', { class: 'osp-cab' }, h('span', { text: 'Peça que está faltando' }), h('span', { text: 'Qtd' })), linhas,
    h('button', { type: 'button', class: 'btn secondary small', text: '＋ Outra peça', onclick: () => nova(null, true) })) };
}
/** Aguardando peça (e editar as peças em espera) da OS inteira. */
function osPecaModal(o, editar) {
  const msg = h('div', { class: 'msg' }), campos = osPecasCampos(osPecasDe(o), o.pecaMotivo, msg);
  const ok = h('button', { type: 'button', class: 'btn', text: editar ? 'Salvar peças' : 'Pausar e avisar Compras' });
  const m = abrirModal((editar ? 'Peças em espera · ' : 'Aguardando peça · ') + o.numero + ' · ' + o.placa, h('div', {},
    h('p', { class: 'hint', text: (editar ? 'Acrescente ou tire peças. Peça nova na lista avisa os admins (Compras) de novo.' : 'O prazo da oficina fica pausado e os admins (Compras) são avisados.') + ' Cada peça tem o seu motivo.' }),
    campos.el, msg, h('div', { class: 'modal-actions' }, ok)), { largo: true });
  if (!editar) campos.foco();
  ok.onclick = async () => {
    const pecas = campos.ler(); if (!pecas) return; ok.disabled = true;
    if (await osAcao(o.id, { acao: editar ? 'editarPeca' : 'aguardarPeca', pecas }, editar ? 'Peças em espera atualizadas.' : 'Aguardando peça: prazo da oficina pausado.')) m.fechar(); else ok.disabled = false;
  };
}
const OS_PENDENCIAS = ['Aguardando peça', 'Aguardando instalação', 'Aguardando oficina interna', 'Aguardando oficina externa', 'Aguardando aprovação do orçamento', 'Outro motivo'];
/** Marcar como pendente: escolhe o motivo pronto; "Aguardando peça" abre a lista de peças. ini: { motivo, pecas }.
    enviar({ motivo } ou { pecas }) devolve true quando gravou. */
function pendenciaModal(titulo, sub, ini, enviar) {
  const PECA = OS_PENDENCIAS[0], OUTRO = 'Outro motivo', msg = h('div', { class: 'msg' }), txt = String(ini.motivo || ''), campos = osPecasCampos(ini.pecas || [], txt, msg);
  const base = OS_PENDENCIAS.slice(1, -1).find(x => txt === x || txt.indexOf(x + ' — ') === 0);
  let sel = (ini.pecas || []).length ? PECA : base || (txt ? OUTRO : '');
  const det = h('input', { type: 'text', maxlength: 150, autocomplete: 'off', 'aria-label': 'Detalhe da pendência', value: base ? txt.slice(base.length + 3) : sel === OUTRO ? txt : '' });
  const blocoDet = h('div', { class: 'osp' }, det), ok = h('button', { type: 'button', class: 'btn', text: 'Marcar como pendente' });
  const bts = OS_PENDENCIAS.map(p => h('button', { type: 'button', class: 'pd-op', text: (p === PECA ? '🛒 ' : '') + p, onclick: () => { sel = p; pinta(); mensagem(msg, ''); if (p === PECA) campos.foco(); else det.focus(); } }));
  const pinta = () => {
    bts.forEach((b, i) => { const on = OS_PENDENCIAS[i] === sel; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    campos.el.hidden = sel !== PECA; blocoDet.hidden = !sel || sel === PECA; det.placeholder = sel === OUTRO ? 'Escreva o motivo' : 'Detalhe (opcional). Ex.: previsão sexta';
  };
  pinta();
  const m = abrirModal(titulo, h('div', { class: 'pd' }, h('p', { class: 'hint', text: sub }), h('div', { class: 'pd-ops', role: 'group', 'aria-label': 'Motivo da pendência' }, ...bts), campos.el, blocoDet, msg, h('div', { class: 'modal-actions' }, ok)), { largo: true });
  ok.onclick = async () => {
    if (!sel) return mensagem(msg, 'Escolha o motivo da pendência.');
    let d; if (sel === PECA) { const pecas = campos.ler(); if (!pecas) return; d = { pecas }; }
    else { const v = det.value.trim(); if (sel === OUTRO && v.length < 3) { mensagem(msg, 'Escreva o motivo da pendência.'); return det.focus(); } d = { motivo: sel === OUTRO ? v : sel + (v ? ' — ' + v : '') }; }
    ok.disabled = true; if (await enviar(d)) m.fechar(); else ok.disabled = false;
  };
}
function osPeca(id) { const o = osAtual(id); if (o) osPecaModal(o, false); }
function osEditarPeca(id) { const o = osAtual(id); if (o) osPecaModal(o, true); }
function osPecaChegou(id) { osAcao(id, { acao: 'pecaChegou' }, 'Peça recebida: o prazo da oficina voltou a correr.'); }
function osRetomar(id) { osAcao(id, { acao: 'pecaChegou' }, 'Pendência resolvida: a OS voltou para a oficina e o prazo voltou a correr.'); }
/** OS pendente (peça, instalação, oficina externa…): vai para a coluna Pendente e o prazo pausa. */
function osPendente(id, sub) {
  const o = osAtual(id); if (!o) return; const ja = o.status === 'AGUARDANDO_PECA', l = osItensDe(o);
  pendenciaModal((ja ? 'Motivo da pendência · ' : 'Marcar como pendente · ') + o.numero + ' · ' + o.placa, sub || 'Qual é a pendência? O prazo da oficina fica pausado.', ja ? { motivo: o.pecaMotivo || (l.length === 1 ? l[0].pend : ''), pecas: osPecasDe(o) } : {},
    d => osAcao(id, d.pecas ? { acao: ja ? 'editarPeca' : 'aguardarPeca', pecas: d.pecas } : { acao: 'pendente', motivo: d.motivo, semPecas: true }, 'OS pendente: o prazo da oficina fica pausado.'));
}
/** Um item de uma OS com vários: só a pendência dele muda; o que está escrito para os outros fica como está. */
function osItemPendente(o, i) {
  const ch = i.ref + ':' + i.id, ja = o.status === 'AGUARDANDO_PECA', pecas = ja ? osPecasDe(o).filter(p => p.item === ch) : [];
  pendenciaModal('Marcar como pendente · ' + o.placa, String(i.nome).replace(/^Ocorrência:\s*/, '') + ' (' + o.numero + '). O motivo vale só para este item. O prazo da OS fica pausado.', { motivo: ja && !pecas.length ? i.pend : '', pecas },
    d => osAcao(o.id, Object.assign({ acao: 'itemPendente', ref: i.ref, itemId: i.id }, d), 'Item pendente na ' + o.numero + '.'));
}
/** OS em que a ocorrência está pendente (o item dela tem pendência, ou é o único item de uma OS pendente); senão null. */
function osPendenteDaOc(id) {
  const o = osDoItem('oc', id); if (!o || o.status !== 'AGUARDANDO_PECA') return null;
  const l = osItensDe(o), i = l.find(x => x.ref === 'oc' && String(x.id) === String(id)); if (!i.pend && l.length > 1) return null;
  const p = osPecasDe(o); return { os: o, motivo: i.pend || (p.length ? 'Aguardando peça: ' + p.map(x => x.nome).join(', ') : o.pecaMotivo || '') };
}
async function osCancelar(id) {
  const t = await pedirTextoCustom('Cancelar OS', 'Por que esta OS está sendo cancelada? Os itens voltam a ficar pendentes.');
  if (t === null) return; if (String(t).trim().length < 3) return toast('Diga o motivo.', true);
  osAcao(id, { acao: 'cancelar', motivo: String(t).trim() }, 'OS cancelada.');
}
async function osConcluir(id) {
  const o = osAtual(id); if (!o) return;
  // serviço agendado: conclui pelo agendamento, que já traz as peças e o valor (a ocorrência e a OS fecham junto)
  const ags = db.agendamentos.filter(a => osItensDe(o).some(i => i.ref === 'oc' && (a.ocorrenciaIds || []).includes(String(i.id))));
  if (ags.length) { if (await confirmarCustom('Concluir pelo agendamento', 'Esta OS tem ' + (ags.length > 1 ? ags.length + ' serviços agendados: ' : 'um serviço agendado: ') + ags.map(textoServico).join(', ') + '.\n\nVou abrir ' + (ags.length > 1 ? 'o primeiro' : 'ele') + ' com as peças já preenchidas. Ao salvar, a ocorrência fica resolvida' + (ags.length > 1 ? '; depois clique em Concluir de novo para o próximo.' : '.'))) resolverAgendamento(ags[0].id); return; } const v = db.veiculos.find(x => x.placa === o.placa), itens = osItensDe(o), marc = {};
  const linhas = itens.map((i, k) => { const cb = h('input', { type: 'checkbox', checked: true }), val = h('input', { type: 'text', inputmode: 'decimal', placeholder: 'R$ (opcional)', class: 'os-val' }); marc[k] = { cb, val };
    return h('label', { class: 'os-item' }, cb, h('span', { class: 'os-tx' }, h('b', { text: i.nome }), h('small', { text: (i.crit || '') + (i.classe ? ' · ' + i.classe : '') })), val); });
  const km = h('input', { type: 'text', inputmode: 'numeric', value: v && v.kmAtual ? Number(v.kmAtual).toLocaleString('pt-BR') : '' }), obs = h('textarea', { rows: 2, maxlength: 400, placeholder: 'O que foi feito / peças trocadas (opcional)' });
  const ok = h('button', { class: 'btn', type: 'button', text: '✅ Concluir e pôr no histórico' });
  const m = abrirModal('Concluir ' + o.numero + ' · ' + o.placa, h('div', { class: 'os-concluir' }, h('p', { class: 'hint', text: 'Desmarque o que não foi feito: volta a ficar pendente. O que estiver marcado vai para o histórico do caminhão.' }), ...linhas,
    h('div', { class: 'row' }, h('div', { class: 'field' }, h('label', { text: 'KM do caminhão' }), km)), h('div', { class: 'field' }, h('label', { text: 'Observação' }), obs), h('div', { class: 'modal-actions' }, ok)), { largo: true });
  ok.onclick = async () => {
    const feitos = itens.map((i, k) => marc[k].cb.checked ? { ref: i.ref, id: i.id, nome: i.nome, valor: parseNumeroBR(marc[k].val.value) || 0 } : null).filter(Boolean);
    if (!feitos.length) return toast('Marque pelo menos um item feito (ou cancele a OS).', true);
    const k = km.value.trim() ? parseNumeroBR(km.value) : ''; if (km.value.trim() && (isNaN(k) || k < 0)) return toast('KM inválido.', true);
    ok.disabled = true; if (await osAcao(id, { acao: 'concluir', feitos, km: k, servicoFeito: obs.value.trim() }, 'OS concluída: ' + feitos.length + ' item(ns) no histórico.')) m.fechar(); else ok.disabled = false;
  };
}
function osAdicionarP4(id) {
  const o = osAtual(id); if (!o) return; const op = backlogP4(o.placa); if (!op.length) return;
  osAcao(id, { acao: 'editar', adicionar: op.map(i => ({ ref: i.ref, id: i.refId, nome: i.nome, crit: i.crit, classe: i.classe })) }, op.length + ' item(ns) P4 incluído(s) nesta OS.');
}
function osImprimirUma(id) {
  const o = osAtual(id); if (!o) return;
  const itens = osItensDe(o).map(i => ({ placa: o.placa, nome: i.nome, crit: normCrit(i.crit) || normCrit(o.criticidade) || 'P3', classe: normClasse(i.classe) || normClasse(o.tipo), ultima: '-', sit: OS_ST[o.status] ? OS_ST[o.status][0] : '', detalhe: '' }));
  imprimirOS(itens, o.oficina === 'terceira' ? 'externa' : 'interna', o.prestador || '', o.obs || '', { [o.placa]: o.numero });
}

/** Gera as OS (uma por caminhão) a partir dos itens marcados no "🖨️ Ordem de serviço". Devolve { placa: número }. */
async function osGerarDosItens(escolhidos, tipoOS, prestador, obs) {
  const porPlaca = {}; escolhidos.forEach(i => { if (i.ref && !osDoItem(i.ref, i.refId)) (porPlaca[i.placa] = porPlaca[i.placa] || []).push(i); });
  const ordens = Object.keys(porPlaca).map(pl => { const l = porPlaca[pl], pior = l.reduce((a, i) => CRITS[i.crit].n < CRITS[a].n ? i.crit : a, 'P4');
    const tipo = l.some(i => i.classe === 'CORR-NP') ? 'CORR-NP' : l.some(i => i.classe === 'CORR-PL') ? 'CORR-PL' : (l[0].classe || 'PREV');
    return { placa: pl, criticidade: pior, tipo, oficina: tipoOS === 'externa' ? 'terceira' : 'interna', prestador, obs, itens: l.map(i => ({ ref: i.ref, id: i.refId, nome: i.nome.replace(/ \(agendado\)$/, ''), crit: i.crit, classe: i.classe })) }; });
  if (!ordens.length) return {};
  const r = await apiPost('criarOS', { ordens }); const nums = {};
  ((r && r.os) || []).forEach(o => { nums[o.placa] = o.numero; const l = App.dados.os || (App.dados.os = []), i = l.findIndex(x => x.id === o.id); if (i >= 0) l[i] = o; else l.push(o); });     // o patch da resposta pode já ter trazido
  return nums;
}
