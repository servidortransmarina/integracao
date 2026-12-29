/* Dashboard: painel de análises com 2 visões — previsão de combustível (barras: previsto x gasto) e serviços em pizza.
   Tudo em SVG desenhado aqui (sem biblioteca). Envolve renderDashboard sem alterar o código do GF. */
const GRAF = { modo: 'previsao', per: 'mes', placa: '', prev: null, guarda: {}, carregando: false, erro: '', aviso: '' };
const PALETA = ['#6366f1', '#22c55e', '#f59e0b', '#ef4444', '#06b6d4', '#a855f7', '#ec4899', '#84cc16', '#f97316', '#64748b'];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = n => 'R$ ' + Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const brlCurto = n => n >= 1000 ? 'R$ ' + (n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : 'R$ ' + Math.round(n);

/** Serviços feitos (respeitando o filtro de veículo e de período do Dashboard), do mais repetido para o menos. */
function contagemServicos() {
  const veic = (document.getElementById('dashVeiculo') || {}).value || 'todos', ini = (document.getElementById('dashDataInicio') || {}).value || '', fim = (document.getElementById('dashDataFim') || {}).value || '';
  const cont = {};
  db.manutencoes.forEach(m => {
    if (m.descricao === 'Registro de KM' || m.tipo === 'abastecimento') return;
    if (veic !== 'todos' && m.placa !== veic) return;
    if ((ini && m.data < ini) || (fim && m.data > fim)) return;
    const nome = String(m.tipo === 'outro' ? m.descricao : (TIPOS[m.tipo] || m.tipo) || '').trim(); if (!nome) return;
    const k = normPeca(nome); (cont[k] = cont[k] || { qtd: 0, v: {} }); cont[k].qtd++; cont[k].v[nome] = (cont[k].v[nome] || 0) + 1;   // "Pastilha de freio" e "pastilha freio " viram um serviço só
  });
  return Object.keys(cont).map(k => ({ nome: Object.keys(cont[k].v).sort((a, b) => cont[k].v[b] - cont[k].v[a])[0], qtd: cont[k].qtd })).sort((a, b) => b.qtd - a.qtd || a.nome.localeCompare(b.nome));
}

function svgPizza(lista) {
  const top = lista.slice(0, 7), sobra = lista.slice(7), resto = sobra.reduce((s, x) => s + x.qtd, 0), fatias = top.concat(resto ? [{ nome: 'Outros', qtd: resto, itens: sobra }] : []);
  const total = fatias.reduce((s, x) => s + x.qtd, 0) || 1, R = 90, r = 52, cx = 110, cy = 110;
  let ang = -Math.PI / 2;
  const arcos = fatias.map((x, i) => {
    const a = x.qtd / total * Math.PI * 2, a2 = ang + a, grande = a > Math.PI ? 1 : 0;
    const p = (rad, t) => [cx + rad * Math.cos(t), cy + rad * Math.sin(t)];
    const [x1, y1] = p(R, ang), [x2, y2] = p(R, a2 - 0.0001), [x3, y3] = p(r, a2 - 0.0001), [x4, y4] = p(r, ang);
    const d = fatias.length === 1 ? `M${cx - R} ${cy}a${R} ${R} 0 1 0 ${2 * R} 0a${R} ${R} 0 1 0 ${-2 * R} 0M${cx - r} ${cy}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0` : `M${x1} ${y1}A${R} ${R} 0 ${grande} 1 ${x2} ${y2}L${x3} ${y3}A${r} ${r} 0 ${grande} 0 ${x4} ${y4}Z`;
    ang = a2;
    return `<path d="${d}" fill="${PALETA[i % PALETA.length]}" fill-rule="evenodd"><title>${esc(x.nome)}: ${x.qtd} (${Math.round(x.qtd / total * 100)}%)</title></path>`;
  }).join('');
  const leg = fatias.map((x, i) => x.itens ? `<details class="g-outros"><summary class="g-leg"><i style="background:${PALETA[i % PALETA.length]}"></i><span>Outros (${x.itens.length} serviços) ▾</span><b>${x.qtd} · ${Math.round(x.qtd / total * 100)}%</b></summary>${x.itens.map(o => `<div class="g-leg g-sub"><span>${esc(o.nome)}</span><b>${o.qtd}</b></div>`).join('')}</details>` : `<div class="g-leg"><i style="background:${PALETA[i % PALETA.length]}"></i><span>${esc(x.nome)}</span><b>${x.qtd} · ${Math.round(x.qtd / total * 100)}%</b></div>`).join('');
  return `<div class="g-pizza"><svg viewBox="0 0 220 220" class="g-svg g-svg-pizza" role="img" aria-label="Participação de cada serviço">${arcos}<text x="${cx}" y="${cy - 2}" text-anchor="middle" class="g-tot">${total}</text><text x="${cx}" y="${cy + 16}" text-anchor="middle" class="g-lbl">serviços</text></svg><div class="g-legs">${leg}</div></div>`;
}

/* ---- Previsão de combustível: previsto x gasto em barras, por caminhão e por semana, no período escolhido ---- */
const _dia = iso => Math.floor(Date.parse(iso + 'T12:00:00Z') / 864e5);
const _isoDia = n => new Date(n * 864e5).toISOString().slice(0, 10);
const _soma = a => (a || []).reduce((s, x) => s + x, 0);
const brl0 = n => 'R$ ' + Math.round(n || 0).toLocaleString('pt-BR');
const _dm = iso => iso.slice(8, 10) + '/' + iso.slice(5, 7);
const _MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const _nomeMes = iso => _MESES[Number(iso.slice(5, 7)) - 1];
const _fimMes = iso => new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), 0, 12)).toISOString().slice(0, 10);
const _mesAntes = iso => _isoDia(_dia(iso.slice(0, 8) + '01') - 1).slice(0, 8) + '01';

/** Diferença entre o que se previa e o que foi (ou deve ser) gasto, em palavras. */
function _erroTxt(previsto, real) {
  if (previsto && !real) return 'sem abastecimento';
  if (!previsto) return '';
  const p = Math.round((previsto / real - 1) * 100);
  return p === 0 ? 'acertou' : `previu ${Math.abs(p)}% a ${p > 0 ? 'mais' : 'menos'}`;
}
/** Opções do filtro: este mês, o próximo, 30 dias, os meses que já dá para conferir e datas livres. */
function periodosPrev(r) {
  const ops = [['mes', 'Este mês (' + _nomeMes(r.esteMes.ini) + ')', '', ''], ['prox', 'Mês que vem (' + _nomeMes(r.proxMes.ini) + ')', r.proxMes.ini, r.proxMes.fim], ['30', 'Próximos 30 dias', r.hoje, _isoDia(_dia(r.hoje) + 29)]];
  for (let m = _mesAntes(r.esteMes.ini), i = 0; m >= r.desde && i < 12; m = _mesAntes(m), i++) ops.push([m, _nomeMes(m) + ' de ' + m.slice(0, 4), m, _fimMes(m)]);
  return ops.concat([['datas', 'Escolher datas…', '', '']]);
}
function grafPeriodo(v) {
  const op = periodosPrev(GRAF.prev).find(x => x[0] === v); if (!op) return;
  GRAF.per = v; GRAF.aviso = '';
  if (v === 'datas') { GRAF.ini = GRAF.prev.ini; GRAF.fim = GRAF.prev.fim; renderAnalises(); return; }
  carregarPrevisao(op[2], op[3]);
}
function grafDatas() {
  const i = document.getElementById('gIni').value, f = document.getElementById('gFim').value;
  GRAF.ini = i; GRAF.fim = f;
  if (!i || !f || f < i) { GRAF.aviso = 'Confira as datas: o fim precisa ser depois do começo.'; renderAnalises(); return; }
  GRAF.aviso = ''; carregarPrevisao(i, f);
}
function grafPlaca(p) { GRAF.placa = GRAF.placa === p ? '' : p; renderAnalises(); }

/** Junta os dias em semanas (segunda a domingo); até 14 dias, mostra dia a dia. */
function blocosPrev(r, lista) {
  const n = _dia(r.fim) - _dia(r.ini) + 1, um = n <= 14, out = []; let b = null;
  for (let i = 0; i < n; i++) {
    const d = _isoDia(_dia(r.ini) + i);
    if (!b || um || new Date(d + 'T12:00:00Z').getUTCDay() === 1) { b = { de: d, ate: d, previsto: 0, gasto: 0, resto: 0 }; out.push(b); }
    b.ate = d; lista.forEach(x => { b.previsto += x.previsto[i] || 0; b.gasto += x.gasto[i] || 0; b.resto += x.resto[i] || 0; });
  }
  let p = 0, g = 0; out.forEach(x => { p += x.previsto; g += x.gasto + x.resto; x.acPrev = p; x.acGasto = g; });
  return out;
}
/** Teto "redondo" para o eixo. */
const _teto = v => { const e = Math.pow(10, Math.floor(Math.log10(Math.max(v, 1)))); return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map(k => k * e).find(k => k >= v); };

function svgPrevisao(r, lista) {
  const bl = blocosPrev(r, lista), mob = window.innerWidth <= 640, lado = window.innerWidth > 900, W = mob ? 400 : lado ? 520 : 760, H = mob ? 270 : lado ? Math.min(560, Math.max(300, r.porPlaca.length * 43)) : 320, L = mob ? 50 : 56, R = 8, T = 14, B = 30;
  const max = _teto(Math.max(1, ...bl.map(b => Math.max(b.previsto, b.gasto + b.resto)))), Y = v => T + (H - T - B) * (1 - v / max), passo = (W - L - R) / bl.length, lb = Math.min(24, passo * 0.32);
  // topo arredondado, base reta
  const barra = (x, v0, v1, cls) => { const y = Y(v1), h = Y(v0) - y; if (h < 0.5) return ''; const c = Math.min(4, h, lb / 2); return `<path class="${cls}" d="M${x} ${y + h}V${y + c}Q${x} ${y} ${x + c} ${y}H${x + lb - c}Q${x + lb} ${y} ${x + lb} ${y + c}V${y + h}Z"/>`; };
  const grade = [0, .25, .5, .75, 1].map(t => `<line x1="${L}" x2="${W - R}" y1="${Y(max * t)}" y2="${Y(max * t)}" class="g-grade"/><text x="${L - 7}" y="${Y(max * t) + 4}" text-anchor="end" class="g-eixo">${brlCurto(max * t).replace('R$ ', '')}</text>`).join('');
  const pula = Math.ceil(bl.length / (mob ? 7 : 14));
  const cols = bl.map((b, i) => {
    const cx = L + passo * (i + .5), x1 = cx - lb - 1, x2 = cx + 1, meio = b.gasto && b.resto ? max * 2 / (H - T - B) : 0, nome = b.de === b.ate ? _dm(b.de) : `${_dm(b.de)} a ${_dm(b.ate)}`;
    return `<g class="g-col" data-i="${i}" tabindex="0" role="img" aria-label="${nome}: previsto ${brl0(b.previsto)}, gasto ${brl0(b.gasto)}${b.resto ? ', falta ' + brl0(b.resto) : ''}"><rect x="${L + passo * i}" y="${T}" width="${passo}" height="${H - T - B}" class="g-alvo"/>
      ${barra(x1, 0, b.previsto, 'g-b-prev')}${barra(x2, 0, b.gasto, 'g-b-gasto')}${barra(x2, b.gasto + meio, b.gasto + b.resto, 'g-b-resto')}
      ${i % pula ? '' : `<text x="${cx}" y="${H - 10}" text-anchor="middle" class="g-eixo">${_dm(b.de)}</text>`}</g>`;
  }).join('');
  GRAF.blocos = bl;
  return `<svg viewBox="0 0 ${W} ${H}" class="g-svg g-f1" role="group" aria-label="Previsto e gasto com combustível no período" onmousemove="grafDica(event)" onmouseleave="grafDica(null)" onclick="grafDica(event)" onfocusin="grafDica(event)" onfocusout="grafDica(null)">
    <defs><pattern id="gRisco" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#199e70" fill-opacity=".22"/><rect width="2.4" height="6" fill="#199e70"/></pattern></defs>${grade}${cols}</svg><div class="g-tip" hidden></div>`;
}
/** Caixinha com os valores da semana (ou do dia) em que o mouse está. */
function grafDica(ev) {
  const box = document.querySelector('.g-f1-graf'), tip = box && box.querySelector('.g-tip'); if (!tip) return;
  const col = ev && ev.target && ev.target.closest ? ev.target.closest('.g-col') : null;
  box.querySelectorAll('.g-col.on').forEach(e => e !== col && e.classList.remove('on'));
  if (!col) { tip.hidden = true; return; }
  col.classList.add('on'); const b = GRAF.blocos[Number(col.dataset.i)], total = b.gasto + b.resto;
  const lin = (c, t, v) => `<span class="g-tl">${c ? `<i class="${c}"></i>` : '<i></i>'}<em>${t}</em><strong>${v}</strong></span>`;
  tip.innerHTML = `<b>${b.de === b.ate ? fmtData(b.de) : `${_dm(b.de)} a ${_dm(b.ate)}`}</b>${lin('p', 'Previsto', brl0(b.previsto))}${b.gasto || (!b.resto && GRAF.prev.ini < GRAF.prev.hoje) ? lin('g', 'Gasto', brl0(b.gasto)) : ''}${b.resto ? lin('r', 'Ainda previsto', brl0(b.resto)) : ''}
    <span class="g-ac">Somando desde ${_dm(GRAF.prev.ini)}</span>${lin('', 'Previsto', brl0(b.acPrev))}${b.acGasto ? lin('', GRAF.blocos.some(x => x.resto) ? 'Gasto + a gastar' : 'Gasto', brl0(b.acGasto)) : ''}`;
  if (!total && !b.previsto) { tip.hidden = true; return; }
  tip.hidden = false; const r = box.getBoundingClientRect(), a = col.querySelector('.g-alvo').getBoundingClientRect(), l = tip.offsetWidth;
  const dir = a.right - r.left + 6; tip.style.left = Math.max(0, dir + l <= r.width ? dir : a.left - r.left - l - 6) + 'px'; tip.style.top = '8px';
}

/** Lista de caminhões com as duas barras de cada um; tocar num deles mostra só ele no gráfico ao lado. */
function listaPrevisao(r) {
  const ls = r.porPlaca.map(x => ({ placa: x.placa, p: _soma(x.previsto), g: _soma(x.gasto), f: _soma(x.resto) })), max = Math.max(1, ...ls.map(x => Math.max(x.p, x.g + x.f))), pc = v => (v / max * 100).toFixed(1) + '%';
  return `<div class="g-placas">${ls.map(x => {
    const futuro = r.ini >= r.hoje;
    return `<button type="button" class="${GRAF.placa === x.placa ? 'on' : ''}" aria-pressed="${GRAF.placa === x.placa}" onclick="grafPlaca('${esc(x.placa)}')" title="${esc(x.placa)}: previsto ${brl0(x.p)}, gasto ${brl0(x.g)}${x.f ? ', ainda previsto ' + brl0(x.f) : ''}"><b>${esc(x.placa)}</b>
      <span class="g-bars"><i class="p" style="width:${pc(x.p)}"></i>${futuro ? '' : `<span><i class="g" style="width:${pc(x.g)}"></i>${x.f ? `<i class="r" style="width:${pc(x.f)}"></i>` : ''}</span>`}</span>
      <span class="g-num">${brl0(futuro ? x.p : x.g + x.f)}<small>${futuro ? 'previsto' : _erroTxt(x.p, x.g + x.f) || 'sem previsão'}</small></span></button>`; }).join('')}</div>`;
}

async function carregarPrevisao(ini, fim) {
  const ch = (ini || '') + '|' + (fim || ''), pedido = GRAF.pedido = (GRAF.pedido || 0) + 1, g = GRAF.guarda[ch];
  if (g && Date.now() - g.em < 300000) { GRAF.prev = g.r; GRAF.em = g.em; GRAF.carregando = false; renderAnalises(); return; }
  GRAF.carregando = true; GRAF.erro = ''; if (GRAF.prev) renderAnalises();
  try {
    const r = await API.chamar('getPrevisao', { periodo: 1, ini: ini || '', fim: fim || '' }); GRAF.guarda[ch] = { r, em: Date.now() };
    if (pedido !== GRAF.pedido) return;                       // já escolheram outro período
    GRAF.prev = r; GRAF.em = Date.now();
  } catch (e) { if (pedido !== GRAF.pedido) return; if (GRAF.prev) GRAF.aviso = e.message; else GRAF.erro = e.message; }
  GRAF.carregando = false; GRAF.em = Date.now(); renderAnalises();
}

function telaPrevisao() {
  const r = GRAF.prev, per = GRAF.per || 'mes', lista = GRAF.placa && r.porPlaca.some(x => x.placa === GRAF.placa) ? r.porPlaca.filter(x => x.placa === GRAF.placa) : r.porPlaca, so = lista !== r.porPlaca ? GRAF.placa : '';
  const t = k => _soma(lista.map(x => _soma(x[k]))), p = t('previsto'), g = t('gasto'), f = t('resto'), futuro = r.ini >= r.hoje, aberto = f > 0;
  const cx = (rot, val, sub, cls) => `<div class="g-kpi ${cls || ''}"><span>${rot}</span><b>${val}</b><small>${sub || ''}</small></div>`, eMes = r.ini === r.esteMes.ini && r.fim === r.esteMes.fim;
  const erro = _erroTxt(p, g + f), k = [];
  if (futuro) k.push(cx((so ? esc(so) + ': ' : '') + 'Previsto', brl0(p), `${_dm(r.ini)} a ${_dm(r.fim)}`, 'g-forte'));
  else if (aberto) k.push(cx((so ? esc(so) + ': ' : '') + (eMes ? _nomeMes(r.ini) + ' deve fechar em' : 'Deve somar no período'), brl0(g + f), `${brl0(g)} já gastos + ${brl0(f)} ainda previstos`, 'g-forte'), cx('Previsão feita antes de ' + _dm(r.ini), brl0(p), erro));
  else k.push(cx((so ? esc(so) + ': ' : '') + 'Gasto', brl0(g), `${_dm(r.ini)} a ${_dm(r.fim)}`, 'g-forte'), cx('Previsão feita antes de ' + _dm(r.ini), brl0(p), erro));
  if (!so && !(futuro && r.ini === r.proxMes.ini)) k.push(cx(_nomeMes(r.proxMes.ini) + ', previsto', brl0(r.proxMes.previsto), 'mês inteiro'));
  const ops = periodosPrev(r);
  return `<div class="g-filtro"><label>Período <select onchange="grafPeriodo(this.value)">${ops.map(o => `<option value="${o[0]}"${o[0] === per ? ' selected' : ''}>${o[1]}</option>`).join('')}</select></label>
      ${per === 'datas' ? `<label>De <input type="date" id="gIni" min="${r.desde}" value="${esc(GRAF.ini || r.ini)}"></label><label>Até <input type="date" id="gFim" min="${r.desde}" value="${esc(GRAF.fim || r.fim)}"></label><button type="button" onclick="grafDatas()">Ver</button>` : ''}
      <span class="g-ate">${GRAF.carregando ? 'Calculando…' : `Faturas completas até ${fmtData(r.ate)}`}</span></div>
    ${GRAF.aviso ? `<div class="g-aviso" role="alert">${esc(GRAF.aviso)}</div>` : ''}
    <div class="g-kpis">${k.join('')}</div>
    <div class="g-chaves"><span><i class="p"></i>Previsto antes do período</span>${futuro ? '' : '<span><i class="g"></i>Gasto</span>'}${aberto && !futuro ? '<span><i class="r"></i>Ainda previsto</span>' : ''}</div>
    ${!r.porPlaca.length ? '<div class="empty" style="padding:30px 10px;color:#94a3b8">Ainda não há abastecimentos suficientes para prever.</div>' : `<div class="g-duo ${GRAF.carregando ? 'g-espera' : ''}"><div><h4>Por caminhão</h4>${listaPrevisao(r)}</div>
      <div><h4>${so ? esc(so) : 'Frota toda'}${_dia(r.fim) - _dia(r.ini) < 14 ? ', por dia' : ', por semana'}${so ? '<button type="button" onclick="grafPlaca(\'\')">Ver a frota toda</button>' : ''}</h4><div class="g-f1-graf">${svgPrevisao(r, futuro ? lista.map(x => Object.assign({}, x, { gasto: [], resto: [] })) : lista)}</div></div></div>`}`;
}

function renderAnalises() {
  const box = document.getElementById('dashAnalises'); if (!box) return;
  const mec = App.sessao && App.sessao.perfil === 'mecanico';          // mecânico: só serviços, sem custos nem previsão
  if (GRAF.modo === 'barras' || (mec && GRAF.modo === 'previsao')) GRAF.modo = 'pizza';
  const abas = [['previsao', 'Previsão de combustível'], ['pizza', 'Serviços']].filter(a => !(mec && a[0] === 'previsao'));
  let corpo = '', escuro = false;
  if (GRAF.modo === 'previsao') {
    escuro = true;
    if (!GRAF.prev && !GRAF.erro) { corpo = '<div class="empty" style="padding:30px 10px;color:#94a3b8">Calculando a previsão…</div>'; if (!GRAF.carregando) carregarPrevisao(); }
    else if (GRAF.erro) corpo = `<div class="empty" style="padding:30px 10px;color:#fca5a5">Não consegui calcular a previsão: ${esc(GRAF.erro)}</div>`;
    else {
      corpo = telaPrevisao();
      if (!GRAF.carregando && Date.now() - GRAF.em > 300000) { const r = GRAF.prev, mes = (GRAF.per || 'mes') === 'mes'; setTimeout(() => carregarPrevisao(mes ? '' : r.ini, mes ? '' : r.fim), 0); }   // passou de 5 min: confere de novo
    }
  } else {
    const lista = contagemServicos();
    corpo = !lista.length ? '<div class="empty" style="padding:30px 10px">Nenhum serviço registrado neste filtro.</div>' : svgPizza(lista);
  }
  box.innerHTML = `<div class="g-abas">${abas.map(([id, nome]) => `<button type="button" class="${GRAF.modo === id ? 'active' : ''}" onclick="GRAF.modo='${id}';renderAnalises()">${nome}</button>`).join('')}</div><div class="g-corpo ${escuro ? 'g-escuro' : ''}">${corpo}</div>`;
}

const _renderDashboardGF = renderDashboard;
renderDashboard = function () { _renderDashboardGF(); renderAnalises(); };

/* passou de celular para PC (ou girou o aparelho): redesenha no formato certo */
try { matchMedia('(max-width:640px)').addEventListener('change', () => { if (document.getElementById('dashAnalises') && GRAF.modo === 'previsao') renderAnalises(); }); } catch (e) { /* navegador antigo */ }
