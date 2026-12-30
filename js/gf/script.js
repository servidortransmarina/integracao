/* GF portado para o Hub Transmarina. Origem: script.js do GF. Removidos: login, cadastro, aprovações, avatar, notificações em pop-up.
   A comunicação agora passa por API.chamar (token de sessão) e o perfil/nome vêm de GF.perfil()/GF.nome(). */
/* ================= ESTADO E CACHE ================= */
let db = { veiculos: [], manutencoes: [], limites: {}, alertas: [], agendamentos: [], pendentes: [], pneus: [], movPneus: [] };
let carregando = false;

const TIPOS = { oleo: 'Troca de óleo do motor', alinhamento: 'Alinhamento', oleo_caixa: 'Troca de óleo da caixa', oleo_diferencial: 'Troca de óleo do diferencial', engraxamento: 'Engraxamento', afericao_tacografo: 'Aferição do tacógrafo' };
const TIPOS_RASTREADOS = ['oleo', 'alinhamento', 'oleo_caixa', 'oleo_diferencial', 'engraxamento', 'afericao_tacografo'];
const LIMITES_PADRAO = { oleo: { modo: 'km_e_meses', km: 15000, meses: 12 }, alinhamento: { modo: 'km_e_meses', km: 20000, meses: 6 }, oleo_caixa: { modo: 'km_e_meses', km: 100000, meses: 24 }, oleo_diferencial: { modo: 'km_e_meses', km: 100000, meses: 24 }, engraxamento: { modo: 'km_e_meses', km: 10000, meses: 15 }, afericao_tacografo: { modo: 'meses', km: 0, meses: 24 } };   // engraxamento: o campo "meses" guarda DIAS (ver TEMPO_EM_DIAS)
const TEMPO_EM_DIAS = ['engraxamento'];      // serviços cujo prazo é contado em dias, não em meses
const unTempo = tipo => TEMPO_EM_DIAS.includes(tipo) ? 'dias' : 'meses';
const LABEL_ULTIMA = { oleo: 'Último óleo do motor', alinhamento: 'Último alinhamento', oleo_caixa: 'Último óleo da caixa', oleo_diferencial: 'Último óleo do diferencial', engraxamento: 'Último engraxamento', afericao_tacografo: 'Última aferição do tacógrafo' };
const SO_TEMPO = ['afericao_tacografo'];      // vence só por data, nunca por KM
const AVISAR_ANTES = { afericao_tacografo: 30 };      // dias de antecedência: a aferição precisa ser marcada antes de vencer
const CACHE_KEY = 'frotaCacheV13';

/** Chamado depois de toda mudança local nos dados: esquece os índices montados (a próxima consulta remonta). */
function salvarCache() { _ultIdx = null; }

/* ================= CAIXAS NATIVAS REFORMULADAS (PROMISSES) ================= */
function confirmarCustom(titulo, msg) {
  return new Promise(resolve => {
    const modal = document.getElementById('modalConfirm');
    modal.style.zIndex = '10000'; 
    document.getElementById('confirmTitle').textContent = titulo; document.getElementById('confirmMsg').textContent = msg; openModal('modalConfirm');
    const btnConf = document.getElementById('confirmBtn'); const btnCanc = document.getElementById('confirmCancelBtn');
    const solta = window.Toque ? Toque.pronto(modal, btnConf, btnCanc, Toque.risco(titulo + ' ' + msg)) : () => {};
    const clear = () => { btnConf.onclick = null; btnCanc.onclick = null; modal.style.zIndex = ''; closeModal('modalConfirm'); solta(); };
    btnConf.onclick = () => { clear(); resolve(true); }; btnCanc.onclick = () => { clear(); resolve(false); };
  });
}


/** Pergunta um texto (motivo, peça…). Devolve o texto ou null se cancelar. */
function pedirTextoCustom(titulo, msg, padrao, placeholder) {
  return new Promise(ok => {
    const inp = h('input', { type: 'text', maxlength: 200, value: padrao || '', placeholder: placeholder || '' }); let feito = false;
    const fim = v => { if (feito) return; feito = true; m.fechar(); ok(v); };
    const conf = h('button', { class: 'btn', type: 'button', text: 'Confirmar', onclick: () => fim(inp.value) });
    inp.onkeydown = e => { if (e.key === 'Enter') fim(inp.value); };
    const m = abrirModal(titulo, h('div', {}, h('p', { class: 'hint', text: msg }), inp, h('div', { class: 'modal-actions' }, h('button', { class: 'btn secondary', type: 'button', text: 'Cancelar', onclick: () => fim(null) }), conf)), { aoFechar: () => { if (!feito) { feito = true; ok(null); } } });
    setTimeout(() => inp.focus(), 50);
  });
}
function pedirKmCustom(titulo, msg, valorPadrao) {
  return new Promise(resolve => {
    const modal = document.getElementById('modalPrompt');
    modal.style.zIndex = '10000';
    document.getElementById('promptTitle').textContent = titulo; document.getElementById('promptMsg').textContent = msg;
    const input = document.getElementById('promptInput'); input.value = valorPadrao > 0 ? Number(valorPadrao).toLocaleString('pt-BR') : '';
    openModal('modalPrompt'); setTimeout(() => input.focus(), 100);
    const btnConf = document.getElementById('promptBtnOk'); const btnCanc = document.getElementById('promptBtnCancel');
    const clear = () => { btnConf.onclick = null; btnCanc.onclick = null; modal.style.zIndex = ''; closeModal('modalPrompt'); };
    btnConf.onclick = () => { clear(); resolve(input.value); }; btnCanc.onclick = () => { clear(); resolve(null); };
  });
}

/* ================= FILA E COMUNICAÇÃO ================= */
let _fila = Promise.resolve();

function enfileirar(fn) { const p = _fila.then(fn); _fila = p.catch(() => {}); return p; }
function setLoading(v) { carregando = v; const el = document.getElementById('loadingOverlay'); if (el) el.classList.toggle('show', v); }
function execBackground(asyncFn, failMsg) { asyncFn().catch(e => { console.error(e); toast(`${failMsg}: ${e.message}`, true); }); }

/* Comunicação: tudo passa pelo servidor com o token da sessão. Reenvia só em falha de rede (as gravações são idempotentes). */
async function apiGet() { return enfileirar(() => API.chamar('getBootstrap')); }
async function apiPost(action, data, opc) {
  return enfileirar(async () => {
    let ultimo;
    for (let i = 0; i < 3; i++) {
      try { return await API.chamar(action, data || {}, opc); }
      catch (e) { ultimo = e; if (!/^Sem conexão/.test(e.message)) throw e; await new Promise(r => setTimeout(r, 1500 * (i + 1))); }
    }
    throw ultimo;
  });
}

/** Várias gravações numa ida só ao servidor (uma espera em vez de 3 ou 4 em fila). Servidor antigo sem "lote": manda uma por uma. */
async function apiLote(acoes) {
  acoes = acoes.filter(Boolean); if (!acoes.length) return null;
  if (acoes.length === 1) return apiPost(acoes[0].action, acoes[0].data);
  try { return await apiPost('lote', { acoes }); }
  catch (e) { if (!/falta publicar/.test(e.message)) throw e; let r; for (const a of acoes) r = await apiPost(a.action, a.data); return r; }
}
const acaoLote = (action, data) => ({ action, data });

/** Placas sempre em ordem alfabética, em todas as listas da Manutenção. */
const porPlacaAZ = (a, b) => a.placa < b.placa ? -1 : a.placa > b.placa ? 1 : 0;
function normalizarDadosDaPlanilha(raw) {
  const veiculos = (raw.veiculos || []).map(v => ({ placa: String(v.placa).trim().toUpperCase(), kmAtual: Number(v.kmAtual) || 0,
    modelo: v.modelo || '', ano: v.ano || '', tipoDiesel: v.tipoDiesel || '', utilizaArla: v.utilizaArla || '', tipoTacografo: v.tipoTacografo || '',
    statusVeiculo: v.statusVeiculo || '', capacidadeDiesel: Number(v.capacidadeDiesel) || 0, capacidadeArla: Number(v.capacidadeArla) || 0,
    paradoDesde: v.paradoDesde ? String(v.paradoDesde) : '', paradoPor: v.paradoPor || '', paradoOrigem: v.paradoOrigem || '', kmDefeito: v.kmDefeito === 'SIM' ? 'SIM' : '' })).sort(porPlacaAZ);
  // Abastecimentos de fatura/lançamento da gestão entram como "manutenção" do tipo abastecimento (é o formato que o Dashboard e o histórico do GF leem).
  const abast = (raw.abastecimentos || []).filter(a => a.origem !== 'motorista' && a.status !== 'expirado' && a.placa).map(a => {
    const l = Number(a.litros) || 0, vu = Number(a.valorUnit) || 0;
    return { id: String(a.id), placa: a.placa, tipo: 'abastecimento', descricao: a.produto || 'Diesel S10', km: a.km, data: a.data, valor: a.valor,
      observacao: 'Qtd: ' + l.toFixed(2) + ' L | R$ ' + vu.toFixed(3) + '/L' + (Number(a.valorCheio) > Number(a.valor) ? ' | com desconto do posto (na fatura: ' + fmtMoeda(Number(a.valorCheio)) + ')' : ''), nome: a.usuario || '', _abs: true, _litros: l, _hora: a.hora || '' };
  });
  const manutencoes = (raw.manutencoes || []).concat(abast).map(m => ({ _abs: m._abs, _litros: m._litros, _hora: m._hora,
    id: String(m.id), placa: String(m.placa).trim().toUpperCase(), tipo: (t => t === 'outro' && /^\s*engrax/i.test(String(m.descricao || '')) ? 'engraxamento' : t)(String(m.tipo || '').trim().toLowerCase()),
    descricao: String(m.descricao || m['descrição'] || m['Descricao'] || m['Descrição'] || m['descriçao'] || m['Descriçao'] || '').trim(),
    km: Number(m.km) || 0, data: formatarDataPlanilhaParaISO(m.data), valor: Number(m.valor) || 0, observacao: m.observacao || '', nome: m.nome || m['Nome'] || m.responsavel || '',
    classe: String(m.classe || '').toLowerCase(), nota: String(m.nota || ''), garantia: String(m.garantia || ''),
    criadoEmTxt: String(m.criadoEm || ''), criadoPor: String(m.criadoPor || ''), alteradoEm: String(m.alteradoEm || ''), ocorrenciaId: String(m.ocorrenciaId || ''),
    lote: String(m.lote || ''), oficina: String(m.oficina || ''), notaNum: String(m.notaNum || ''), valorPecas: Number(m.valorPecas) || 0, desconto: Number(m.desconto) || 0
  }));
  const limites = {};
  (raw.limites || []).forEach(l => {
    const p = String(l.placa).trim().toUpperCase(); if (!limites[p]) limites[p] = {};
    limites[p][String(l.tipo || '').trim()] = { modo: l.modo, km: Number(l.km) || 0, meses: Number(l.meses) || 0 };
  });
  
  const alertas = (raw.alertas || []).filter(a => a.status !== 'resolvido').map(a => ({
    id: String(a.id), placa: String(a.placa).trim().toUpperCase(), tipo: String(a.tipo || '').trim(), status: a.status || 'ativo',
    dataAnalise: a.dataAnalise ? formatarDataPlanilhaParaISO(a.dataAnalise) : null, dataResolucao: a.dataResolucao ? formatarDataPlanilhaParaISO(a.dataResolucao) : null,
    classificadoPor: String(a.classificadoPor || a['Classificado por'] || '').trim(),
    notificadosLista: String(a.notificado || a['Notificado'] || '').toLowerCase(), criticidade: String(a.criticidade || '').toLowerCase()
  }));
  
  const agendamentos = (raw.agendamentos || []).map(a => ({
    id: String(a.id), placa: String(a.placa).trim().toUpperCase(), tipo: String(a.tipo || '').trim(),
    descricao: a.descricao || a['descrição'] || a['Descricao'] || a['Descrição'] || a['descriçao'] || a['Descriçao'] || '',
    dataPrevista: a.dataPrevista ? formatarDataPlanilhaParaISO(a.dataPrevista) : '', valor: Number(a.valor) || 0, observacao: a.observacao || '', criadoEm: a.criadoEm ? formatarDataPlanilhaParaISO(a.criadoEm) : '', criadoEmTxt: String(a.criadoEm || ''), criadoPor: String(a.criadoPor || ''), alteradoEm: String(a.alteradoEm || ''), nome: a.nome || a['Nome'] || a.responsavel || '',
    classe: String(a.classe || '').toLowerCase(), criticidade: String(a.criticidade || '').toLowerCase(),
    lote: String(a.lote || ''), pecas: Array.isArray(a.pecas) ? a.pecas : parseJsonSeguro(a.pecas, []),
    ocorrenciaIds: Array.isArray(a.ocorrenciaIds) ? a.ocorrenciaIds : String(a.ocorrenciaIds || '').split(',').filter(Boolean), oficina: String(a.oficina || ''), notaNum: String(a.notaNum || '')
  }));
  const pendentes = [];

  manutencoes.forEach(m => {
    if (m.tipo !== 'outro' || m.descricao) return;
    const alerta = alertas.find(a => a.placa === m.placa && a.status === 'resolvido' && a.dataResolucao === m.data && a.tipo && !TIPOS[a.tipo]);
    if (alerta) m.descricao = String(alerta.tipo).trim();
  });
  
  const pneus = Array.isArray(raw.pneus) ? raw.pneus : [];
  const movPneus = Array.isArray(raw.movPneus) ? raw.movPneus : [];
  return { veiculos, manutencoes, limites, alertas, agendamentos, pendentes, pneus, movPneus };
}

function formatarDataPlanilhaParaISO(valor) {
  if (!valor) return '';
  if (typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}/.test(valor)) return valor.slice(0, 10);
  const d = new Date(valor); if (isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function carregarDoServidor(silencioso) {
  if (!silencioso) setLoading(true);
  try {
    const raw = await apiGet();
    App.dados = raw;
    db = normalizarDadosDaPlanilha(limparTextoGF(raw));
    db.veiculos.forEach(v => garantirLimites(v.placa));
  } catch (e) {
    if (!silencioso) toast('Erro ao carregar dados: ' + e.message, true);
  } finally {
    if (!silencioso) setLoading(false);
  }
}

function garantirLimites(placa) {
  if (!db.limites[placa]) db.limites[placa] = {};
  TIPOS_RASTREADOS.forEach(t => { if (!db.limites[placa][t]) db.limites[placa][t] = Object.assign({}, LIMITES_PADRAO[t]); });
}

function gerarId() { return 'id_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9); }
function fmtData(iso) { if (!iso) return '-'; const [a, m, d] = iso.split('-'); return `${d}/${m}/${a}`; }
function dataHoraAtual() { const d = new Date(); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} às ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }
function quemEQuando() { return (GF.nome()) + ' (em ' + dataHoraAtual() + ')'; }
function hojeISO() { return new Date().toISOString().split('T')[0]; }
function hojeLocal() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function fmtMoeda(v) { return (v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
function fmtKm(v) { return (v || 0).toLocaleString('pt-BR') + ' km'; }

/** KM de um serviço: 0 = lançado sem KM (não tinha leitura daquele dia). */
function fmtKmServ(v) { return Number(v) > 0 ? fmtKm(v) : 'sem KM'; }
/** KM para contar a próxima troca. Serviço sem KM: conta da última leitura do caminhão antes dele (avisa um pouco antes, nunca depois). null = não há leitura. */
function kmBase(m) {
  if (Number(m.km) > 0) return Number(m.km);
  let r = null; for (const x of db.manutencoes) if (x.placa === m.placa && x.km > 0 && x.data && x.data <= m.data && (!r || x.data > r.data || (x.data === r.data && x.km > r.km))) r = x;
  return r ? Number(r.km) : null;
}
function parseNumeroBR(str) {
  if (str === null || str === undefined) return NaN;
  let s = String(str).trim(); if (s === '') return NaN;
  return Number(s.replace(/\s/g, '').replace(/\./g, '').replace(',', '.'));
}

/** Mesmo serviço escrito de outro jeito ("Troca de pneus" / "troca de pneu"): a regra mora em servicos.js. */
function normPeca(str) { return Servicos.chave(str); }

function atualizarDatalistServicos() {
  const dl = document.getElementById('listaServicos');
  if (!dl) return;
  const tiposUnicos = new Set();
  Object.values(TIPOS).forEach(t => tiposUnicos.add(t)); 
  
  db.manutencoes.forEach(m => {
     const t = m.tipo === 'outro' ? m.descricao : TIPOS[m.tipo] || m.tipo;
     if (t && t.trim() !== '' && t !== 'Registro de KM') {
         tiposUnicos.add(t.trim()); 
     }
  });
  const vistos = {}, arr = Array.from(tiposUnicos).filter(t => { const k = normPeca(t); return vistos[k] ? false : (vistos[k] = true); }).sort();
  dl.innerHTML = arr.map(t => `<option value="${t}">`).join('');
}

function escAttr(s) { return String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
function toast(msg, isErr) { const t = document.getElementById('toast'); t.textContent = msg; t.className = 'toast show' + (isErr ? ' err' : ''); setTimeout(() => { t.className = 'toast'; }, isErr ? 6000 : 3500); }
function addDias(iso, dias) { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + dias); return d.toISOString().split('T')[0]; }
function addMeses(iso, meses) { const d = new Date(iso + 'T00:00:00'); d.setMonth(d.getMonth() + meses); return d.toISOString().split('T')[0]; }
function normalizarPlaca(p) { return p.trim().toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function placaValida(p) { return /^[A-Z]{3}[0-9]{4}$/.test(p) || /^[A-Z]{3}[0-9][A-Z][0-9]{2}$/.test(p); }
function closeModal(id) { document.getElementById(id).classList.remove('show'); }
function openModal(id) { const m = document.getElementById(id); m.classList.add('show'); if (id === 'modalManut') { m._antes = retratoCampos(m); m.querySelector('.modal').scrollTop = 0; } }
/** O que está preenchido numa janela: compara o antes e o depois para só perguntar "fechar sem salvar?" quando algo mudou. */
function retratoCampos(el) { return JSON.stringify([...el.querySelectorAll('input,select,textarea')].map(c => c.type === 'checkbox' || c.type === 'radio' ? c.checked : c.value).concat([...el.querySelectorAll('.ax-seg .on')].map(b => b.dataset.v))); }
const perguntarFechar = () => confirmarCustom('Fechar sem salvar?', 'O que você preencheu nesta janela vai ser perdido.');
/** Janela de manutenção: ✕ sempre à vista, toque fora e Esc fecham. */
async function fecharModalManut() {
  const m = document.getElementById('modalManut');
  if (m._antes !== undefined && retratoCampos(m) !== m._antes && !(await perguntarFechar())) return;
  closeModal('modalManut');
}
(() => { const m = document.getElementById('modalManut'); if (!m) return; m._tentarFechar = fecharModalManut; m.addEventListener('mousedown', e => { if (e.target === m) fecharModalManut(); }); })();
function nomeTipo(t) { return TIPOS[t] || t; }
function nomeManutencao(item) {
  const tipo = String(item?.tipo || '').trim().toLowerCase();
  if (tipo === 'outro' || tipo === 'abastecimento') {
    const desc = String(item?.descricao || item?.['descrição'] || item?.['Descricao'] || item?.['Descrição'] || item?.['descriçao'] || item?.['Descriçao'] || '').trim();
    return desc || (tipo === 'abastecimento' ? 'Abastecimento' : 'Outro');
  }
  return TIPOS[tipo] || item?.tipo || 'Outro';
}

/* ================= INTELIGÊNCIA: VALIDAÇÃO DO KM ================= */
function validarSaltoKm(placa, novoKm, dataReferencia, isCorrecaoManual = false) {
  if (isNaN(novoKm) || novoKm <= 0) return { erro: true, msg: 'KM inválido.' };
  const v = db.veiculos.find(x => x.placa === placa);
  if (!v) return null;

  const kmAnterior = v.kmAtual; 
  
  if (novoKm < kmAnterior) {
     if (isCorrecaoManual) {
         if (dataReferencia === hojeISO()) return { alerta: true, msg: `⚠️ CORREÇÃO DE KM\n\nO valor digitado (${fmtKm(novoKm)}) é MENOR que o último KM do painel (${fmtKm(kmAnterior)}).\n\nTem certeza que deseja abaixar o KM do veículo no sistema?` };
     } else {
         // Manutenção já feita (nota que chegou depois): o KM do serviço pode ser menor que o de hoje. Só confere se a diferença for grande demais (erro de digitação).
         // O KM atual do caminhão não baixa: só sobe quando o lançado é maior.
         if (kmAnterior - novoKm > 30000) return { alerta: true, msg: `⚠️ KM BEM MENOR QUE O ATUAL\n\nO serviço foi lançado com ${fmtKm(novoKm)}, mas o caminhão já está com ${fmtKm(kmAnterior)} (${fmtKm(kmAnterior - novoKm)} a menos).\n\nSe o serviço foi feito há bastante tempo, está certo. Confirma o KM?` };
         return null;
     }
  }
  
  if (novoKm > kmAnterior) {
     const diffKm = novoKm - kmAnterior;
     if (diffKm > 2000) { 
         const ms = db.manutencoes.filter(m => m.placa === placa && m.km > 0).sort((a,b) => new Date(b.data) - new Date(a.data));
         const dataAnterior = ms.length > 0 ? ms[0].data : hojeISO();
         let diffDias = Math.floor((new Date(dataReferencia + 'T00:00:00') - new Date(dataAnterior + 'T00:00:00')) / (1000*60*60*24));
         if (diffDias < 1) diffDias = 1; 
         
         const media = diffKm / diffDias;
         if (media > 800) { 
            return { alerta: true, msg: `⚠️ SALTO SUSPEITO\n\nForam lançados ${fmtKm(diffKm)} em ${diffDias} dia(s) (Média irreal de ${Math.round(media)} km/dia).\n\nVocê tem certeza absoluta que digitou o valor correto?` };
         }
     }
  }
  return null; 
}

/* ================= NAVEGAÇÃO (o Hub decide a aba; aqui só se desenha) ================= */
let gfAba = 'manutencao';
function renderTelaAtual() {
  const tabAtiva = gfAba;
  if (tabAtiva === 'manutencao') { if (veiculoSel) renderDetalhe(); else renderManutTab(); }
  else if (tabAtiva === 'dashboard') renderDashboard();
  else if (tabAtiva === 'alertas') renderAlertas();
  else if (tabAtiva === 'ordens') renderOS();
  else if (tabAtiva === 'pneus') { try { renderPneus(); } catch (e) { console.error(e); const p = document.getElementById('pneusPainel'); if (p) p.textContent = 'Erro na aba de pneus: ' + e.message; } }
}

async function atualizarManualmente() {
  const btn = document.getElementById('btnAtualizar'); if (btn) btn.disabled = true;
  await carregarDoServidor(); sincronizarAlertas(false); renderTelaAtual(); if (typeof Hub !== 'undefined') Hub.aposDados(); toast('Dados sincronizados da nuvem.'); if (btn) btn.disabled = false;
}

/* ================= ABA UNIFICADA: VEÍCULOS & MANUTENÇÃO ================= */
let veiculoSel = null; let manutEditId = null; let resolverAlertaId = null; let resolverAgendamentoId = null;

async function cadastrarVeiculo() {
  if (GF.perfil() === 'mecanico') return toast("Acesso negado: Apenas gestores podem cadastrar frota.", true);
  
  const input = document.getElementById('inputPlaca'); const err = document.getElementById('errPlaca'); err.textContent = ''; input.classList.remove('err');
  const placa = normalizarPlaca(input.value);
  if (!placa) { err.textContent = 'Informe a placa do veículo.'; input.classList.add('err'); return; }
  if (!placaValida(placa)) { err.textContent = 'Placa inválida.'; input.classList.add('err'); return; }
  if (db.veiculos.some(v => v.placa === placa)) { err.textContent = 'Veículo já cadastrado.'; input.classList.add('err'); return; }
  
  db.veiculos.push({ placa, kmAtual: 0 }); db.veiculos.sort(porPlacaAZ); garantirLimites(placa); salvarCache(); input.value = ''; 
  closeModal('modalCadVeiculo'); renderManutTab(); toast('Sincronizando novo veículo...');
  execBackground(async () => { await apiPost('addVeiculo', { placa }); sincronizarAlertas(true); }, 'Erro ao salvar na planilha');
}

async function excluirVeiculo(placa) {
  if (GF.perfil() === 'mecanico') return toast("Acesso negado: Você não tem permissão de excluir a frota.", true);

  const quer = await confirmarCustom('Excluir Caminhão', `Atenção: Tem certeza de que deseja excluir permanentemente a placa ${placa} e apagar todo o seu histórico financeiro do Dashboard?`);
  if (!quer) return;
  db.veiculos = db.veiculos.filter(v => v.placa !== placa); db.manutencoes = db.manutencoes.filter(m => m.placa !== placa); db.agendamentos = db.agendamentos.filter(a => a.placa !== placa); db.alertas = db.alertas.filter(a => a.placa !== placa);
  salvarCache(); renderManutTab(); toast('Excluindo veículo...');
  execBackground(async () => { await apiPost('deleteVeiculo', { placa }); }, 'Erro ao excluir veículo');
}

function statusVeiculo(placa) {
  const al = db.alertas.filter(a => a.placa === placa && a.status !== 'resolvido');
  const oc = ocorrenciasAbertas().filter(o => o.placa === placa);
  if (al.some(a => a.status === 'ativo') || oc.some(ocorrenciaGrave)) return 'atrasado';
  if (oc.length) return 'analise';
  if (al.some(a => a.status === 'analise')) return 'analise';
  return 'ok';
}

function renderManutTab() {
  veiculoSel = null; document.getElementById('manutDetalheWrap').style.display = 'none'; document.getElementById('manutListaWrap').style.display = 'block';
  const wrap = document.getElementById('chipsVeiculos');
  
  const perfil = GF.perfil(); const isAdmin = perfil !== "mecanico";
  let htmlBotaoAdd = isAdmin ? `<div class="placa-veiculo add-btn" onclick="openModal('modalCadVeiculo')"><div class="add-icon">🚛 +</div><div class="add-text">Novo Caminhão</div></div>` : '';

  let htmlVeiculos = db.veiculos.map(v => {
    const st = statusVeiculo(v.placa); const cor = st === 'atrasado' ? 'var(--danger)' : (st === 'analise' ? 'var(--warning)' : 'var(--success)');
    const isMercosul = /^[A-Z]{3}[0-9][A-Z][0-9]{2}$/.test(v.placa); const classePlaca = isMercosul ? 'mercosul' : 'antiga'; const nomeTopo = isMercosul ? 'BRASIL' : 'TRANSMARINA';
    const so = statusVeiculoOp(v.placa), bl = so.st === 'BLOQUEADO', rs = so.st === 'RESTRITA';
    return `<div class="placa-veiculo ${classePlaca}${bl ? ' parado' : rs ? ' restrita' : ''}" onclick="selecionarVeiculo('${v.placa}')"${bl || rs ? ` title="${escAttr(so.motivo)}"` : ''}><div class="placa-status-dot" style="background:${cor}"></div><div class="placa-topo">${nomeTopo}</div><div class="placa-numero">${v.placa}</div>${bl ? '<div class="placa-parado">BLOQUEADO</div>' : rs ? '<div class="placa-parado restrita">RESTRITA</div>' : ''}</div>`;
  }).join('');
  
  wrap.innerHTML = htmlBotaoAdd + htmlVeiculos;
}

function selecionarVeiculo(placa) { veiculoSel = placa; document.getElementById('manutDetalheWrap').dataset.placa = ''; document.getElementById('manutListaWrap').style.display = 'none'; document.getElementById('manutDetalheWrap').style.display = 'block'; renderDetalhe(); }

/* Última manutenção de cada caminhão/serviço: um índice montado de uma vez (antes: varria o histórico inteiro a cada pergunta, centenas de vezes por tela). */
let _ultIdx = null;
function ultimaManut(placa, tipo) {
  const arr = db.manutencoes;
  if (!_ultIdx || _ultIdx.arr !== arr || _ultIdx.n !== arr.length) {
    const m = {}, t = {};
    for (const x of arr) { if (x.descricao === 'Registro de KM') continue; const k = x.placa + '|' + x.tipo, ts = new Date(x.data).getTime(), v = isNaN(ts) ? -Infinity : ts;
      if (!(k in m) || v > t[k]) { m[k] = x; t[k] = v; } }
    _ultIdx = { arr, n: arr.length, m };
  }
  return _ultIdx.m[placa + '|' + tipo] || null;
}
function calcularLimite(placa, tipo) {
  garantirLimites(placa); const cfg = db.limites[placa][tipo]; if (!cfg) return null;
  const ult = ultimaManut(placa, tipo); if (!ult) return { temUltima: false, cfg };
  const kmB = cfg.modo !== 'meses' ? kmBase(ult) : null;
  return { temUltima: true, ultima: ult, limiteKm: cfg.modo !== 'meses' && kmB !== null ? kmB + Number(cfg.km) : null, limiteData: cfg.modo !== 'km' ? (TEMPO_EM_DIAS.includes(tipo) ? addDias(ult.data, Number(cfg.meses)) : addMeses(ult.data, Number(cfg.meses))) : null, cfg };
}
function verificarAlerta(placa, tipo) {
  const info = calcularLimite(placa, tipo); if (!info) return null;
  if (!info.temUltima) return { deveAlertar: true, semHistorico: true, info };
  const v = db.veiculos.find(x => x.placa === placa); const kmAtual = v ? v.kmAtual : 0; const hoje = hojeISO();
  let excedKm = false, excedTempo = false;
  if (info.limiteKm !== null && kmAtual >= info.limiteKm) excedKm = true;
  if (info.limiteData !== null && hoje >= (AVISAR_ANTES[tipo] ? addDias(info.limiteData, -AVISAR_ANTES[tipo]) : info.limiteData)) excedTempo = true;
  let deveAlertar = info.cfg.modo === 'km' ? excedKm : (info.cfg.modo === 'meses' ? excedTempo : (excedKm || excedTempo));
  return { deveAlertar, excedKm, excedTempo, info, kmAtual, hoje };
}

function sincronizarAlertas(bgSync = true) {
  const paraAdicionar = [], idsParaRemover = [];
  for (const v of db.veiculos) {
    for (const tipo of TIPOS_RASTREADOS) {
      if (tipo === 'abastecimento') continue; 
      
      const check = verificarAlerta(v.placa, tipo);
      const abertoExistente = db.alertas.find(a => a.placa === v.placa && a.tipo === tipo && a.status !== 'resolvido');
      if (check && check.deveAlertar) {
        if (!abertoExistente) {
          const resolvidos = db.manutencoes.filter(m => m.placa === v.placa && m.tipo === tipo && m.descricao !== 'Registro de KM').sort((a,b) => new Date(b.data) - new Date(a.data));
          const ultResolvido = resolvidos[0];
          let deveRecriar = true;
          if (ultResolvido) deveRecriar = db.manutencoes.some(m => m.placa === v.placa && m.tipo === tipo && m.data >= ultResolvido.data);
          
          if (deveRecriar) paraAdicionar.push({ id: gerarId(), placa: v.placa, tipo, status: 'ativo', dataAnalise: null, dataResolucao: null, classificadoPor: 'Sistema (automático)', notificadosLista: '' });
        }
      } else if (abertoExistente && abertoExistente.status === 'ativo') {
        idsParaRemover.push(abertoExistente.id);
      }
    }
  }
  if (paraAdicionar.length === 0 && idsParaRemover.length === 0) return;
  db.alertas = db.alertas.filter(a => !idsParaRemover.includes(a.id)); 
  db.alertas.push(...paraAdicionar); 
  salvarCache();
  
  notificarNovosAlertas(); 

  if (bgSync) { execBackground(async () => { try { await apiPost('syncAlertas', { adicionar: paraAdicionar, remover: idsParaRemover }); } catch(e) { for (const id of idsParaRemover) await apiPost('deleteAlerta', { id }); for (const a of paraAdicionar) await apiPost('addAlerta', a); } }, 'Falha oculta na sincronização de alertas'); }
}

function renderDetalhe() {
  const placa = veiculoSel; const v = db.veiculos.find(x => x.placa === placa); if (!v) return;
  garantirLimites(placa); 
  
  const msAll = db.manutencoes.filter(m => m.placa === placa).sort((a, b) => new Date(b.data) - new Date(a.data));
  const msUi = msAll.filter(m => m.descricao !== 'Registro de KM');
  const msReais = msAll.filter(m => m.descricao !== 'Registro de KM');
  const total = msReais.reduce((s, m) => s + m.valor, 0); 
  const agends = db.agendamentos.filter(a => a.placa === placa); const cfg = db.limites[placa];
  
  const proximoLimiteTexto = (tipo) => {
    const info = calcularLimite(placa, tipo); if (!info || !info.temUltima) return 'Sem histórico';
    
    let txtKm = '';
    let txtData = '';
    
    if (info.limiteKm !== null) {
        const faltaKm = info.limiteKm - v.kmAtual;
        txtKm = faltaKm >= 0 ? `${fmtKm(info.limiteKm)} (faltam ${fmtKm(faltaKm)})` : `${fmtKm(info.limiteKm)} (excedido há ${fmtKm(-faltaKm)})`;
    }
    
    if (info.limiteData !== null) {
        const hojeObj = new Date(hojeISO() + 'T00:00:00');
        const limiteObj = new Date(info.limiteData + 'T00:00:00');
        const diffDias = Math.round((limiteObj - hojeObj) / (1000 * 60 * 60 * 24));
        
        if (diffDias >= 0) {
            txtData = `${fmtData(info.limiteData)} (faltam ${diffDias} dias)`;
        } else {
            txtData = `${fmtData(info.limiteData)} (excedido há ${-diffDias} dias)`;
        }
    }
    
    if (info.cfg.modo === 'km') return txtKm;
    if (info.cfg.modo === 'meses') return txtData;
    
    if (txtKm && txtData) return `${txtKm} ou ${txtData}`;
    return txtKm || txtData || '-';
  };
  
  const cardsTipos = TIPOS_RASTREADOS.map(t => { const ult = ultimaManut(placa, t); return `<div class="kpi"><div class="label">${LABEL_ULTIMA[t]}</div><div class="value" style="font-size:15px;">${ult ? fmtData(ult.data) + (SO_TEMPO.includes(t) ? '' : ' · ' + fmtKmServ(ult.km)) : 'Sem registro'}</div></div>`; }).join('');
  const perfil = GF.perfil(); const isAdmin = perfil !== "mecanico";
  const isMercosul = /^[A-Z]{3}[0-9][A-Z][0-9]{2}$/.test(placa); const classePlaca = isMercosul ? 'mercosul' : 'antiga'; const nomeTopo = isMercosul ? 'BRASIL' : 'TRANSMARINA';

  const ultRegistro = msAll[0];
  const kmHoverTexto = (ultRegistro && ultRegistro.km > 0) ? fmtKm(ultRegistro.km) : '0 km';
  const dataHover = ultRegistro ? `Última alteração: ${fmtData(ultRegistro.data)}\nKM: ${kmHoverTexto}\nResponsável: ${ultRegistro.nome}` : 'Nenhum histórico registrado';

  // Pendências do caminhão (vencidas, em andamento e agendadas) — aparece para o mecânico, que não vê as caixas de configuração
  let htmlPendencias = '';
  if (!isAdmin) {
    const alsV = db.alertas.filter(a => a.placa === placa && a.status !== 'resolvido' && a.tipo !== 'Registro de KM');
    const agsV = db.agendamentos.filter(ag => ag.placa === placa && !alsV.some(a => normPeca(a.tipo) === normPeca(ag.tipo === 'outro' ? (ag.descricao || 'outro') : ag.tipo)));
    const hojeL = hojeLocal();
    const ordem = { atrasado: 0, andamento: 1, pendente: 2 };
    const itens = [
      ...alsV.map(a => { const g = grupoAlerta(a); return { o: ordem[g], c: CRITS[critDe('alerta', a)].n, html: montarCardAlerta(a) }; }),
      ...agsV.map(ag => { const atras = ag.dataPrevista && ag.dataPrevista < hojeL; return { o: atras ? 0 : 2, c: CRITS[critDe('agend', ag)].n, html: atras ? montarCardAgAtrasado(ag) : montarCardAgPendente(ag) }; })
    ].sort((x, y) => (x.c - y.c) || (x.o - y.o));
    htmlPendencias = `<div class="pend-grid"><div class="card"><h2>⚠️ O que precisa ser feito neste caminhão</h2>${itens.length ? itens.map(i => i.html).join('') : '<p class="empty" style="padding:12px;">Nada pendente neste caminhão. ✅</p>'}</div>${montarCardOcorrencias(placa)}</div>`;
  }

  // Monta as linhas do histórico exibindo o KM normalmente (ou 0 km)
  const linhasHistoricoHtml = msUi.map(m => {
    const colKm = '<div class="h-km-rot" style="font-size: 10px; color: var(--dim); text-transform: uppercase;">Apurado com</div><div style="font-weight: 600;">' + fmtKmServ(m.km) + '</div>';
    const cl = m.tipo === 'abastecimento' ? '' : tagClasse(classeDe(m));
    const nota = (m.nota ? ` <button type="button" class="btn-nota" title="Ver a foto da nota" onclick="verNota('${escAttr(m.nota)}', '${escAttr(nomeManutencao(m))}')">🧾 Nota</button>` : '')
      + (m.garantia ? ` <button type="button" class="btn-nota" title="Ver a foto da garantia" onclick="verNota('${escAttr(m.garantia)}', '${escAttr(nomeManutencao(m))}', 'Garantia')">🛡️ Garantia</button>` : '');
    const qq = m._abs ? (m.nome ? 'Lançado por ' + m.nome : '') : quemQuando(m, 'Lançado');
    const pcs = m._abs || typeof Almox === 'undefined' ? [] : Almox.movs().filter(x => String(x.manutencaoId) === String(m.id) && x.tipo === 'SAIDA').map(x => { const p = Almox.porId(x.pecaId); return (p ? p.nome.toUpperCase() : 'peça') + (Number(x.quantidade) !== 1 ? ' ×' + Almox.num(x.quantidade) : ''); });
    const origemNota = [m.notaNum ? '🧾 Nota ' + m.notaNum : (m.lote ? '🧾 Lançado junto com outros serviços' : ''), nomeAlto(m.oficina), pcs.length ? '🔩 ' + pcs.join(', ') + (m.valorPecas > 0 ? ' (' + fmtMoeda(m.valorPecas) + ' no valor)' : '') : '', m.desconto > 0 ? '🏷️ Desconto da nota ' + fmtMoeda(m.desconto) + ' (sem ele: ' + fmtMoeda(m.valor + m.desconto) + ')' : ''].filter(Boolean).join(' · ');
    // no celular cada linha vira um cartão (CSS): nome e valor em cima, data e KM embaixo, depois obs, quem lançou e os botões
    return `<tr><td class="h-tipo"><span class="h-nome">${nomeManutencao(m)}</span><div class="hist-tags">${cl}${nota}</div><div class="h-quem">${qq ? `<div class="quem-quando">👤 ${escHtml(qq)}</div>` : ''}${origemNota ? `<div class="quem-quando">${escHtml(origemNota)}</div>` : ''}</div></td><td class="h-data">${fmtData(m.data)}</td><td class="h-km">${colKm}</td><td class="h-val">${fmtMoeda(m.valor)}</td><td class="h-obs">${m.observacao || '-'}</td><td class="h-acao"><button class="btn secondary small" onclick="editarManutencao('${m.id}')">Editar</button> </td></tr>`;
  }).join('');

  // a tela é refeita inteira (histórico antigo chegou, algo foi salvo…): a pesquisa do mesmo caminhão continua escrita e valendo
  const wrapH = document.getElementById('manutDetalheWrap'), buscaH = document.getElementById('filtroHistorico'), guardaH = buscaH && wrapH.dataset.placa === placa && buscaH.value ? { v: buscaH.value, foco: document.activeElement === buscaH, i: buscaH.selectionStart, f: buscaH.selectionEnd } : null;
  wrapH.dataset.placa = placa;
  wrapH.innerHTML = `
    <button class="back-btn" onclick="renderManutTab()">⬅ Voltar para a lista de Caminhões</button>
    <div class="card">
      <div class="row" style="justify-content:space-between; align-items:center;">
        <div class="veiculo-header-info">
          <div class="placa-veiculo ${classePlaca}" style="cursor:default; margin:0;"><div class="placa-topo">${nomeTopo}</div><div class="placa-numero">${placa}</div></div>
          
          <div class="veiculo-km-box" title="${dataHover}">
            <span class="veiculo-km-label">Km atual:</span> 
            <span class="veiculo-km-valor">${fmtKm(v.kmAtual)}</span>
            ${v.kmDefeito === 'SIM' ? '<div class="km-rastreador">🛰️ Pelo rastreador (hodômetro com defeito)</div>' : ''}
            <div style="font-size:10px; color:var(--dim); margin-top:2px;">ℹ️ Passe o mouse para ver detalhes</div>
          </div>
        </div>
        <div class="veiculo-acoes" style="display:flex; gap:8px; flex-wrap:wrap;">
          ${v.paradoDesde ? (v.paradoOrigem === 'checklist' && GF.perfil() !== 'mecanico' ? `<button class="btn success" onclick="revogarBloqueioGF('${placa}')">✅ Revogar bloqueio</button>` : `<button class="btn success" onclick="alternarParado('${placa}')">✅ Liberar caminhão</button>`) : `<button class="btn secondary btn-parar" onclick="alternarParado('${placa}')">🚫 Marcar como parado</button>`}
          ${isAdmin ? `<button class="btn secondary" onclick="abrirModalKm('${placa}')">Atualizar KM</button>` : ''}
          ${App.sessao && App.sessao.chefe ? '' : `<button class="btn secondary" onclick="Motorista.lancarDefeitos({ placa: '${placa}', aoSalvar: renderTelaAtual })" title="Um ou vários defeitos: ficam como os relatados pelos motoristas">⚠️ Lançar defeito</button>`}
          <button class="btn" onclick="abrirLancarManut({ placa: '${placa}' })" title="Um ou vários serviços, com mão de obra, peças e a nota da oficina">🔧 Lançar manutenção</button>
        </div>
      </div>
      ${faixaSituacao(placa, v)}
    </div>
    ${htmlPendencias}
    ${isAdmin ? montarCardOcorrencias(placa, true) : ''}
    ${isAdmin ? `<div class="grid-cards"><div class="kpi"><div class="label">Total gasto</div><div class="value">${fmtMoeda(total)}</div></div><div class="kpi"><div class="label">Nº manutenções</div><div class="value">${msReais.length}</div></div>${cardsTipos}</div>` : ''}
    ${isAdmin ? `<div class="card"><h2>Configuração de alertas</h2><div class="alert-config-container">${TIPOS_RASTREADOS.map(tipo => `<div class="limitbox"><div style="font-weight:bold;margin-bottom:8px;">${TIPOS[tipo]}</div><div class="row"${SO_TEMPO.includes(tipo) ? ' hidden' : ''}><div class="field"><label>Critério</label><select onchange="atualizarCfg('${placa}','${tipo}','modo',this.value)"><option value="km" ${cfg[tipo].modo === 'km' ? 'selected' : ''}>Somente km</option><option value="meses" ${cfg[tipo].modo === 'meses' ? 'selected' : ''}>Somente ${unTempo(tipo)}</option><option value="km_e_meses" ${cfg[tipo].modo === 'km_e_meses' ? 'selected' : ''}>O que vencer primeiro</option></select></div></div><div class="row" style="margin-top:8px;"><div class="field"${SO_TEMPO.includes(tipo) ? ' hidden' : ''}><label>A cada (km)</label><input type="number" min="0" value="${cfg[tipo].km}" onchange="atualizarCfg('${placa}','${tipo}','km',this.value)"></div><div class="field"><label>A cada (${unTempo(tipo)})</label><input type="number" min="0" value="${cfg[tipo].meses}" onchange="atualizarCfg('${placa}','${tipo}','meses',this.value)"></div></div><div style="margin-top:8px;font-size:12px;color:var(--dim);">Próximo: <b style="color:var(--text)">${proximoLimiteTexto(tipo)}</b></div></div>`).join('')}</div></div>` : ''}
    
    <div class="card">
      <div class="header-tabela"><h2>Histórico</h2><input type="text" id="filtroHistorico" placeholder="🔎 Pesquisar manutenção..." oninput="filtrarHistorico()"></div>
      
      <!-- AQUI É ONDE ENVELOPAMOS A TABELA PARA O CELULAR ROLAR -->
      <div class="tabela-responsiva">
        <table id="tabelaHistorico">
          <thead><tr><th>Tipo</th><th>Data</th><th>KM Registrado</th><th>Valor</th><th>Obs</th><th>Ações</th></tr></thead>
          <tbody>
            ${linhasHistoricoHtml || `<tr class="h-vazio"><td colspan="6"><div class="empty" style="padding:18px 10px">${typeof App !== 'undefined' && App.precisaHistorico('') ? 'Nenhuma manutenção nos últimos meses (as mais antigas estão no botão abaixo).' : 'Nenhuma manutenção lançada neste caminhão ainda.'} Use <b>🔧 Lançar manutenção</b> para registrar um serviço (com ou sem nota).</div></td></tr>`}
          </tbody>
        </table>
      </div>
      ${(typeof App !== 'undefined' && App.precisaHistorico && App.precisaHistorico('')) ? `<div class="hist-mais"><button class="btn small secondary" type="button" onclick="App.pedirHistorico('', true)">Carregar histórico anterior a ${fmtData(App.hist.inicio)}</button></div>` : ''}
    </div>
    ${(isAdmin && agends.length) ? `<div class="card"><h2>Agendadas</h2><div class="tabela-responsiva"><table><thead><tr><th>Tipo</th><th>Previsão</th><th>Valor</th><th>Obs</th><th>Ações</th></tr></thead><tbody>${agends.map(g => `<tr title="👤 Registrado por: ${g.nome || 'Não identificado'}"><td><span class="h-nome">${nomeManutencao(g)}</span>${resumoPecasAg(g)}</td><td>${g.dataPrevista ? fmtData(g.dataPrevista) : '-'}</td><td>${g.valor ? fmtMoeda(g.valor) : '-'}</td><td>${g.observacao || '-'}</td><td><button class="btn success small" onclick="resolverAgendamento('${g.id}')">Resolvido</button> <button class="btn secondary small" onclick="editarAgendamento('${g.id}')">Editar</button> ${isAdmin ? `<button class="btn danger small" onclick="cancelarAgendamento('${g.id}')">Cancelar</button>` : ''}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    ${isAdmin ? `<div class="zona-perigo veic"><button type="button" class="btn-perigo" onclick="excluirVeiculo('${placa}')">🗑 Excluir o caminhão ${placa} e todo o histórico dele</button></div>` : ''}
  `;
  if (guardaH) { const n = document.getElementById('filtroHistorico'); n.value = guardaH.v; filtrarHistorico(); if (guardaH.foco) { n.focus({ preventScroll: true }); try { n.setSelectionRange(guardaH.i, guardaH.f); } catch (e) { /* ok */ } } }
}

function atualizarCfg(placa, tipo, campo, valor) { garantirLimites(placa); if (campo === 'modo') db.limites[placa][tipo].modo = valor; else db.limites[placa][tipo][campo] = Number(valor) || 0; salvarCache(); renderDetalhe(); sincronizarAlertas(false); execBackground(async () => { await apiPost('updateLimite', { placa, tipo, modo: db.limites[placa][tipo].modo, km: db.limites[placa][tipo].km, meses: db.limites[placa][tipo].meses }); }, 'Erro configuração'); }

function abrirModalKm(placa) { veiculoSel = placa; const v = db.veiculos.find(x => x.placa === placa); document.getElementById('kmAtualInput').value = v.kmAtual > 0 ? Number(v.kmAtual).toLocaleString('pt-BR') : ''; document.getElementById('errKmAtual').textContent = ''; document.getElementById('kmDefeito').checked = v.kmDefeito === 'SIM'; openModal('modalKm'); }
/** Marca/desmarca o hodômetro com defeito (grava na hora). */
function marcarKmDefeito(cx) {
  const placa = veiculoSel, sim = cx.checked, v = db.veiculos.find(x => x.placa === placa); if (!v) return;
  const bruto = (((typeof App !== 'undefined' && App.dados) || {}).veiculos || []).find(x => String(x.placa).trim().toUpperCase() === placa), por = on => { v.kmDefeito = on ? 'SIM' : ''; if (bruto) bruto.kmDefeito = v.kmDefeito; salvarCache(); };
  por(sim); renderDetalhe(); toast(sim ? placa + ': o KM vem só do rastreador.' : placa + ': o KM do painel voltou a valer.');
  execBackground(async () => { try { await apiPost('marcarKmDefeito', { placa, sim }); } catch (e) { por(!sim); cx.checked = !sim; renderDetalhe(); throw e; } }, 'Não foi possível mudar');
}

async function salvarKmAtual() {
  const input = document.getElementById('kmAtualInput'); const val = parseNumeroBR(input.value);
  if (isNaN(val) || val <= 0) { input.classList.add('err'); return; }
  const validacao = validarSaltoKm(veiculoSel, val, hojeISO(), true);
  if (validacao) {
     if (validacao.erro) return toast(validacao.msg, true);
     if (validacao.alerta) { const quer = await confirmarCustom('Atenção ao KM', validacao.msg); if (!quer) return; }
  }
  closeModal('modalKm'); const v = db.veiculos.find(x => x.placa === veiculoSel); if (v) v.kmAtual = val;
  
  const nomeUsuario = (GF.nome()) + " (em " + dataHoraAtual() + ")";
  const registro = { id: gerarId(), placa: veiculoSel, tipo: 'outro', descricao: 'Registro de KM', km: val, data: hojeISO(), valor: 0, observacao: 'Atualização rápida do painel', nome: nomeUsuario };
  db.manutencoes.push(registro);
  
  salvarCache(); renderDetalhe(); sincronizarAlertas(false); toast('Sincronizando KM...');
  execBackground(async () => { await apiLote([acaoLote('addManutencao', registro), acaoLote('updateKmVeiculo', { placa: registro.placa, kmAtual: val })]); }, 'Erro ao salvar KM');
}

/* ---------- Classificação (preventiva, corretiva…) e criticidade (parar, cautela, normal) ---------- */
const CLASSES = { PREV: 'PREV · Preventiva', 'CORR-NP': 'CORR-NP · Corretiva não planejada', 'CORR-PL': 'CORR-PL · Corretiva planejada', PRED: 'PRED · Preditiva', DET: 'DET · Detectiva', SIN: 'SIN · Sinistro / avaria' };
const CLASSE_CURTA = { PREV: 'Preventiva', 'CORR-NP': 'Corretiva não planejada', 'CORR-PL': 'Corretiva planejada', PRED: 'Preditiva', DET: 'Detectiva', SIN: 'Sinistro' };
const CLASSE_ANTIGA = { preventiva: 'PREV', corretiva: 'CORR-PL', emergencial: 'CORR-NP', preditiva: 'PRED' };
const CRITS = { P1: { n: 0, t: 'P1 · Parada imediata', c: 'Crítica', ic: '🔴', cls: 'p1' }, P2: { n: 1, t: 'P2 · Urgente (até 24h)', c: 'Alta', ic: '🟠', cls: 'p2' },
  P3: { n: 2, t: 'P3 · Programada (até 7 dias)', c: 'Média', ic: '🟡', cls: 'p3' }, P4: { n: 3, t: 'P4 · Pode esperar (até 30 dias)', c: 'Baixa', ic: '🟢', cls: 'p4' } };
const CRIT_ANTIGA = { parar: 'P1', cautela: 'P2', normal: 'P3' };
function normClasse(x) { const c = String(x || ''); return CLASSE_ANTIGA[c.toLowerCase()] || (CLASSES[c.toUpperCase()] ? c.toUpperCase() : ''); }
function normCrit(x) { const c = String(x || ''); return CRIT_ANTIGA[c.toLowerCase()] || (CRITS[c.toUpperCase()] ? c.toUpperCase() : ''); }
function classeDe(m) { return normClasse(m && m.classe) || (TIPOS_RASTREADOS.includes(m && m.tipo) ? 'PREV' : 'CORR-PL'); }
function tagClasse(c) { return `<span class="classe-tag ${String(c).toLowerCase()}" title="${escAttr(CLASSES[c] || c)}">${escHtml(c)}</span>`; }
/** Criticidade de um item pendente: a escolhida; se ninguém escolheu, uma sugestão (que não bloqueia o caminhão). */
function critDe(kind, x) {
  const c = normCrit(x && x.criticidade); if (c) return c;
  if (kind === 'ocorrencia') return /sim/i.test(x.restringeCirculacao || '') || String(x.prioridade || '').toUpperCase() === 'ALTA' ? 'P2' : 'P3';
  if (kind === 'alerta') return x.status !== 'resolvido' && grupoAlerta(x) === 'atrasado' ? 'P3' : 'P4';
  return 'P3';
}
/* ---------- Situação do caminhão: BLOQUEADO (P1 ou parado) · RESTRITA (P2) · DISPONÍVEL ---------- */
function osAbertas() { return (((typeof App !== 'undefined' && App.dados) || {}).os || []).filter(o => ['ABERTA', 'EM_ATENDIMENTO', 'AGUARDANDO_PECA'].includes(o.status)); }
function statusVeiculoOp(placa) {
  const v = db.veiculos.find(x => x.placa === placa); let st = 'DISPONIVEL', motivo = '';
  const sobe = (s2, m) => { if (st === 'BLOQUEADO' || (st === 'RESTRITA' && s2 === 'RESTRITA')) return; st = s2; motivo = m; };
  if (v && v.paradoDesde) sobe('BLOQUEADO', 'Parado desde ' + fmtQuando(v.paradoDesde) + (v.paradoPor ? ' · ' + v.paradoPor : ''));
  osAbertas().filter(o => o.placa === placa).forEach(o => { const c = normCrit(o.criticidade); if (c === 'P1') sobe('BLOQUEADO', o.numero + ' (P1)'); else if (c === 'P2') sobe('RESTRITA', o.numero + ' (P2)'); });
  const exp = (lista, nome) => lista.forEach(x => { const c = normCrit(x.criticidade); if (c === 'P1') sobe('BLOQUEADO', nome(x) + ' (P1)'); else if (c === 'P2') sobe('RESTRITA', nome(x) + ' (P2)'); });
  exp(ocorrenciasAbertas().filter(o => o.placa === placa), o => o.item);
  exp(db.agendamentos.filter(a => a.placa === placa), a => a.tipo === 'outro' ? a.descricao : nomeTipo(a.tipo));
  exp(db.alertas.filter(a => a.placa === placa && a.status !== 'resolvido'), a => nomeTipo(a.tipo));
  return { st, motivo };
}
/** Item (alerta/agendamento/ocorrência) que já está numa OS aberta. */
function osDoItem(ref, id) { return osAbertas().find(o => (Array.isArray(o.itens) ? o.itens : parseJsonSeguro(o.itens, [])).some(i => i.ref === ref && String(i.id) === String(id))) || null; }
function parseJsonSeguro(t, padrao) { try { const v = typeof t === 'string' ? JSON.parse(t || 'null') : t; return v == null ? padrao : v; } catch (e) { return padrao; } }
/** Ocorrências ainda abertas que este agendamento vai resolver. */
function ocsDoAg(ag) { const l = (ag && ag.ocorrenciaIds) || []; return l.length ? ocorrenciasAbertas().filter(o => l.includes(String(o.id))) : []; }
function agDaOc(id) { return db.agendamentos.find(a => (a.ocorrenciaIds || []).includes(String(id))) || null; }
function tagOsItem(ref, id) { let o = osDoItem(ref, id); if (!o && ref === 'agend') { const x = ocsDoAg(db.agendamentos.find(a => a.id === id)).find(q => osDoItem('oc', q.id)); if (x) o = osDoItem('oc', x.id); } return o ? `<span class="tag-os" title="Já está na ordem de serviço ${escAttr(o.numero)}">🧾 ${escHtml(o.numero)}</span>` : ''; }
/* ---------- Manutenção lançada pelo motorista: admin/master confere (com a foto da nota) e aprova ou recusa ---------- */
function manutMotoristaPendentes() { return (((typeof App !== 'undefined' && App.dados) || {}).manutMotorista || []).filter(x => x.status === 'PENDENTE').sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm))); }
function montarCardManutMotorista(x) {
  const val = Number(x.valor) > 0 ? ' · ' + fmtMoeda(Number(x.valor)) : '', km = Number(x.km) > 0 ? ' · ' + fmtKm(Number(x.km)) : '';
  return `<div class="alert-card pendente mm-card"><div class="alert-info"><div class="alert-title">${placaClicavel(x.placa)} 🔧 ${escHtml(x.servico)}</div>
    <div class="alert-sub">${fmtData(String(x.data).slice(0, 10))}${km}${val}${x.local ? ' · ' + escHtml(nomeAlto(x.local)) : ''}</div>
    <div class="alert-sub">Lançado por ${escHtml(x.motoristaNome || 'motorista')}${x.nota ? ' · 🧾 com nota' : ' · sem nota'}${x.garantia ? ' · 🛡️ com garantia' : ''}${x.obs ? ' — ' + escHtml(x.obs) : ''}</div></div>
    <div class="alert-actions">${x.nota ? `<button class="btn small secondary ver" onclick="verNota('${escAttr(x.nota)}','${escAttr(x.servico)}')">🧾 Nota</button>` : ''}${x.garantia ? `<button class="btn small secondary ver" onclick="verNota('${escAttr(x.garantia)}','${escAttr(x.servico)}','Garantia')">🛡️ Garantia</button>` : ''}<button class="btn small" onclick="abrirAprovarManut('${escAttr(x.id)}')">Conferir</button></div></div>`;
}
function abrirAprovarManut(id) {
  const x = manutMotoristaPendentes().find(m => m.id === id); if (!x) return toast('Esse lançamento já foi decidido.');
  atualizarDatalistServicos(); const serv = h('input', { type: 'text', value: x.servico, maxlength: 80 }), km = h('input', { type: 'text', inputmode: 'numeric', value: Number(x.km) > 0 ? Number(x.km).toLocaleString('pt-BR') : '' });
  const valor = h('input', { type: 'text', inputmode: 'decimal', value: Number(x.valor) > 0 ? Number(x.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '' });
  const classe = h('select', {}, ...Object.keys(CLASSES).map(k => h('option', { value: k, text: CLASSES[k] })));
  const ajusta = () => { const t = tipoDoTexto(serv.value.trim() || 'x', null); classe.value = TIPOS_RASTREADOS.includes(t.tipo) ? 'PREV' : 'CORR-PL'; }; ajusta(); serv.oninput = ajusta;
  const motivo = h('input', { type: 'text', maxlength: 200, placeholder: 'Obrigatório para recusar (o motorista vai ver)' });
  const fotoNota = x.nota ? h('button', { type: 'button', class: 'mm-nota', title: 'Ampliar a nota', onclick: () => verNota(x.nota, x.servico) }, h('img', { src: urlFotoDrive(x.nota, 640), alt: 'Foto da nota' }), h('small', { text: '🧾 Nota' })) : h('p', { class: 'hint', text: 'O motorista não mandou foto da nota.' });
  const fotoGar = x.garantia ? h('button', { type: 'button', class: 'mm-nota', title: 'Ampliar a garantia', onclick: () => verNota(x.garantia, x.servico, 'Garantia') }, h('img', { src: urlFotoDrive(x.garantia, 640), alt: 'Foto da garantia' }), h('small', { text: '🛡️ Garantia' })) : null;
  const fotoEl = fotoGar ? h('div', { class: 'mm-fotos' }, fotoNota, fotoGar) : fotoNota;
  const ok = h('button', { class: 'btn', type: 'button', text: '✅ Aprovar e pôr no histórico' }), nao = h('button', { class: 'btn danger secondary', type: 'button', text: 'Recusar' });
  const campo = (rot, el) => h('div', { class: 'field' }, h('label', { text: rot }), el);
  const corpo = h('div', { class: 'mm-conferir' }, fotoEl,
    h('p', { class: 'hint', text: x.placa + ' · lançado por ' + (x.motoristaNome || 'motorista') + ' em ' + fmtQuando(x.criadoEm) + (x.local ? ' · ' + nomeAlto(x.local) : '') + (x.obs ? ' — ' + x.obs : '') }),
    campo('Serviço ou peça', sugestoes(serv, fonteServicos, { nome: true })), h('div', { class: 'row' }, campo('KM', km), campo('Valor (R$)', valor), campo('Classificação', classe)),
    campo('Motivo (se for recusar)', motivo), h('div', { class: 'modal-actions' }, nao, ok));
  const m = abrirModal('Conferir manutenção do motorista', corpo); let divisao = null;
  const decidir = async aprovar => {
    const dados = { id, aprovar };
    if (aprovar) {
      const t = tipoDoTexto(serv.value.trim(), null); if (t.erro) return toast(t.erro, true); if (!serv.value.trim()) return toast('Diga qual foi o serviço.', true);
      const k = km.value.trim() ? parseNumeroBR(km.value) : 0; if (km.value.trim() && (isNaN(k) || k < 0)) return toast('KM inválido.', true);
      const vt = parseNumeroBR(valor.value) || 0;
      Object.assign(dados, { tipo: t.tipo === 'abastecimento' ? 'outro' : t.tipo, descricao: t.tipo === 'abastecimento' ? serv.value.trim() : t.descricao, km: k || 0, valor: vt, classe: classe.value });
      // "troca de óleo e filtro": vira uma manutenção por serviço; o valor é dividido entre elas
      if (t.varios) {
        const chave = t.varios.map(i => i.nome).join('|');
        if (!divisao || divisao.dataset.chave !== chave) {
          if (divisao) divisao.remove();
          divisao = h('div', { class: 'mm-divisao', dataset: { chave } }, h('p', { text: '✂️ Isso vai virar ' + t.varios.length + ' manutenções. Divida o valor (' + fmtMoeda(vt) + ') entre elas:' }),
            t.varios.map((i, n) => h('label', { class: 'mm-div-lin' }, h('span', { text: i.nome }), h('input', { type: 'text', inputmode: 'decimal', placeholder: 'R$', dataset: { n } }))));
          motivo.closest('.field').before(divisao); divisao.querySelector('input').focus(); return;
        }
        const vals = Array.from(divisao.querySelectorAll('input')).map(i => parseNumeroBR(i.value) || 0), soma = Math.round(vals.reduce((a, b) => a + b, 0) * 100) / 100;
        if (Math.abs(soma - vt) > 0.005) return toast('Os valores somam ' + fmtMoeda(soma) + ', mas o total é ' + fmtMoeda(vt) + '. Divida certinho.', true);
        dados.itens = t.varios.map((i, n) => ({ tipo: i.tipo, descricao: i.descricao, valor: vals[n], classe: TIPOS_RASTREADOS.includes(i.tipo) ? 'PREV' : classe.value }));
      }
      const ls = (dados.itens || [dados]).map(i => { const nome = i.tipo === 'outro' ? i.descricao : nomeTipo(i.tipo); return { tipo: i.tipo, nome, texto: nome }; }), ab = await perguntarAbate(x.placa, String(x.data).slice(0, 10), ls); if (!ab) return;
      const abater = [].concat(...ab); if (abater.length) dados.abater = abater;
    } else if (motivo.value.trim().length < 3) { motivo.focus(); return toast('Escreva o motivo da recusa.', true); }
    else dados.motivo = motivo.value.trim();
    const volta = resolverNaTela(dados.abater || []), nasTelas = st => { x.status = st; const y = ((App.dados || {}).manutMotorista || []).find(z => z.id === id); if (y) y.status = st; renderTelaAtual(); };
    Atras.gravar(m, () => { nasTelas(aprovar ? 'APROVADA' : 'RECUSADA'); toast(aprovar ? 'Aprovando…' : 'Recusando…'); return apiPost('decidirManutMotorista', dados, { mudo: true, manter: true }); },
      () => { nasTelas(aprovar ? 'APROVADA' : 'RECUSADA'); toast(aprovar ? 'Aprovada: já está no histórico do caminhão.' : 'Recusada. O motorista foi avisado.'); if (aprovar) App.recarregar(true); },
      () => { volta(); nasTelas('PENDENTE'); });
  };
  ok.onclick = () => decidir(true); nao.onclick = () => decidir(false);
}
function urlFotoDrive(id, tam) { return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w' + (tam || 1600); }
function verNota(id, leg, rot) { Visor.abrir([{ src: urlFotoDrive(id, 1600), leg: (rot || 'Nota') + ' · ' + leg }], 0); }
function sugerirClasse() {
  const t = tipoDoTexto(document.getElementById('mTipoInput').value.trim() || 'x', null), sel = document.getElementById('mClasse');
  if (sel && !sel.dataset.mexeu) sel.value = TIPOS_RASTREADOS.includes(t.tipo) ? 'PREV' : 'CORR-PL';
}
function chipCrit(kind, x, ref) {
  const c = CRITS[critDe(kind, x)], escolhida = !!String(x && x.criticidade || '');
  return `<button type="button" class="crit-chip ${c.cls}${escolhida ? '' : ' sugerida'}" title="${escolhida ? 'Criticidade' : 'Sugestão automática'} — toque para mudar" onclick="menuCrit(event,'${ref}','${escAttr(String(x.id))}')">${c.ic} ${c.t}</button>`;
}
function menuCrit(ev, ref, id) {
  ev.stopPropagation(); fecharMenuPlaca();
  const r = ev.currentTarget.getBoundingClientRect(), m = document.createElement('div'); m.id = 'menuPlaca'; m.className = 'menu-placa'; m.setAttribute('role', 'menu');
  m.innerHTML = '<div class="menu-placa-tit">Criticidade</div>' + Object.keys(CRITS).map(k => `<button type="button" role="menuitem" data-c="${k}">${CRITS[k].ic} ${CRITS[k].t}</button>`).join('');
  m.onclick = e => { const b = e.target.closest('button'); if (!b) return; fecharMenuPlaca(); definirCrit(ref, id, b.dataset.c); };
  document.body.appendChild(m);
  const w = m.offsetWidth, hgt = m.offsetHeight, x = Math.max(8, Math.min(r.left, innerWidth - w - 8)), y = r.bottom + 6 + hgt > innerHeight - 8 ? Math.max(8, r.top - hgt - 6) : r.bottom + 6;
  m.style.left = x + 'px'; m.style.top = y + 'px'; m.querySelector('button').focus();
  setTimeout(() => { document.addEventListener('pointerdown', fora_menuPlaca, true); document.addEventListener('keydown', esc_menuPlaca, true); }, 0);
}
function definirCrit(ref, id, crit) {
  const lista = ref === 'alerta' ? db.alertas : ref === 'agend' ? db.agendamentos : ((App.dados && App.dados.ocorrencias) || []);
  const x = lista.find(i => String(i.id) === String(id)); if (!x) return;
  const brutoLista = ref === 'alerta' ? (App.dados.alertas || []) : ref === 'agend' ? (App.dados.agendamentos || []) : [];
  const bruto = brutoLista.find(i => String(i.id) === String(id));
  const antes = x.criticidade; x.criticidade = crit; if (bruto) bruto.criticidade = crit;
  renderTelaAtual(); toast('Criticidade: ' + CRITS[crit].t + '.');
  execBackground(async () => { try { await apiPost('definirCriticidade', { ref, id, criticidade: crit }); } catch (e) { x.criticidade = antes; if (bruto) bruto.criticidade = antes; renderTelaAtual(); throw e; } }, 'Não foi possível mudar a criticidade');
}
function onModoChange() { const ag = document.getElementById('mModo').value === 'agendar'; manutTotalPecas(); document.getElementById('mLojaWrap').hidden = manutAbast || ag; document.getElementById('mLojaRot').textContent = 'Loja / oficina (onde foi feito)'; document.getElementById('mCritWrap').style.display = ag ? 'block' : 'none'; document.getElementById('mDataRealizadaWrap').style.display = ag ? 'none' : 'block'; document.getElementById('mDataPrevistaWrap').style.display = ag ? 'block' : 'none'; }

/** Pneu comprado/vindo na nota numa manutenção: abre o cadastro de pneus já preenchido (quantidade, marca, medida e montado
    neste caminhão), para entrar no controle de pneus sem lançar de novo. Do estoque: avisa para montar os que já estão cadastrados. */
function pneusDaManutencao(pecas, m) {
  if (typeof abrirModalPneu !== 'function') return;
  const nomeDe = l => (l.pecaId && typeof Almox !== 'undefined' && Almox.porId(l.pecaId) ? Almox.porId(l.pecaId).nome : l.nome) || '';
  const pn = pecas.filter(l => /\bpneus?\b/i.test(nomeDe(l)) || /pneu/i.test(String(l.categoria || '')));
  if (!pn.length) return;
  const novos = pn.filter(l => l.origem !== 'estoque'), qtd = novos.reduce((t, l) => t + Math.round(Number(l.qtdComprada) || Number(l.qtd) || 1), 0), usados = Math.min(qtd, novos.reduce((t, l) => t + Math.round(Number(l.qtd) || 1), 0));
  if (!novos.length) { toast('🛞 Pneu saiu do almoxarifado: monte-o no ' + m.placa + ' em Pneus, para o controle de km.'); return; }
  const txt = [nomeDe(novos[0]), m.observacao].join(' '), med = (txt.match(/\b(\d{3}\s*\/\s*\d{2}\s*R?\s*\d{2}(?:[.,]5)?)\b/i) || txt.match(/\b(\d{3}\s*\/\s*\d{2})\b/) || [])[1] || '';
  abrirModalPneu(null, { quantidade: Math.min(50, qtd), usados, marca: novos[0].marca || '', medida: med.replace(/\s+/g, ''), obs: 'Manutenção de ' + fmtData(m.data) + (m.oficina ? ' · ' + m.oficina : ''),
    placa: m.placa, km: m.km, aviso: '🛞 ' + qtd + (qtd > 1 ? ' pneus vieram' : ' pneu veio') + ' da manutenção do ' + m.placa + '. Confira marca, medida e posição e salve: assim ' + (qtd > 1 ? 'eles entram' : 'ele entra') + ' no controle de pneus sem lançar de novo.' });
}
/** Lojas e oficinas já usadas (manutenções, notas e compras do almoxarifado), para as sugestões ao digitar. */
function fonteLojas() {
  return nomesUnicos(db.manutencoes.map(m => m.oficina).concat(typeof Almox !== 'undefined' ? Almox.lojasUsadas() : []).filter(n => String(n || '').trim().toLowerCase() !== 'oficina'));
}
/** KM do caminhão num dia passado, pela Sascar (servidor). null se não tiver leitura perto daquele dia. */
async function kmDoDiaSascar(placa, data, opc) { try { const r = await apiPost('kmNoDia', { placa, data }, opc); return r && Number(r.km) > 0 ? r : null; } catch (e) { return null; } }
/** Serviços já usados (a lista que o GF monta) para as sugestões ao digitar. */
function fonteServicos() { return Array.from(document.querySelectorAll('#listaServicos option')).map(o => o.value).filter(Boolean); }
function abrirModalManut(placa, manut, modo) {
  veiculoSel = placa; manutEditId = manut ? manut.id : null;
  atualizarDatalistServicos(); { const t = document.getElementById('mTipoInput'); if (!t.closest('.ax-ac')) sugestoes(t, fonteServicos, { nome: true }); }
  document.getElementById('manutTitle').textContent = (manut ? 'Editar' : 'Marcar') + ' manutenção — ' + placa;
  document.getElementById('mModo').value = modo || 'realizada'; document.getElementById('mModo').disabled = !!manut; document.getElementById('mModo').title = manut ? 'Um lançamento já feito não vira agendamento (e vice-versa): exclua e lance de novo se precisar.' : '';
  let valTipo = ''; 
  if (manut) {
    if (manut.tipo === 'abastecimento') {
      valTipo = manut.descricao || 'Abastecimento';
    } else {
      valTipo = manut.tipo === 'outro' ? manut.descricao : (TIPOS[manut.tipo] || manut.tipo);
    }
  }
  document.getElementById('mTipoInput').value = valTipo; 
  // Se for edição e o KM for 0, mostra "0" em vez de deixar vazio
  document.getElementById('mKm').value = (manut && manut.km !== undefined && manut.km !== null && manut.km !== '') ? Number(manut.km).toLocaleString('pt-BR') : ''; 
  document.getElementById('mData').value = manut ? manut.data : hojeISO(); document.getElementById('mDataPrevista').value = ''; 
  document.getElementById('mValor').value = (manut && manut.valor > 0) ? Number(manut.valor).toLocaleString('pt-BR', {minimumFractionDigits: 2}) : ''; 
  document.getElementById('mObs').value = manut ? (manut.observacao || '') : '';
  { const lj = document.getElementById('mLoja'); if (!lj.closest('.ax-ac')) sugestoes(lj, fonteLojas, { nome: true }); lj.value = manut ? (manut.oficina || '') : ''; }
  { const sel = document.getElementById('mClasse'); delete sel.dataset.mexeu; sel.onchange = () => { sel.dataset.mexeu = '1'; };
    sel.value = manut ? classeDe(manut) : 'CORR-PL'; if (manut && manut.classe) sel.dataset.mexeu = '1'; if (!manut) sugerirClasse();
    document.getElementById('mCrit').value = (manut && normCrit(manut.criticidade)) || 'P3'; }
  // Peças usadas (almoxarifado): na edição volta o que já foi lançado; o campo valor passa a ser só o do serviço
  manutAbast = !!(manut && manut.tipo === 'abastecimento');
  const pecasIni = manut && !manutAbast && typeof Almox !== 'undefined' ? Almox.linhasDaManut(manut.id) : [];
  montarEditorPecasManut(pecasIni); manutAgResolvendo = null;
  if (manut && pecasIni.length) { const vs = maoDeObraDe(manut); document.getElementById('mValor').value = vs > 0 ? vs.toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : ''; }
  document.getElementById('mVirarNota').hidden = !!manut;
  // excluir fica longe do Salvar (embaixo, separado), e só para quem pode
  { const z = document.getElementById('manutPerigo'), pode = !!(manut && manut.id && !manut._abs) && GF.perfil() !== 'mecanico'; z.hidden = !pode;
    if (pode) document.getElementById('btnExcluirManut').onclick = async () => { if (await excluirManutencao(manut.id)) closeModal('modalManut'); }; }
  onModoChange(); const infoEdicao = document.getElementById('infoEdicao'); infoEdicao.textContent = manut ? ("👤 Última alteração: " + (manut.nome || "Não identificado")) : ("👤 Lançando como: " + (GF.nome())); openModal('modalManut');
}
let manutEditorPecas = null, manutAbast = false, manutAgResolvendo = null;
/** Quantidade × valor de uma, arredondado linha por linha como na NF-e (0,5 × 7,85 = 3,925 → 3,93). Igual ao _linhaR_ do servidor. */
function linhaR(q, v) { return Math.round((Number(q) || 0) * (Number(v) || 0) * 100 + 1e-6) / 100; }
/** Mão de obra de uma manutenção com peças = valor (sem o desconto da nota) − peças. Lançamentos antigos guardavam no valor só as peças do estoque e de
    outra loja (as que vieram na nota, às vezes já dentro do valor do serviço, às vezes não): aqui se descobre qual foi o caso. */
function maoDeObraDe(m) {
  const sai = typeof Almox !== 'undefined' ? Almox.movs().filter(x => String(x.manutencaoId) === String(m.id) && x.tipo === 'SAIDA') : [];
  const custo = o => sai.filter(o).reduce((t, x) => t + linhaR(x.quantidade, x.valorUnit), 0);
  const nota = custo(x => x.origem === 'nota'), fora = custo(x => x.origem !== 'nota'), valor = (Number(m.valor) || 0) + (Number(m.desconto) || 0), vp = Number(m.valorPecas) || 0;
  const r2 = x => Math.max(0, Math.round(x * 100) / 100);
  if (Math.abs(vp - (nota + fora)) < 0.1) return r2(valor - vp);         // já no jeito novo (ou sem peças da nota)
  const semFora = valor - (vp || fora);
  return r2(semFora >= nota - 0.005 ? semFora - nota : semFora);          // a nota estava dentro do valor? então tira; senão, o valor era só a mão de obra
}
/** Editor de peças do lançamento: em "Agendar" vira a lista de peças necessárias (não mexe no estoque, só avisa o que falta comprar). */
function montarEditorPecasManut(linhas) {
  manutEditorPecas = typeof Almox !== 'undefined' ? Almox.editorPecas({ linhas: linhas || [], aoMudar: manutTotalPecas, planejar: () => document.getElementById('mModo').value === 'agendar', oficina: () => document.getElementById('mLoja').value }) : null;
  limpar(document.getElementById('mPecas')); if (manutEditorPecas) document.getElementById('mPecas').append(manutEditorPecas.el);
}
/** Com peças lançadas, o valor digitado é o do serviço e o total (serviço + peças) aparece embaixo. */
function manutTotalPecas() {
  const ag = document.getElementById('mModo').value === 'agendar', wrap = document.getElementById('mPecasWrap'), tot = document.getElementById('mTotalPecas'), rot = document.getElementById('mValorRot');
  if (!wrap) return;
  wrap.hidden = manutAbast || !manutEditorPecas;
  if (manutEditorPecas) manutEditorPecas.atualizar();
  wrap.querySelector('label').textContent = ag ? 'Peças necessárias' : 'Peças usadas';
  const n = !wrap.hidden && manutEditorPecas ? manutEditorPecas.quantas() : 0, custo = n ? manutEditorPecas.custo() + manutEditorPecas.custoNota() : 0, serv = parseNumeroBR(document.getElementById('mValor').value) || 0;
  rot.textContent = n ? (ag ? 'Valor previsto do serviço / mão de obra (R$)' : 'Valor do serviço / mão de obra (R$)') : (ag ? 'Valor previsto (R$)' : 'Valor gasto (R$)');
  tot.hidden = !n || (ag && !custo); if (n) tot.textContent = (ag ? 'Previsão total: ' : 'Total da manutenção: ') + fmtMoeda(serv + custo) + (custo ? ' (serviço ' + fmtMoeda(serv) + ' + peças ' + fmtMoeda(custo) + ')' : '');
}
/** "Lançar a nota inteira": leva o que já foi digitado para a tela da nota com vários serviços. */
function manutParaNota(itens) {
  const g = id => document.getElementById(id).value, texto = g('mTipoInput').trim();
  const linhas = itens || (texto ? (Servicos.ler(texto).itens.length ? Servicos.ler(texto).itens.map(i => ({ texto: i.nome })) : [{ texto }]) : []);
  const ped = manutEditorPecas && manutEditorPecas.quantas() ? manutEditorPecas.obter() : null;
  if (ped && ped.linhas && linhas[0]) linhas[0].pecas = ped.linhas;
  closeModal('modalManut');
  abrirNotaServicos({ placa: veiculoSel, modo: g('mModo'), linhas, total: parseNumeroBR(g('mValor')) || 0, km: g('mKm').trim(), data: g('mData'), dataPrevista: g('mDataPrevista'), obs: g('mObs').trim(), criticidade: g('mCrit'), oficina: g('mLoja').trim(),
    aviso: itens ? '"' + texto + '" vai virar ' + itens.length + ' manutenções separadas. Confira e divida o valor entre elas.' : '' });
}

/* ---------- Nota (ou orçamento) com vários serviços ----------
   Um cabeçalho (data, KM, oficina, nº da nota, total) e uma linha por serviço. Cada linha vira uma manutenção separada;
   se o total da nota for informado, a soma das linhas tem que bater. Texto com vários serviços ("óleo e filtro") se divide sozinho. */
/** Lançar manutenção (um botão só): um ou vários serviços, cada um com a mão de obra e as peças; com ou sem nota da oficina.
    op.ocorrencia: resolvendo uma ocorrência do motorista — salva no histórico e resolve junto (ou só marca como resolvida). */
function abrirLancarManut(op) { return abrirNotaServicos(op); }
function abrirNotaServicos(op) {
  op = op || {}; atualizarDatalistServicos();
  const oc = op.ocorrencia || null;
  const edt = op.editar || null;      // { modo: 'manut' | 'agend' | 'concluir', reg, texto }: corrige um lançamento (ou conclui um agendamento) — um serviço só
  const placa = op.placa || (oc && oc.placa), v = db.veiculos.find(x => x.placa === placa);
  const oficinas = fonteLojas();
  const inp = (a) => h('input', Object.assign({ type: 'text', autocomplete: SEM_AUTOFILL, spellcheck: 'false', name: 'nt_' + Math.random().toString(36).slice(2, 8) }, a));
  const modo = h('select', { 'aria-label': 'Situação' }, h('option', { value: 'realizada', text: 'Já foi feito' }), h('option', { value: 'agendar', text: 'Agendar (ainda vai fazer)' }));
  modo.value = op.modo === 'agendar' && !oc ? 'agendar' : 'realizada';
  const data = inp({ type: 'date', value: op.data || hojeISO() }), dataPrev = inp({ type: 'date', value: op.dataPrevista || '' });
  const km = inp({ inputmode: 'numeric', placeholder: 'Vazio = KM da Sascar', title: 'Vazio: usa o KM da Sascar no dia do serviço; se não tiver leitura daquele dia, salva sem KM. Digite 0 para salvar sem KM.', value: op.km || '' });
  const oficina = inp({ maxlength: 60, placeholder: 'Ex.: Oficina do Zé', value: op.oficina || '' }), notaNum = inp({ maxlength: 30, placeholder: 'Se tiver', value: op.notaNum || '' });
  const total = inp({ inputmode: 'decimal', placeholder: 'Ex.: 1.850,00', title: 'Preenchendo, o sistema confere se a soma dos serviços bate com a nota', value: op.total ? Number(op.total).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '' });
  const desconto = inp({ inputmode: 'decimal', placeholder: 'Ex.: 49,04', title: 'Abate só do total da manutenção. O preço de cada peça continua o da nota.', value: op.desconto ? Number(op.desconto).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '' });
  const crit = h('select', { 'aria-label': 'Criticidade' }, Object.keys(CRITS).map(k => h('option', { value: k, text: CRITS[k].ic + ' ' + CRITS[k].t })));
  crit.value = op.criticidade || 'P3';
  const obs = inp({ maxlength: 500, placeholder: edt ? 'Opcional' : 'Opcional (vale para todos os serviços)', value: op.obs || '' });
  const campo = (rot, el, cls) => h('div', { class: 'field' + (cls ? ' ' + cls : '') }, h('label', { text: rot }), el);
  const fData = campo('Data *', data, 'nt-real'), fPrev = campo('Data prevista', dataPrev, 'nt-ag'), fKm = campo('KM do caminhão', km, 'nt-real'), fCrit = campo('Criticidade', crit, 'nt-ag'), fOfi = campo('Oficina / onde foi feito', typeof Almox !== 'undefined' ? Almox.acNome(oficina, () => oficinas) : oficina);
  const lista = h('div', { class: 'nt-linhas' }), rodape = h('div', { class: 'nt-soma' }), msg = h('div', { class: 'msg' });
  const salvar = h('button', { type: 'button', class: 'btn', text: 'Salvar' }), rows = [];
  const soResolver = oc ? h('button', { type: 'button', class: 'btn secondary', text: 'Só marcar como resolvida', title: 'Resolve a ocorrência e registra no histórico do caminhão, sem valor' }) : null;
  const parse = x => { const n = parseNumeroBR(x); return isNaN(n) ? 0 : n; };
  const ehAg = () => modo.value === 'agendar';
  // Editando, o texto que já estava lançado vale como está (não é separado nem cobrado de novo); se mudar, é lido como num lançamento novo.
  const lerServ = txt => {
    const t = txt.trim(), comoEsta = { itens: [{ tipo: edt && edt.reg.tipo, descricao: (edt && edt.reg.descricao) || '', nome: t }] };
    if (edt && edt.reg.tipo === 'outro' && /^Peças?: /.test(t)) return { itens: [{ tipo: 'outro', descricao: t, nome: t }] };
    const lr = Servicos.ler(t);
    if (edt && t === edt.texto.trim() && (lr.erro || lr.itens.length !== 1)) return comoEsta;
    return edt && !lr.erro && !lr.itens.length ? { itens: [{ tipo: 'outro', descricao: t, nome: t }] } : lr;
  };
  // Ocorrência resolvida só com peça (ex.: cadeado): serviço vazio, sem mão de obra, com peça embaixo. Vai para o histórico como "Peça: …".
  const soPeca = r => !!oc && !r.serv.value.trim() && !(parse(r.valor.value) > 0) && !!(r.ed && r.ed.quantas());
  // Cada serviço: mão de obra + peças. Com o total da nota preenchido, vale também a forma antiga: o valor do serviço já com as
  // peças que vieram na nota (aí elas não somam de novo). As peças do estoque ou compradas em outra loja somam sempre.
  const pecasNota = () => Math.round(rows.reduce((t, r) => t + (r.ed ? r.ed.custoNota() : 0), 0) * 100) / 100;
  const pecasFora = () => Math.round(rows.reduce((t, r) => t + (r.ed ? r.ed.custo() : 0), 0) * 100) / 100;
  // Desconto da nota: sai só do total. Vale sobre a mão de obra + peças da nota (sem elas, sobre as compradas em outra loja).
  const descNota = () => ehAg() ? 0 : Math.round(parse(desconto.value) * 100) / 100;
  const descBase = () => { const n = rows.reduce((t, r) => t + parse(r.valor.value), 0) + pecasNota(); return n > 0 ? Math.round(n * 100) / 100 : Math.round(rows.reduce((t, r) => t + (r.ed ? r.ed.custoCompra() : 0), 0) * 100) / 100; };
  const conferir = () => {
    const soma = Math.round(rows.reduce((t, r) => t + parse(r.valor.value), 0) * 100) / 100, tot = parse(total.value) + descNota(), pn = pecasNota();      // o total da nota já vem com o desconto tirado
    if (Math.abs(tot - soma) < 0.005) return { ok: true, separadas: false };
    if (pn > 0 && Math.abs(tot - soma - pn) < 0.005) return { ok: true, separadas: true };
    return { ok: false, separadas: false };
  };
  const atualizar = () => {
    fData.hidden = fKm.hidden = ehAg(); fPrev.hidden = fCrit.hidden = !ehAg(); fDesc.hidden = ehAg(); fModo.hidden = !!oc || !!edt; fOfi.querySelector('label').textContent = ehAg() ? 'Oficina / onde vai fazer' : 'Oficina / onde foi feito';
    rows.forEach(r => r.pintar());
    const soma = Math.round(rows.reduce((t, r) => t + parse(r.valor.value), 0) * 100) / 100, tot = parse(total.value), pn = pecasNota(), conta = conferir(), dn = descNota(), menos = dn ? ' − desconto ' + fmtMoeda(dn) : '';
    const dif = Math.round((tot + dn - soma - (conta.separadas || (pn && !conta.ok) ? pn : 0)) * 100) / 100;
    limpar(rodape); rodape.className = 'nt-soma';
    if (tot > 0) {
      if (conta.ok && !conta.separadas) { rodape.classList.add('ok'); rodape.append(h('span', { text: dn ? '✓ Serviços ' + fmtMoeda(soma) + menos + ' = total da nota (' + fmtMoeda(tot) + ').' : '✓ A soma dos serviços bate com o total da nota (' + fmtMoeda(tot) + ').' })); }
      else if (conta.ok) { rodape.classList.add('ok'); rodape.append(h('span', { text: '✓ Mão de obra ' + fmtMoeda(soma) + ' + peças da nota ' + fmtMoeda(pn) + menos + ' = total da nota (' + fmtMoeda(tot) + ').' })); }
      else {
        rodape.classList.add('ruim'); rodape.append(h('span', { text: (pn ? 'Mão de obra ' + fmtMoeda(soma) + ' + peças da nota ' + fmtMoeda(pn) + menos + ' = ' + fmtMoeda(soma + pn - dn) : 'Os serviços somam ' + fmtMoeda(soma) + (dn ? menos + ' = ' + fmtMoeda(soma - dn) : '')) + ' de ' + fmtMoeda(tot) + ' — ' + (dif > 0 ? (pn ? 'falta ' : 'falta dividir ') + fmtMoeda(dif) : 'passou ' + fmtMoeda(-dif)) + '.' }));
        const vazias = rows.filter(r => !r.valor.value.trim() && r.serv.value.trim());
        if (dif > 0 && vazias.length) rodape.append(h('button', { type: 'button', class: 'btn small secondary', text: vazias.length > 1 ? 'Dividir igual entre as ' + vazias.length + ' sem valor' : 'Pôr ' + fmtMoeda(dif) + ' na que está sem valor', onclick: () => {
          const cada = Math.floor(dif / vazias.length * 100) / 100; vazias.forEach((r, i) => { const vv = i === vazias.length - 1 ? Math.round((dif - cada * (vazias.length - 1)) * 100) / 100 : cada; r.valor.value = vv.toLocaleString('pt-BR', { minimumFractionDigits: 2 }); }); atualizar(); } }));
      }
    } else { const pf = pecasFora(), pcs = pn + pf;
      rodape.append(h('span', { text: (ehAg() ? 'Previsão: ' : 'Total: ') + fmtMoeda(soma + pcs - dn) + (pcs || dn ? ' (mão de obra ' + fmtMoeda(soma) + (pcs ? ' + peças ' + fmtMoeda(pcs) : '') + menos + ')' : '') + (rows.length > 1 ? ' em ' + rows.length + ' serviços' : '') + '.' })); }
    if (tot > 0 && pecasFora() > 0) rodape.append(h('small', { class: 'nt-fora', text: 'Fora da nota: ' + fmtMoeda(pecasFora()) + ' em peças do estoque ou de outra loja (somam no valor da manutenção).' }));
    if (dn > descBase() + 0.005) { rodape.className = 'nt-soma ruim'; rodape.append(h('small', { class: 'nt-fora', text: 'O desconto é maior que a mão de obra e as peças da nota (' + fmtMoeda(descBase()) + ').' })); }
    else if (dn && rows.length > 1) rodape.append(h('small', { class: 'nt-fora', text: 'O desconto é dividido entre os serviços, na proporção do valor de cada um. O preço das peças não muda.' }));
    const n = rows.filter(r => r.serv.value.trim()).length || rows.length;
    salvar.textContent = edt ? (edt.modo === 'concluir' ? 'Concluir e salvar' : 'Salvar alterações') : oc ? 'Salvar e resolver a ocorrência' : ehAg() ? (n > 1 ? 'Agendar ' + n + ' serviços' : 'Agendar serviço') : (n > 1 ? 'Salvar ' + n + ' manutenções' : 'Salvar manutenção');
  };
  const novaLinha = (l, depoisDe) => {
    l = l || {};
    const serv = inp({ maxlength: 80, placeholder: oc ? 'Vazio, se foi só a peça' : 'Ex.: Troca de óleo do motor', value: l.texto || '', 'aria-label': 'Serviço' });
    const valor = inp({ inputmode: 'decimal', placeholder: 'mão de obra', value: l.valor ? Number(l.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '', 'aria-label': 'Mão de obra deste serviço (R$)' });
    const classe = h('select', { 'aria-label': 'Tipo de manutenção' }, Object.keys(CLASSES).map(k => h('option', { value: k, text: CLASSES[k] })));
    const leitura = h('div', { class: 'nt-leitura' }), x = h('button', { type: 'button', class: 'ax-x', title: 'Tirar este serviço', 'aria-label': 'Tirar este serviço', text: '✕' });
    const ed = typeof Almox !== 'undefined' ? Almox.editorPecas({ linhas: l.pecas || [], aoMudar: () => { r.pintar(); atualizarRodape(); }, planejar: () => ehAg(), naNota: true, oficina: () => oficina.value, editando: !!edt && edt.modo === 'manut',
      origemInicial: () => { const i = rows.indexOf(r), com = rows.slice(0, i < 0 ? rows.length : i).reverse().concat(rows).find(o => o !== r && o.ed && o.ed.quantas()); return com ? com.ed.ultimaOrigem() : ''; } }) : null;      // 1ª peça de outro serviço: segue a opção já usada na nota
    const pecasBox = h('div', { class: 'nt-pecas' }, ed ? ed.el : null);
    const r = { serv, valor, classe, ed, el: null, mexeuClasse: false,
      ler: () => lerServ(serv.value),
      pintar: () => {
        const t = serv.value.trim(), lr = t ? r.ler() : null; limpar(leitura); leitura.className = 'nt-leitura';
        if (!t && soPeca(r)) { leitura.classList.add('ok'); const cp = ed.custo() + ed.custoNota(); leitura.textContent = '🔩 Só a peça, sem serviço' + (cp ? ' · ' + fmtMoeda(cp) : '') + '.'; }
        else if (!t) leitura.textContent = '';
        else if (lr.erro) { leitura.classList.add('ruim'); leitura.textContent = '⚠️ ' + lr.erro; }
        else if (edt && lr.itens.length > 1) { leitura.classList.add('ruim'); leitura.textContent = '⚠️ Aqui fica um serviço só. Deixe um e lance o outro em "Lançar manutenção".'; }
        else if (lr.itens.length > 1) { leitura.classList.add('info'); leitura.textContent = 'Vai separar em ' + lr.itens.length + ': ' + lr.itens.map(i => i.nome).join(' + '); }
        else if (lr.itens[0] && lr.itens[0].tipo === 'abastecimento') { leitura.classList.add('info'); leitura.textContent = '⛽ É abastecimento: ao salvar, abre a tela de abastecimento.'; }
        else if (lr.itens[0]) { const it = lr.itens[0], rast = TIPOS_RASTREADOS.includes(it.tipo); leitura.textContent = rast ? '✓ ' + it.nome + ' — zera o aviso de troca' : '→ ' + it.nome; if (rast) leitura.classList.add('ok');
          if (!r.mexeuClasse) classe.value = rast ? 'PREV' : (classe.value === 'PREV' ? 'CORR-PL' : classe.value); }
        pecasBox.hidden = !ed; if (ed) ed.atualizar();
        if (ed && ed.quantas() && !soPeca(r)) { const c = ed.custo() + ed.custoNota(), mo = parse(valor.value); if (c) leitura.append(h('span', { class: 'nt-pc', text: (t ? ' · ' : '') + 'mão de obra ' + fmtMoeda(mo) + ' + peças ' + fmtMoeda(c) + ' = ' + fmtMoeda(mo + c) })); }
      } };
    classe.value = l.classe || 'CORR-PL'; r.mexeuClasse = !!l.classe; classe.onchange = () => { r.mexeuClasse = true; };
    if (edt) x.style.visibility = 'hidden';      // um serviço só: não dá para tirar a linha
    // texto com vários serviços se divide em várias linhas ao sair do campo
    serv.addEventListener('blur', () => { if (edt) return; const lr = r.ler(); if (!lr.erro && lr.itens.length > 1) { serv.value = lr.itens[0].nome; let ant = r; lr.itens.slice(1).forEach(i => { ant = novaLinha({ texto: i.nome }, ant); }); atualizar(); toast('Separei em ' + lr.itens.length + ' serviços. Divida o valor entre eles.'); } });
    serv.addEventListener('input', atualizar); valor.addEventListener('input', atualizar);
    valor.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (edt) return obs.focus(); const i = rows.indexOf(r); if (rows[i + 1]) rows[i + 1].serv.focus(); else novaLinha(null, r).serv.focus(); atualizar(); } });
    r.el = h('div', { class: 'nt-linha' }, h('div', { class: 'nt-l1' }, h('span', { class: 'nt-n' }), sugestoes(serv, fonteServicos, { nome: true }), h('label', { class: 'nt-val' }, h('span', null, h('i', { class: 'nt-val-rot', text: 'Mão de obra ' }), 'R$'), valor), classe, x), leitura, pecasBox);
    x.onclick = () => { if (rows.length === 1) { serv.value = ''; valor.value = ''; atualizar(); return; } rows.splice(rows.indexOf(r), 1); r.el.remove(); numerar(); atualizar(); };
    if (depoisDe && depoisDe.el) { rows.splice(rows.indexOf(depoisDe) + 1, 0, r); depoisDe.el.after(r.el); } else { rows.push(r); lista.append(r.el); }
    numerar(); r.pintar();
    return r;
  };
  const atualizarRodape = () => { clearTimeout(atualizarRodape.t); atualizarRodape.t = setTimeout(atualizar, 0); };
  const numerar = () => rows.forEach((r, i) => { r.el.querySelector('.nt-n').textContent = (i + 1) + '.'; });
  (op.linhas && op.linhas.length ? op.linhas : [{}]).forEach(l => novaLinha(l));
  [total, desconto, modo].forEach(e => e.addEventListener(e === modo ? 'change' : 'input', atualizar));
  const fModo = campo('Situação', modo), fDesc = campo(edt ? 'Desconto (R$)' : 'Desconto da nota (R$)', desconto, 'nt-desc');
  const ocBox = oc ? h('div', { class: 'nt-oc', role: 'note' }, h('span', { class: 'nt-oc-ic', text: '🔧' }), h('div', null, h('b', { text: 'Resolvendo a ocorrência: ' + (oc.item || 'problema relatado') }), oc.descricao ? h('div', { text: oc.descricao }) : null,
    h('small', { text: 'Relatada por ' + (oc.motoristaNome || oc.motorista || oc.relatadoPor || 'motorista') + (oc.dataHora || oc.criadoEm ? ' em ' + fmtData(String(oc.dataHora || oc.criadoEm).slice(0, 10)) : '') + '. Lance o que foi feito (serviço, peças ou só a peça) e a ocorrência fica resolvida.' }))) : null;
  const irmaos = edt && edt.modo === 'manut' && edt.reg.lote ? db.manutencoes.filter(m => m.lote === edt.reg.lote).length : 0;
  const dicaTit = !edt ? (oc ? 'Foi só uma peça, como um cadeado? Deixe o serviço vazio e adicione a peça embaixo.' : 'Um serviço por linha: a mão de obra ao lado e as peças embaixo.')
    : edt.modo === 'concluir' ? 'Confira as peças: as do estoque saem do almoxarifado ao salvar.' : 'A mão de obra fica ao lado do serviço e as peças embaixo.';
  const excluir = edt && edt.modo === 'manut' && GF.perfil() !== 'mecanico' ? h('div', { class: 'zona-perigo' }, h('button', { type: 'button', class: 'btn-perigo', text: '🗑 Excluir este lançamento do histórico', onclick: async () => { if (await excluirManutencao(edt.reg.id)) md.fechar(); } })) : null;
  const corpo = h('div', { class: 'nt' }, ocBox,
    irmaos > 1 ? h('div', { class: 'manut-aviso', role: 'note', text: '🧾 Faz parte de uma nota com ' + irmaos + ' serviços. Aqui você muda só este.' }) : null,
    op.aviso ? h('div', { class: 'manut-aviso', role: 'note', text: '✂️ ' + op.aviso }) : null,
    h('div', { class: 'nt-cab' }, fModo, fData, fPrev, fKm, fCrit, fOfi, campo('Nº da nota (opcional)', notaNum), fDesc, edt ? null : campo('Total da nota (opcional)', total, 'nt-total')),
    h('div', { class: 'nt-tit' }, h('b', { text: edt && ehAg() ? 'O que vai ser feito' : 'O que foi feito' }), h('small', { text: dicaTit })),
    h('div', { class: 'nt-cols', 'aria-hidden': 'true' }, h('span'), h('span', { text: 'Serviço' }), h('span', { text: 'Mão de obra' }), h('span', { text: 'Tipo' }), h('span')),
    lista, edt ? null : h('button', { type: 'button', class: 'btn secondary small nt-mais', text: '＋ Outro serviço', onclick: () => { novaLinha(null, rows[rows.length - 1]).serv.focus(); atualizar(); } }),
    rodape, campo('Observação', obs), msg, edt && edt.reg.nome ? h('div', { class: 'nt-quem', text: '👤 ' + (edt.modo === 'manut' ? 'Última alteração: ' : 'Agendado por: ') + edt.reg.nome }) : null, h('div', { class: 'modal-actions' }, soResolver, salvar), excluir);
  // Abas no topo: serviço (com ou sem peça) ou só a compra de peças, já lançada no caminhão
  const comAbas = !edt && !oc && !(op.linhas && op.linhas.length) && typeof Almox !== 'undefined', fp = comAbas ? Almox.formEntrada({ placa, acao: 'addCompraPecas' }) : null;
  const abas = comAbas ? h('div', { class: 'nt-abas', role: 'tablist' }, ['🔧 Serviço', '🔩 Só peças'].map((t, i) => h('button', { type: 'button', role: 'tab', class: i ? '' : 'on', 'aria-selected': String(!i), text: t, onclick: () => trocarAba(i) }))) : null;
  const trocarAba = i => { [...abas.children].forEach((b, k) => { b.classList.toggle('on', k === i); b.setAttribute('aria-selected', String(k === i)); }); corpo.hidden = !!i; fp.el.hidden = !i;
    if (i) { fp.puxar({ data: data.value, forn: oficina.value.trim(), nota: notaNum.value.trim() }); fp.focar(); } };
  if (fp) fp.el.hidden = true;
  const tudo = comAbas ? h('div', {}, abas, corpo, fp.el) : corpo;
  const md = abrirModal((edt ? { manut: 'Editar manutenção — ', agend: 'Editar agendamento — ', concluir: 'Concluir agendamento — ' }[edt.modo] : oc ? 'Resolver ocorrência — ' : 'Lançar manutenção — ') + placa, tudo, { largo: true, cabFixo: true, podeFechar: () => !salvar.disabled && (!sujo() || perguntarFechar()) });
  if (fp) fp.modal(md);
  modo.addEventListener('change', () => { corpo.querySelector('.nt-tit b').textContent = ehAg() ? 'O que vai ser feito' : 'O que foi feito'; });
  if (soResolver) soResolver.onclick = async () => {
    const feito = rows.map(r => r.serv.value.trim()).filter(Boolean).join(', ');
    if (rows.some(r => parse(r.valor.value) > 0 || (r.ed && r.ed.quantas())) && !(await confirmarCustom('Só marcar como resolvida?', 'Você preencheu valor ou peças. Marcando só como resolvida, vai para o histórico do caminhão SEM valor e sem as peças. Continuar?'))) return;
    const volta = resolverNaTela([oc.id]);
    Atras.gravar(md, () => { renderTelaAtual(); toast('Resolvendo a ocorrência do ' + placa + '…'); return apiPost('resolverOcorrencia', { id: oc.id, resolucao: feito }, { mudo: true, manter: true }); },
      () => { marcarAbatidas([oc.id]); oc.status = 'RESOLVIDA'; toast('Ocorrência resolvida: foi para Resolvido.'); if (op.depois) op.depois(); }, e => { volta(); renderTelaAtual(); mensagem(msg, e.message); });
  };
  atualizar(); const antes = retratoCampos(tudo), sujo = () => (!edt && !!((op.linhas && op.linhas.length) || op.total || op.obs)) || retratoCampos(tudo) !== antes;
  setTimeout(() => { if (edt) { if (edt.modo === 'concluir') km.focus(); return; }      // editando: não abre o teclado em cima do que a pessoa veio conferir
    const a = document.activeElement; if (a && tudo.contains(a) && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) return;      // já começou a digitar: não tira o cursor do lugar
    const vazio = rows.find(r => !r.serv.value.trim()); (op.aviso ? (rows.find(r => !r.valor.value.trim()) || rows[0]).valor : vazio ? vazio.serv : total).focus(); }, 60);
  const idNota = gerarId();      // o mesmo em toda tentativa: se a resposta se perdeu e a pessoa salvar de novo, não duplica
  const abateDos = (l, ag) => perguntarAbate(placa, ag ? hojeISO() : data.value, l.map(it => { const nome = it.tipo === 'outro' ? it.descricao : nomeTipo(it.tipo); return { tipo: it.tipo, nome, texto: [nome].concat((it.pecas || []).map(p => p.nome || '')).join(' , ') }; }), ag);
  // agendamento já ligado à ocorrência: não pergunta de novo
  const ligadasDoAg = () => ocsDoAg(edt.reg).map(o => String(o.id));
  salvar.onclick = async () => {
    mensagem(msg, '');
    const ag = ehAg(), itens = [], usadas = rows.filter(r => r.serv.value.trim() || r.valor.value.trim() || (r.ed && r.ed.quantas()));
    if (!usadas.length) { mensagem(msg, oc ? 'Diga o que foi feito ou adicione a peça usada.' : 'Coloque pelo menos um serviço.'); return rows[0].serv.focus(); }
    for (const r of usadas) {
      if (soPeca(r)) {
        const ped = r.ed.obter(); if (ped.erro) { mensagem(msg, ped.erro); if (ped.campo) ped.campo.focus(); return; }
        itens.push({ tipo: 'outro', descricao: ((ped.linhas.length > 1 ? 'Peças: ' : 'Peça: ') + ped.linhas.map(l => l.nome).join(', ')).slice(0, 200), valor: 0, classe: r.classe.value, pecas: ped.linhas }); continue;
      }
      const t = r.serv.value.trim(); if (!t) { mensagem(msg, 'Diga qual é o serviço de cada linha (ou tire a linha).'); return r.serv.focus(); }
      const lr = r.ler(); if (lr.erro) { mensagem(msg, '"' + t + '": ' + lr.erro); return r.serv.focus(); }
      if (edt && lr.itens.length > 1) { mensagem(msg, 'Aqui dá para salvar um serviço só. Deixe só "' + lr.itens[0].nome + '" e lance os outros em "Lançar manutenção".'); return r.serv.focus(); }
      if (edt && lr.itens[0].tipo === 'abastecimento') { mensagem(msg, 'Manutenção não vira abastecimento. Exclua este lançamento e lance o abastecimento.'); return r.serv.focus(); }
      if (lr.itens.length > 1) { r.serv.dispatchEvent(new Event('blur')); mensagem(msg, 'Separei "' + t + '" em ' + lr.itens.length + ' linhas. Confira os valores e salve de novo.'); return; }
      const it = lr.itens[0];
      if (it.tipo === 'abastecimento') {      // abastecimento tem tela própria (litros, preço do litro): leva o que já foi digitado para lá
        if (usadas.length > 1 || oc) { mensagem(msg, 'Abastecimento não vai junto com serviços: tire esta linha e lance o abastecimento sozinho.'); return r.serv.focus(); }
        const vals = { mTipoInput: t, mKm: km.value, mValor: r.valor.value, mData: data.value, mObs: obs.value }; md.fechar(); abrirModalManut(placa);
        Object.keys(vals).forEach(k => { if (vals[k]) document.getElementById(k).value = vals[k]; }); onModoChange(); toast('Abastecimento: confira litros e valor e salve.'); return;
      }
      const vv = parseNumeroBR(r.valor.value); if (r.valor.value.trim() && (isNaN(vv) || vv < 0)) { mensagem(msg, 'Valor inválido em "' + t + '".'); return r.valor.focus(); }
      const item = { tipo: it.tipo, descricao: it.descricao, valor: r.valor.value.trim() ? vv : 0, classe: r.classe.value };
      if (r.ed && r.ed.quantas()) { const ped = r.ed.obter(); if (ped.erro) { mensagem(msg, ped.erro); if (ped.campo) ped.campo.focus(); return; } item.pecas = ped.linhas; }
      itens.push(item);
    }
    const tot = parse(total.value), conta = conferir(), dn = descNota(), dt = parseNumeroBR(desconto.value);
    if (!ag && desconto.value.trim() && (isNaN(dt) || dt < 0)) { mensagem(msg, 'Desconto inválido.'); return desconto.focus(); }
    if (dn > descBase() + 0.005) { mensagem(msg, 'O desconto (' + fmtMoeda(dn) + ') é maior que a mão de obra e as peças da nota (' + fmtMoeda(descBase()) + ').'); return desconto.focus(); }
    if (total.value.trim() && !conta.ok) { const s0 = Math.round(itens.reduce((t, i) => t + i.valor, 0) * 100) / 100, pn = pecasNota();
      mensagem(msg, 'Os valores não fecham com o total da nota (' + fmtMoeda(tot) + '): serviços ' + fmtMoeda(s0) + (pn ? ' + peças da nota ' + fmtMoeda(pn) : '') + (dn ? ' − desconto ' + fmtMoeda(dn) : '') + '. Confira os valores.'); return total.focus(); }
    // Agendar: o valor previsto já leva as peças da nota. Já feito: vai só a mão de obra e o servidor soma TODAS as peças
    // (se a nota foi lançada com o valor do serviço já incluindo as peças dela, tira essas peças daqui para não somar duas vezes).
    if (ag) { if (conta.separadas || !total.value.trim()) usadas.forEach((r, i) => { const pn = r.ed ? r.ed.custoNota() : 0; if (pn && itens[i]) itens[i].valor = Math.round((itens[i].valor + pn) * 100) / 100; }); }
    else if (total.value.trim() && !conta.separadas) usadas.forEach((r, i) => { const pn = r.ed ? r.ed.custoNota() : 0; if (pn && itens[i]) itens[i].valor = Math.max(0, Math.round((itens[i].valor - pn) * 100) / 100); });
    const soma = Math.round(itens.reduce((t, i) => t + i.valor, 0) * 100) / 100;
    let kmN = 0, kmBuscar = false;
    // corrigiu só a data: o KM que estava no campo era o do dia antigo, então busca o do dia novo
    if (edt && edt.modo === 'manut' && data.value !== edt.reg.data && km.value === (op.km || '')) km.value = '';
    if (!ag) {
      if (!data.value) { mensagem(msg, 'Preencha a data.'); return data.focus(); }
      if (itens.every(i => SO_TEMPO.includes(i.tipo))) kmN = 0;      // tacógrafo conta só pela data: sempre sem KM
      else if (km.value.trim()) { kmN = parseNumeroBR(km.value); if (isNaN(kmN) || kmN < 0) { mensagem(msg, 'KM inválido.'); return km.focus(); }      // 0 = sem KM
        const val = kmN > 0 && validarSaltoKm(placa, kmN, data.value, false); if (val) { if (val.erro) { mensagem(msg, val.msg); return km.focus(); } if (val.alerta && !(await confirmarCustom('Aviso de KM', val.msg))) return; } }
      else if (!edt && data.value < hojeISO()) { kmBuscar = true; kmN = 0; }      // dia passado sem KM: busca o KM daquele dia por trás, ao gravar
      else if (!ag && data.value && data.value < hojeISO()) { const kd = await kmDoDiaSascar(placa, data.value); kmN = kd ? kd.km : 0;      // nota de dia passado sem KM: o KM daquele dia pela Sascar
        setTimeout(() => kd ? toast('KM de ' + fmtData(data.value) + ' pela Sascar: ' + fmtKm(kd.km) + (kd.exato ? '' : ' (leitura de ' + fmtData(kd.data) + ')')) : toast('Sem leitura da Sascar perto de ' + fmtData(data.value) + ': salvo sem KM. Se souber o KM do dia, edite.'), 900); }
      else kmN = v ? v.kmAtual : 0;
    }
    if (rows.some(r => r.ed && r.ed.precoSuspeito()) && !(await confirmarCustom('Preço de peça fora do normal', 'Tem peça com valor bem diferente do que costuma custar. Confirma que digitou o valor de UMA unidade?'))) return;
    if (edt) {      // grava como a edição sempre gravou: aparece na hora e vai em segundo plano
      const it = itens[0], ed = usadas[0].ed, ja = edt.modo === 'manut' ? [] : ligadasDoAg(), ab = edt.modo === 'manut' ? [[]] : ja.length ? [ja] : await abateDos(itens, ag); if (!ab) return; md.fechar();
      return gravarManutencao({ abater: ab[0], editId: edt.modo === 'concluir' ? null : edt.reg.id, agResolvendo: edt.modo === 'concluir' ? edt.reg.id : null, modo: ag ? 'agendar' : 'realizada', placa, tipo: it.tipo, descricao: it.descricao, km: kmN, data: data.value, dataPrevista: dataPrev.value,
        valor: it.valor, desconto: dn, observacao: obs.value.trim(), loja: oficina.value.trim(), notaNum: notaNum.value.trim(), classe: it.classe, criticidade: crit.value, pecas: ed ? it.pecas || [] : null, custoPecas: ed ? Math.round((ed.custo() + ed.custoNota()) * 100) / 100 : 0 });
    }
    if (!oc) { const ab = await abateDos(itens, ag); if (!ab) return; itens.forEach((it, i) => { if (ab[i].length) it[ag ? 'ocorrenciaIds' : 'abater'] = ab[i]; }); }
    const dados = { id: idNota, placa, modo: ag ? 'agendar' : 'realizada', data: data.value, dataPrevista: dataPrev.value, km: kmN, oficina: oficina.value.trim(), notaNum: notaNum.value.trim(), total: ag ? soma : Math.round((soma + pecasNota() - dn) * 100) / 100, desconto: dn, criticidade: crit.value, observacao: obs.value.trim(), itens };
    // some da tela na hora; grava por trás e, se der erro, volta com tudo preenchido
    if (!ag) dados.maoDeObra = true;
    if (oc && !ag) dados.ocorrenciaId = oc.id;
    const resolve = ag ? [] : oc ? [oc.id] : [].concat(...itens.map(i => i.abater || [])), volta = resolverNaTela(resolve);
    Atras.gravar(md, async () => {
      renderTelaAtual(); toast(ag ? 'Agendando no ' + placa + '…' : 'Salvando no histórico do ' + placa + '…');
      if (kmBuscar) { const kd = await kmDoDiaSascar(placa, dados.data, { mudo: true }); if (kd) dados.km = kd.km;
        setTimeout(() => kd ? toast('KM de ' + fmtData(dados.data) + ' pela Sascar: ' + fmtKm(kd.km) + (kd.exato ? '' : ' (leitura de ' + fmtData(kd.data) + ')')) : toast('Sem leitura da Sascar perto de ' + fmtData(dados.data) + ': salvo sem KM. Se souber o KM do dia, edite.'), 4500); }
      return apiPost('addNotaServicos', dados, { mudo: true, manter: JSON.stringify(dados).length < 30000 });
    }, rs => {
      const abt = (rs && rs.abatidas) || []; if (abt.length) { marcarAbatidas(abt); App.recarregar(true); }
      renderTelaAtual(); toast(abt.length ? 'Salvo no histórico e ' + (abt.length > 1 ? abt.length + ' ocorrências resolvidas' : 'ocorrência resolvida') + (rs.liberou ? ' · ' + placa + ' liberado' : '') + '.' : oc && !ag ? 'Ocorrência resolvida e lançada no histórico do ' + placa + '.' : ag ? itens.length + ' serviço(s) agendado(s).' : itens.length + (itens.length > 1 ? ' manutenções salvas.' : ' manutenção salva.'));
      if (!ag) { const pcs = [].concat(...itens.map(i => i.pecas || [])); if (pcs.length) setTimeout(() => pneusDaManutencao(pcs, { placa, km: dados.km, data: dados.data, oficina: dados.oficina, observacao: dados.observacao }), 600); }
      if (oc && !ag) { marcarAbatidas([oc.id]); oc.status = 'RESOLVIDA'; if (op.depois) op.depois(); }
      if (!ag) execBackground(async () => {      // o que foi feito resolve o agendamento e o aviso daquele serviço
        const lote = [];
        for (const it of itens) {
          const chave = normPeca(it.tipo === 'outro' ? it.descricao : it.tipo);
          db.agendamentos.filter(a => a.placa === placa && normPeca(a.tipo === 'outro' ? a.descricao : a.tipo) === chave && String(a.lote || '') !== dados.id).forEach(a => lote.push(acaoLote('deleteAgendamento', { id: a.id })));
          db.alertas.filter(a => a.placa === placa && normPeca(a.tipo) === chave && a.status !== 'resolvido').forEach(a => lote.push(acaoLote('deleteAlerta', { id: a.id })));
        }
        for (let i = 0; i < lote.length; i += 20) await apiLote(lote.slice(i, i + 20));
        sincronizarAlertas(true);
      }, 'Erro ao atualizar os avisos');
    }, e => { volta(); renderTelaAtual(); mensagem(msg, e.message); });
  };
}

/** Texto digitado no serviço → tipo rastreado (óleo, alinhamento, engraxamento...) ou 'outro' com a descrição.
    Quem lê é o Servicos (js/servicos.js, o mesmo do servidor). Mais de um serviço no texto ("óleo e filtro") volta em "varios". */
function tipoDoTexto(textoTipo, manutOriginal) {
  if (manutOriginal && manutOriginal.tipo === 'abastecimento') return { tipo: 'abastecimento', descricao: textoTipo };
  if (manutOriginal && manutOriginal.tipo === 'outro' && /^Peças?: /.test(textoTipo)) return { tipo: 'outro', descricao: textoTipo };      // lançado só com peça: editar não vira serviço (ex.: "Peça: Óleo do motor")
  const r = Servicos.ler(textoTipo);
  if (r.erro) return { erro: '⚠️ ' + r.erro };
  if (!r.itens.length) return { tipo: 'outro', descricao: textoTipo };
  const p = r.itens[0];
  return r.itens.length > 1 ? { tipo: p.tipo, descricao: p.descricao, varios: r.itens } : { tipo: p.tipo, descricao: p.descricao };
}

async function salvarManutencao() {
  const modo = document.getElementById('mModo').value; const textoTipo = document.getElementById('mTipoInput').value.trim(); const kmInput = document.getElementById('mKm').value.trim(); const data = document.getElementById('mData').value; const dataPrevista = document.getElementById('mDataPrevista').value; 
  const valor = parseNumeroBR(document.getElementById('mValor').value) || 0; 
  const observacao = document.getElementById('mObs').value.trim();
  const loja = document.getElementById('mLoja').value.trim().slice(0, 60);
  
  if (!textoTipo) return toast('Informe qual manutenção será feita.', true);
  
  const editando = !!manutEditId;
  const manutOriginal = editando ? db.manutencoes.find(m => m.id === manutEditId) : null;

  const tt = tipoDoTexto(textoTipo, manutOriginal); if (tt.erro) return toast(tt.erro, true);
  if (tt.varios) {
    if (editando) return toast('Aqui dá para salvar um serviço só. Deixe só "' + tt.varios[0].nome + '" e lance os outros em "Lançar manutenção".', true);
    return manutParaNota(tt.varios.map(i => ({ texto: i.nome })));
  }
  const tipoFinal = tt.tipo, descricaoFinal = tt.descricao;
  // Peças usadas (só manutenção realizada)
  let pecas = null, custoPecas = 0;
  if (tipoFinal !== 'abastecimento' && manutEditorPecas) {
    const ped = manutEditorPecas.obter(); if (ped.erro) { toast(ped.erro, true); if (ped.campo) ped.campo.focus(); return; }
    if (manutEditorPecas.precoSuspeito() && !(await confirmarCustom('Preço de peça fora do normal', 'Tem peça com valor bem diferente do que costuma custar. Confirma que digitou o valor de UMA unidade?'))) return;
    pecas = ped.linhas; custoPecas = Math.round((manutEditorPecas.custo() + manutEditorPecas.custoNota()) * 100) / 100;      // mão de obra + todas as peças
  }

  const isAbastecimento = (tipoFinal === 'abastecimento');
  const kmParsed = parseNumeroBR(kmInput);

  // Permite KM = 0 quando for abastecimento (ou edição com KM 0)
  if (modo !== 'agendar' && !data) return toast('Preencha a Data corretamente.', true);
  if (kmInput !== '' && (isNaN(kmParsed) || kmParsed < 0)) {
    return toast('Preencha o campo de KM corretamente.', true);
  }

  const placa = veiculoSel; const v = db.veiculos.find(x => x.placa === placa);
  const dataReferencia = modo === 'agendar' ? dataPrevista : data;
  
  if (kmInput !== '' && kmParsed > 0) {
     const validacao = validarSaltoKm(placa, kmParsed, dataReferencia, false);
     if (validacao) {
        if (validacao.erro) return toast(validacao.msg, true);
        if (validacao.alerta) { const quer = await confirmarCustom('Aviso de KM', validacao.msg); if (!quer) return; }
     }
  }
  
  // manutenção já feita, com data anterior e KM em branco: o KM é o daquele dia pela Sascar, não o de hoje
  let kmDia = null;
  if (kmInput === '' && !isAbastecimento && modo !== 'agendar' && data && data < hojeISO()) {
    const bt = document.querySelector('#modalManut .modal-actions .btn:not(.secondary)'), t0 = bt ? bt.textContent : '';
    if (bt) { bt.disabled = true; bt.textContent = 'Buscando KM de ' + fmtData(data) + '…'; }
    kmDia = await kmDoDiaSascar(placa, data);
    if (bt) { bt.disabled = false; bt.textContent = t0; }
  }
  let abater = [];
  if (!editando && modo !== 'agendar' && !isAbastecimento) { const nome = tipoFinal === 'outro' ? descricaoFinal : nomeTipo(tipoFinal), ab = await perguntarAbate(placa, data, [{ tipo: tipoFinal, nome, texto: [nome].concat((pecas || []).map(p => p.nome || '')).join(' , ') }]); if (!ab) return; abater = ab[0]; }
  closeModal('modalManut');
  // Se for abastecimento sem KM informado (ou 0), mantém 0 e NUNCA puxa o kmAtual do caminhão
  const km = kmInput !== '' ? kmParsed : (isAbastecimento ? (manutOriginal ? manutOriginal.km : 0) : kmDia ? kmDia.km : data && data < hojeISO() ? 0 : (v ? v.kmAtual : 0));
  if (kmDia) setTimeout(() => toast('KM de ' + fmtData(data) + ' pela Sascar: ' + fmtKm(kmDia.km) + (kmDia.exato ? '' : ' (leitura de ' + fmtData(kmDia.data) + ')')), 900);
  else if (kmInput === '' && !isAbastecimento && modo !== 'agendar' && data && data < hojeISO()) setTimeout(() => toast('Sem leitura da Sascar perto de ' + fmtData(data) + ': salvo sem KM. Se souber o KM do dia, edite.'), 900);
  return gravarManutencao({ abater, editId: manutEditId, modo, placa, tipo: tipoFinal, descricao: descricaoFinal, km, kmDigitado: kmInput !== '', data, dataPrevista, valor, observacao, loja, notaNum: manutOriginal ? manutOriginal.notaNum || '' : '',
    classe: document.getElementById('mClasse').value, criticidade: document.getElementById('mCrit').value, pecas, custoPecas, agResolvendo: manutAgResolvendo });
}
/** Antes de salvar uma manutenção já feita: se o serviço parece com ocorrência aberta do caminhão, pergunta se é ela (e aí resolve junto).
    servicos: [{texto}] · devolve uma lista de ids para cada serviço, ou null se a pessoa fechou sem responder (não salva ainda).
    Troca de óleo e engraxamento são de rotina, não consertam ocorrência; e o serviço feito antes do problema aparecer também não conta. */
function perguntarAbate(placa, data, servicos, agendar) {      // agendar: só liga o agendamento à ocorrência; ela fica resolvida quando ele for concluído
  const abertas = ocorrenciasAbertas().filter(o => o.placa === placa && String(o.dataAbertura || '').slice(0, 10) <= data), achadas = [];
  servicos.forEach((s, i) => { if (/^(oleo|oleo_caixa|oleo_diferencial|engraxamento|abastecimento)$/.test(s.tipo)) return;
    Servicos.parecidas(s.texto, abertas, s.nome).forEach(o => { if (!achadas.some(a => a.o === o)) achadas.push({ o, i, serv: s.nome }); }); });
  const saida = servicos.map(() => []); if (!achadas.length) return Promise.resolve(saida);
  return new Promise(ok => {
    let feito = false; const uma = achadas.length === 1, marc = new Set(), fim = v => { if (feito) return; feito = true; m.fechar(); ok(v); };
    const responder = l => { l.forEach(a => saida[a.i].push(a.o.id)); fim(saida); };
    const sim = h('button', { type: 'button', class: 'btn', text: agendar ? (uma ? 'Sim, é esta' : 'São as marcadas') : uma ? 'Sim, abater' : 'Abater as marcadas', disabled: !uma, onclick: () => responder(uma ? achadas : achadas.filter(a => marc.has(a))) });
    const nao = h('button', { type: 'button', class: 'btn secondary', text: uma ? 'Não, é outra' : 'Nenhuma delas', onclick: () => responder([]) });
    const card = a => { const tx = h('div', {}, h('b', { text: a.o.item }), a.o.descricao ? h('div', { text: a.o.descricao }) : null,
      h('small', { text: 'Aberta em ' + fmtData(String(a.o.dataAbertura).slice(0, 10)) + (Number(a.o.vezes) > 1 ? ' · relatada ' + a.o.vezes + ' vezes' : '') + (servicos.length > 1 ? ' · parece com "' + a.serv + '"' : '') }));
      return uma ? h('div', { class: 'ab-oc' }, tx) : h('label', { class: 'ab-oc' }, h('input', { type: 'checkbox', onchange: e => { e.target.checked ? marc.add(a) : marc.delete(a); sim.disabled = !marc.size; } }), tx); };
    const m = abrirModal(uma ? 'É esta ocorrência?' : 'É alguma destas ocorrências?', h('div', {}, h('p', { text: 'O que você está ' + (agendar ? 'agendando' : 'lançando') + ' no ' + placa + (uma ? ' parece com uma ocorrência que está aberta:' : ' parece com ocorrências que estão abertas. Marque as que ' + (agendar ? 'este serviço vai consertar:' : 'foram consertadas:')) }),
      ...achadas.map(card), h('p', { class: 'hint', text: agendar ? 'A OS dela fica pendente até o serviço ser feito. Ao concluir o agendamento, a ocorrência fica resolvida.' : 'Abatendo, a ocorrência fica resolvida junto com esta manutenção. Se for outra, ela continua aberta.' }), h('div', { class: 'modal-actions' }, nao, sim)), { aoFechar: () => { if (!feito) { feito = true; ok(null); } } });
    if (window.Toque) Toque.pronto(m.el, sim, nao, true);
  });
}
/** Já mostra como resolvidas, antes de o servidor responder. Devolve a função que desfaz (se a gravação falhar). */
function resolverNaTela(ids) { const l = ((App.dados || {}).ocorrencias || []).filter(o => ids.indexOf(o.id) >= 0).map(o => [o.id, { status: o.status, resolvidoEm: o.resolvidoEm, resolvidoPor: o.resolvidoPor }]); marcarAbatidas(ids);
  return () => l.forEach(([id, a]) => { const o = ((App.dados || {}).ocorrencias || []).find(x => x.id === id); if (o) Object.assign(o, a); }); }
/** Depois de gravar: a ocorrência abatida sai da lista na hora. */
function marcarAbatidas(ids) { const agora = hojeLocal() + ' ' + new Date().toTimeString().slice(0, 8); ((App.dados || {}).ocorrencias || []).forEach(o => { if (ids.indexOf(o.id) >= 0) { o.status = 'RESOLVIDA'; o.resolvidoEm = agora; o.resolvidoPor = GF.nome(); } }); }
/** Grava uma manutenção (nova, editada ou agendamento concluído) ou um agendamento: mostra na hora e envia em segundo plano.
    valor = só a mão de obra quando há lista de peças (f.pecas); o servidor soma as peças. */
function gravarManutencao(f) {
  const { editId, modo, placa, tipo, descricao, km, data, dataPrevista, valor, observacao, pecas, custoPecas } = f, editando = !!editId, isAbastecimento = tipo === 'abastecimento';
  const v = db.veiculos.find(x => x.placa === placa), manutOriginal = editando ? db.manutencoes.find(m => m.id === editId) : null;
  const kmSubiu = modo !== 'agendar' && !!(v && km > v.kmAtual); if (kmSubiu) v.kmAtual = km;
  const nomeUsuario = (GF.nome()) + " (em " + dataHoraAtual() + ")", chave = normPeca(tipo === 'outro' ? descricao : tipo);

  if (modo === 'agendar') {
    const agOriginal = editando ? db.agendamentos.find(a => a.id === editId) : null;
    const ag = { id: editando ? editId : gerarId(), placa, tipo, descricao, dataPrevista, valor, observacao, criadoEm: agOriginal ? agOriginal.criadoEm : hojeISO(), nome: nomeUsuario, classe: f.classe, criticidade: f.criticidade, pecas: pecas || [], lote: agOriginal ? agOriginal.lote || '' : '', ocorrenciaIds: f.abater || [], oficina: f.loja || '', notaNum: f.notaNum || '' };
    if (editando) { const idx = db.agendamentos.findIndex(a => a.id === editId); if (idx >= 0) db.agendamentos[idx] = ag; } else { db.agendamentos.push(ag); }
    salvarCache(); renderTelaAtual(); toast(editando ? 'Agendamento atualizado...' : 'Agendamento salvo...');
    const comKm = f.kmDigitado && km > 0 ? acaoLote('updateKmVeiculo', { placa, kmAtual: km }) : null;
    execBackground(async () => { try { await apiLote([acaoLote(editando ? 'updateAgendamento' : 'addAgendamento', ag), comKm]); } catch(e) { if(editando){ await apiLote([acaoLote('deleteAgendamento', { id: ag.id }), acaoLote('addAgendamento', ag), comKm]); } else throw e; } }, 'Erro agendamento');
    return;
  }

  const registro = { id: editando ? editId : gerarId(), placa, tipo, descricao, km: SO_TEMPO.includes(tipo) ? 0 : km, data, valor: Math.round((valor + (pecas ? custoPecas : 0) - (f.desconto || 0)) * 100) / 100, valorPecas: custoPecas, desconto: f.desconto || 0, observacao, nome: nomeUsuario, classe: isAbastecimento ? '' : f.classe, nota: manutOriginal ? manutOriginal.nota || '' : '',
    lote: manutOriginal ? manutOriginal.lote || '' : '', oficina: isAbastecimento ? (manutOriginal ? manutOriginal.oficina || '' : '') : f.loja, notaNum: f.notaNum || '' };
  const envio = Object.assign({}, registro, { valor }, pecas ? { pecas, maoDeObra: true } : {}, f.abater && f.abater.length ? { abater: f.abater } : {}); if (f.abater && f.abater.length) marcarAbatidas(f.abater);     // com peças, vai a mão de obra e o servidor soma o custo de todas
  const agCumpridos = db.agendamentos.filter(a => a.placa === placa && (a.id === f.agResolvendo || normPeca(a.tipo === 'outro' ? a.descricao : a.tipo) === chave));
  if (editando) { const idx = db.manutencoes.findIndex(m => m.id === editId); if (idx >= 0) db.manutencoes[idx] = registro; } else { db.manutencoes.push(registro); }
  db.agendamentos = db.agendamentos.filter(a => !agCumpridos.includes(a));
  const alertaAtivo = db.alertas.find(a => a.placa === placa && normPeca(a.tipo) === chave && a.status !== 'resolvido');
  if (alertaAtivo) db.alertas = db.alertas.filter(x => x.id !== alertaAtivo.id);

  salvarCache(); renderTelaAtual(); sincronizarAlertas(false); toast('Manutenção salva...');
  if (!editando && pecas) setTimeout(() => pneusDaManutencao(pecas, { placa, km, data, oficina: f.loja, observacao }), 600);
  execBackground(async () => {
    await apiLote([acaoLote(editando ? 'updateManutencao' : 'addManutencao', envio)].concat(agCumpridos.map(ag => acaoLote('deleteAgendamento', { id: ag.id })),
      [alertaAtivo ? acaoLote('deleteAlerta', { id: alertaAtivo.id }) : null, kmSubiu ? acaoLote('updateKmVeiculo', { placa, kmAtual: km }) : null]));
    sincronizarAlertas(true); if (f.abater && f.abater.length) App.recarregar(true);
  }, 'Erro manutenção');
}

async function resolverAgendamento(id) {
  const ag = db.agendamentos.find(a => a.id === id); if (!ag) return;
  // Com peças previstas: abre o lançamento preenchido para confirmar KM, valor e de onde saíram as peças (aí sim saem do estoque)
  if (ag.pecas && ag.pecas.length) {
    abrirNotaServicos({ placa: ag.placa, modo: 'realizada', obs: ag.observacao || '', oficina: ag.oficina || '', notaNum: ag.notaNum || '', editar: { modo: 'concluir', reg: ag, texto: textoServico(ag) },
      linhas: [{ texto: textoServico(ag), valor: maoDeObraAg(ag), classe: classeDe(ag), pecas: ag.pecas.map(p => Object.assign({}, p, { origem: p.origem === 'nota' ? 'nota' : p.origem === 'compra' ? 'compra' : 'estoque' })) }] });
    return;
  }
  const v = db.veiculos.find(x => x.placa === ag.placa), semKm = SO_TEMPO.includes(ag.tipo);
  let kmInformado = semKm ? '0' : await pedirKmCustom('Registrar KM', `Manutenção: ${ag.descricao || nomeTipo(ag.tipo)}\n\nInforme o KM ATUAL do veículo ${ag.placa} no momento desta troca:`, v ? v.kmAtual : '');
  if (kmInformado === null) return; 
  let kmParsed = parseNumeroBR(kmInformado);
  if (semKm) kmParsed = 0; else if (isNaN(kmParsed) || kmParsed <= 0) kmParsed = v ? v.kmAtual : 0;
  
  const validacao = semKm ? null : validarSaltoKm(ag.placa, kmParsed, hojeISO(), false);
  if (validacao) {
     if (validacao.erro) return toast(validacao.msg, true);
     if (validacao.alerta) { const quer = await confirmarCustom('Aviso de KM', validacao.msg); if (!quer) return; }
  }
  const lig = ocsDoAg(ag).map(o => String(o.id)), ab = lig.length ? [lig] : await perguntarAbate(ag.placa, hojeISO(), [{ tipo: ag.tipo, nome: textoServico(ag), texto: textoServico(ag) }]); if (!ab) return;
  if (v && kmParsed > v.kmAtual) v.kmAtual = kmParsed; 
  const nomeUsuario = (GF.nome()) + " (em " + dataHoraAtual() + ")";
  const registro = { id: gerarId(), placa: ag.placa, tipo: ag.tipo, descricao: String(ag.descricao || '').trim(), km: kmParsed, data: ag.dataPrevista || hojeISO(), valor: Number(ag.valor) || 0, observacao: ag.observacao || '', nome: nomeUsuario, oficina: ag.oficina || '', notaNum: ag.notaNum || '' };
  
  db.manutencoes.push(registro); db.agendamentos = db.agendamentos.filter(a => a.id !== ag.id);
  
  const tipoA = ag.tipo === 'outro' ? ag.descricao : ag.tipo;
  const ex = db.alertas.find(a => a.placa === ag.placa && normPeca(a.tipo) === normPeca(tipoA) && a.status !== 'resolvido');
  if (ex) db.alertas = db.alertas.filter(x => x.id !== ex.id); 
  
  if (ab[0].length) { registro.abater = ab[0]; marcarAbatidas(ab[0]); }
  salvarCache(); renderTelaAtual(); sincronizarAlertas(false); toast('Resolvido e salvo no histórico!');
  execBackground(async () => {
    await apiLote([acaoLote('addManutencao', registro), acaoLote('deleteAgendamento', { id: ag.id }), semKm ? null : acaoLote('updateKmVeiculo', { placa: ag.placa, kmAtual: kmParsed }), ex ? acaoLote('deleteAlerta', { id: ex.id }) : null]);
    sincronizarAlertas(true);
  }, 'Erro ao resolver');
}

/** Nome do serviço como a pessoa escreve/lê no campo. */
function textoServico(m) { return m.tipo === 'outro' ? (m.descricao || '') : (TIPOS[m.tipo] || m.tipo || ''); }
/** Agendamento: o valor previsto guarda a mão de obra + as peças que vêm na nota; aqui tira essas peças para não contar duas vezes. */
function maoDeObraAg(ag) {
  const pn = (ag.pecas || []).filter(p => p.origem === 'nota').reduce((t, p) => t + (Number(p.qtd) || 0) * (Number(p.valorUnit) || 0), 0), vl = Number(ag.valor) || 0;
  return Math.round((vl >= pn - 0.005 ? Math.max(0, vl - pn) : vl) * 100) / 100;
}
/** Editar: a mesma janela do lançamento, com um serviço só. Abastecimento continua na tela dele (litros, sem peças). */
function editarManutencao(id) {
  const m = db.manutencoes.find(x => x.id === id); if (!m) return toast('Lançamento não encontrado. Atualize a tela.', true);
  if (m.tipo === 'abastecimento' || m._abs) return abrirModalManut(veiculoSel, m);
  const pecas = typeof Almox !== 'undefined' ? Almox.linhasDaManut(m.id) : [], texto = textoServico(m);
  abrirNotaServicos({ placa: m.placa || veiculoSel, modo: 'realizada', data: m.data, km: Number(m.km) > 0 ? Number(m.km).toLocaleString('pt-BR') : '', oficina: m.oficina || '', notaNum: m.notaNum || '', obs: m.observacao || '', desconto: m.desconto || 0,
    editar: { modo: 'manut', reg: m, texto }, linhas: [{ texto, valor: pecas.length ? maoDeObraDe(m) : Math.round(((Number(m.valor) || 0) + (Number(m.desconto) || 0)) * 100) / 100, classe: classeDe(m), pecas }] });
}
function editarAgendamento(id) {
  const ag = db.agendamentos.find(a => a.id === id); if (!ag) return;
  resolverAlertaId = null; resolverAgendamentoId = null; const texto = textoServico(ag);
  abrirNotaServicos({ placa: ag.placa, modo: 'agendar', dataPrevista: ag.dataPrevista || '', criticidade: normCrit(ag.criticidade) || 'P3', obs: ag.observacao || '', oficina: ag.oficina || '', notaNum: ag.notaNum || '',
    editar: { modo: 'agend', reg: ag, texto }, linhas: [{ texto, valor: maoDeObraAg(ag), classe: classeDe(ag), pecas: ag.pecas || [] }] });
}
async function excluirManutencao(id) {
  if (GF.perfil() === 'mecanico') return toast("Acesso negado: Apenas gestores podem excluir.", true);
  
  const quer = await confirmarCustom('Excluir do histórico', 'Este lançamento sai do histórico do caminhão (e as peças voltam para o estoque). Não dá para desfazer.');
  if (!quer) return false;
  const m = db.manutencoes.find(x => x.id === id); db.manutencoes = db.manutencoes.filter(x => x.id !== id); salvarCache(); renderTelaAtual(); sincronizarAlertas(false); toast('Excluindo...');
  execBackground(async () => { 
    const orfaos = m ? db.alertas.filter(a => a.status === 'resolvido' && a.placa === m.placa && a.dataResolucao === m.data) : [];
    await apiLote([acaoLote('deleteManutencao', { id })].concat(orfaos.map(a => acaoLote('deleteAlerta', { id: a.id }))));
    sincronizarAlertas(true); 
  }, 'Erro ao excluir');
  return true;
}
function cancelarAgendamento(id) { 
  if (GF.perfil() === 'mecanico') return toast("Acesso negado: Apenas gestores podem excluir.", true);
  
  db.agendamentos = db.agendamentos.filter(a => a.id !== id); salvarCache(); renderTelaAtual(); toast('Cancelado...'); execBackground(async () => { await apiPost('deleteAgendamento', { id }); }, 'Erro cancelar'); 
}

/* ================= ABA 3: DASHBOARD ANALÍTICO ================= */

window.limparFiltroDatasDashboard = function() {
  document.getElementById('dashDataInicio').value = '';
  document.getElementById('dashDataFim').value = '';
  renderDashboard();
}

/** Dois hodômetros no mesmo caminhão (HAC3900: o posto anota o painel, 343 mil; o rastreador, 2,68 milhões): a leitura que cai mais de
    5.000 km e depois volta para a sequência de antes é do outro hodômetro e não entra. Se não volta, foi correção de verdade: continua valendo. */
function semOutroHodometro(leituras) {
  const out = [];
  leituras.forEach((x, i) => {
    const ant = out[out.length - 1];
    if (ant && x.km < ant.km - 5000 && leituras.slice(i + 1).some(y => y.km >= ant.km && y.km - ant.km <= Math.max(5000, 1500 * (y.dia - ant.dia) / 864e5))) return;
    out.push(x);
  });
  return out;
}
function estimarKmNoPeriodo(veiculo, manutencoes, inicioISO, fimISO) {
  const leiturasPorData = new Map();

  manutencoes
    .filter(m => m.placa === veiculo.placa && Number(m.km) > 0 && m.data)
    .forEach(m => {
      const km = Number(m.km);
      const kmExistente = leiturasPorData.get(m.data);
      if (kmExistente === undefined || km > kmExistente) {
        leiturasPorData.set(m.data, km);
      }
    });

  const hoje = hojeLocal();
  const kmAtual = Number(veiculo.kmAtual) || 0;
  const kmNaDataDeHoje = leiturasPorData.get(hoje) || 0;

  if (kmAtual > 0 && kmAtual > kmNaDataDeHoje) {
    leiturasPorData.set(hoje, kmAtual);
  }

  const leituras = semOutroHodometro([...leiturasPorData.entries()]
    .map(([data, km]) => ({ data, km, dia: new Date(`${data}T00:00:00`) }))
    .sort((a, b) => a.dia - b.dia));

  if (leituras.length < 2) {
    return { km: 0, diasCobertos: 0 };
  }

  const inicio = new Date(`${inicioISO}T00:00:00`);
  const fimExclusivo = new Date(`${fimISO}T00:00:00`);
  fimExclusivo.setDate(fimExclusivo.getDate() + 1);

  let kmEstimado = 0;
  let diasCobertos = 0;

  for (let i = 1; i < leituras.length; i++) {
    const anterior = leituras[i - 1];
    const atual = leituras[i];

    const diasEntreLeituras = (atual.dia - anterior.dia) / (24 * 60 * 60 * 1000);

    if (diasEntreLeituras <= 0 || atual.km <= anterior.km) continue;

    let kmEntreLeituras = atual.km - anterior.km;

    // ==========================================
    // 🛑 TRATAMENTO INTELIGENTE DE SALTO / CORREÇÃO:
    // Se a diferença entre duas leituras for maior que 5.000 km de uma só vez,
    // é a correção manual de base do odômetro. Tratamos esse salto como 0 km
    // para não gerar rodagem falsa, sem descartar os demais dados do posto.
    // ==========================================
    if (kmEntreLeituras > 5000) {
      kmEntreLeituras = 0; 
    }

    const kmPorDia = kmEntreLeituras / diasEntreLeituras;

    const inicioSobreposto = Math.max(inicio.getTime(), anterior.dia.getTime());
    const fimSobreposto = Math.min(fimExclusivo.getTime(), atual.dia.getTime());

    if (fimSobreposto <= inicioSobreposto) continue;

    const diasSobrepostos = (fimSobreposto - inicioSobreposto) / (24 * 60 * 60 * 1000);

    kmEstimado += kmPorDia * diasSobrepostos;
    diasCobertos += diasSobrepostos;
  }

  return {
    km: Math.round(kmEstimado),
    diasCobertos: Math.round(diasCobertos * 100) / 100
  };
}

function renderDashboard() {
  const sel = document.getElementById('dashVeiculo'), atual = sel ? sel.value : 'todos'; 
  sel.innerHTML = '<option value="todos">Todos os veículos</option>' + db.veiculos.map(v => `<option value="${v.placa}">${v.placa}</option>`).join(''); 
  if ([...sel.options].some(o => o.value === atual)) sel.value = atual;
  const veiculo = sel.value;
  
  const dtInicioStr = document.getElementById('dashDataInicio').value;
  const dtFimStr = document.getElementById('dashDataFim').value;
  // período maior que o já carregado: busca o histórico e redesenha sozinho quando chegar
  if (typeof App !== 'undefined' && App.precisaHistorico && App.precisaHistorico(dtInicioStr)) App.pedirHistorico(dtInicioStr, true);
  
  let limiteInicio = dtInicioStr ? new Date(dtInicioStr + 'T00:00:00') : new Date('2000-01-01T00:00:00');
  let limiteFim = dtFimStr ? new Date(dtFimStr + 'T23:59:59') : new Date('2100-01-01T23:59:59');

  let maxGasto = 500, maxKm = 500; 
  let kmEstimadoGeral = 0;
  let diasCobertosGeral = 0;
  const chartData = [];
  
  let gastoGeral = 0, manutGeral = 0, kmGeralMatematica = 0, litrosGerais = 0, kmConsumo = 0, litConsumo = 0;

  const porPlaca = {}; db.manutencoes.forEach(m => { (porPlaca[m.placa] || (porPlaca[m.placa] = [])).push(m); });      // agrupa uma vez (antes: varria tudo para cada caminhão)
  const tsData = m => { const t = new Date(m.data).getTime(); return isNaN(t) ? 0 : t; };
  db.veiculos.forEach(v => {
      let msV_All = (porPlaca[v.placa] || []).map(m => [tsData(m), m]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
      let msV_Per = msV_All.filter(m => { let d = new Date(m.data + 'T00:00:00'); return d >= limiteInicio && d <= limiteFim; });
      
      let gastoComb = 0, gastoOfic = 0;
      msV_Per.forEach(m => {
          if (m.tipo === 'abastecimento') {
              gastoComb += Number(m.valor) || 0;
              const lMatch = m.observacao.match(/Qtd:\s*([\d.]+)\s*L/);
              if (lMatch) litrosGerais += parseFloat(lMatch[1]);
          } else if (m.descricao !== 'Registro de KM') {
              gastoOfic += Number(m.valor) || 0;
          }
      });
      gastoOfic += pecasAvulsas(v.placa, dtInicioStr, dtFimStr);
      let gastoTotalV = gastoComb + gastoOfic;
      let qtdeV = msV_Per.filter(m => m.descricao !== 'Registro de KM' && m.tipo !== 'abastecimento').length;
      
      const inicioPeriodoISO = dtInicioStr || (msV_All.find(m => Number(m.km) > 0 && m.data)?.data || hojeLocal());
      const fimPeriodoISO = dtFimStr || hojeLocal();

      let estimativa = { km: 0, diasCobertos: 0 };
      try {
          estimativa = estimarKmNoPeriodo(v, db.manutencoes, inicioPeriodoISO, fimPeriodoISO);
      } catch(e) {
          console.error(e);
      }

      const distanciaReal = Number(estimativa.km) || 0;
      const kmRodadoGrafico = (!dtInicioStr && !dtFimStr) ? (Number(v.kmAtual) || 0) : distanciaReal;

      if (gastoTotalV > maxGasto) maxGasto = gastoTotalV;
      if (kmRodadoGrafico > maxKm) maxKm = kmRodadoGrafico;

      if (veiculo === 'todos' || v.placa === veiculo) {
          kmEstimadoGeral += distanciaReal;
          diasCobertosGeral += (Number(estimativa.diasCobertos) || 0);
          gastoGeral += gastoTotalV; 
          manutGeral += qtdeV; 
          kmGeralMatematica += distanciaReal; 
          if (typeof consumoPares === 'function') { const c = consumoPares(msV_All, dtInicioStr || '', dtFimStr || ''); kmConsumo += c.km; litConsumo += c.lit; }
          
          if (gastoTotalV > 0 || kmRodadoGrafico > 0 || msV_Per.length > 0 || (!dtInicioStr && !dtFimStr)) {
              chartData.push({ placa: v.placa, gastoTotal: gastoTotalV, gastoComb: gastoComb, gastoOfic: gastoOfic, km: kmRodadoGrafico });
          }
      }
  });

  let chartHTML = `<div class="chart-vertical-container">`;
  
  chartData.forEach(d => {
      let hTotal = (d.gastoTotal > 0 && maxGasto > 0) ? Math.max((d.gastoTotal / maxGasto) * 100, 2) : 0;
      let ratioComb = d.gastoTotal > 0 ? (d.gastoComb / d.gastoTotal) : 0;
      let ratioOfic = d.gastoTotal > 0 ? (d.gastoOfic / d.gastoTotal) : 0;
      let hComb = hTotal * ratioComb;
      let hOficina = hTotal * ratioOfic;
      let hKm = (d.km > 0 && maxKm > 0) ? Math.max((d.km / maxKm) * 100, 2) : 0;
      
      chartHTML += `
      <div class="bar-group-wrapper">
        <div class="bar-group">
          <!-- COLUNA 1: FINANCEIRA EMPILHADA -->
          <div class="bar-track">
            ${d.gastoTotal > 0 ? `<div class="bar-col-val" style="bottom: calc(${hTotal}\% + 5px)">${fmtMoeda(d.gastoTotal)}</div>` : ''}
            <div class="bar-col-fill fifa-fuel" style="height:${hComb}%; border-radius: 4px 4px 0 0;" title="Combustível: ${fmtMoeda(d.gastoComb)}"></div>
            <div class="bar-col-fill fifa-office" style="height:${hOficina}%; border-radius: ${hComb === 0 ? '4px 4px 0 0' : '0'};" title="Oficina (mão de obra + peças): ${fmtMoeda(d.gastoOfic)}"></div>
          </div>
          <!-- COLUNA 2: RODAGEM AZUL -->
          <div class="bar-track">
            ${d.km > 0 ? `<div class="bar-col-val" style="bottom: calc(${hKm}\% + 5px)">${fmtKm(d.km)}</div>` : ''}
            <div class="bar-col-fill fifa-km" style="height:${hKm}%; border-radius: 4px 4px 0 0;" title="Rodagem: ${fmtKm(d.km)}"></div>
          </div>
        </div>
        <div class="bar-col-label">${d.placa}</div>
      </div>`;
  });
  chartHTML += `</div>`;
  document.getElementById('dashChartVertical').innerHTML = chartHTML;

  const mediaKmDia = diasCobertosGeral > 0 ? Math.round(kmEstimadoGeral / diasCobertosGeral) : 0;

  let custoKmGlobal = 'R$ 0,00 / km';
  if (kmGeralMatematica > 0) {
     let calc = gastoGeral / kmGeralMatematica;
     custoKmGlobal = (calc > 0 && calc < 0.01) ? calc.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 4 }) + ' / km' : fmtMoeda(calc) + ' / km';
  }
  
  let consumoMedio = litConsumo > 0 ? (kmConsumo / litConsumo).toFixed(2).replace('.', ',') + ' Km/L' : '-';   // tanque a tanque (ver consumoPares)

  document.getElementById('dashKpis').innerHTML = `
    <div class="kpi"><div class="label">Média estimada diária</div><div class="value">${fmtKm(mediaKmDia)}</div></div>
    <div class="kpi"><div class="label">Gasto (combustível + mão de obra + peças)</div><div class="value">${fmtMoeda(gastoGeral)}</div></div>
    <div class="kpi"><div class="label">Visitas à Oficina</div><div class="value">${manutGeral}</div></div>
    <div class="kpi"><div class="label">Consumo de Combustível</div><div class="value" style="color:var(--warning)">${consumoMedio}</div></div>
    <div class="kpi" title="Combustível, mão de obra e peças, divididos pela Rodagem Real no período"><div class="label">Custo por Km Rodado</div><div class="value" style="color:var(--primary)">${custoKmGlobal}</div></div>
  `;

  renderDashboardCiclos();
}

/* ================= RELATÓRIO DE CUSTO (para imprimir/compartilhar com a equipe) ================= */
/** Peças que saíram do estoque direto para um caminhão, sem manutenção lançada. As usadas numa manutenção já estão no valor dela. */
function pecasAvulsas(placa, de, ate) {
  if (typeof Almox === 'undefined') return 0;
  return Math.round(Almox.movs().reduce((t, x) => { const d = String(x.data || '').slice(0, 10); return x.tipo === 'SAIDA' && !x.manutencaoId && x.placa === placa && (!de || d >= de) && (!ate || d <= ate) ? t + (Number(x.quantidade) || 0) * (Number(x.valorUnit) || 0) : t; }, 0) * 100) / 100;
}
/** Com pouca rodagem o R$/km infla: abaixo disto o caminhão não entra no "Maior custo por km" nem na comparação dele. */
const KM_MIN_CUSTO = 350;
/** Em quais lojas ficou o valor de um serviço: a oficina dele; a peça com loja própria (comprada à parte ou na nota de outra loja) vai para a loja dela; a do estoque, para o almoxarifado. */
function lojasDoServico(m, movs) {
  const out = []; let resta = Number(m.valor) || 0;
  (movs || []).forEach(x => { if (x.tipo !== 'SAIDA') return; const f = String(x.fornecedor || '').trim(), o = String(m.oficina || '').trim(); if (x.origem === 'nota' && (!f || /^oficina$/i.test(f) || f.toLowerCase() === o.toLowerCase())) return; const v = Math.min(resta, (Number(x.quantidade) || 0) * (Number(x.valorUnit) || 0)); if (v <= 0) return; resta -= v; out.push([x.origem === 'compra' || x.origem === 'nota' ? f || o : 'Almoxarifado (estoque)', v]); });
  if (resta > 0.004) out.push([String(m.oficina || '').trim(), resta]);
  return out;
}
/** Até dezembro/2026 a loja da peça não era pedida e ia "Transmarina" no lugar dela: nesses lançamentos, Transmarina conta como loja sem identificação. */
function lojaDoRelatorio(nome, dia) { const n = String(nome || '').trim(); return /^transmarina$/i.test(n) && String(dia || '').slice(0, 10) <= '2026-12-31' ? '' : n; }
/** Custos de cada caminhão no período: oficina (separada por classificação), combustível, km rodado e custo por km. */
function dadosRelatorioCusto(de, ate) {
  const dentro = m => m.data >= de && m.data <= ate, linhas = [], servicos = {}, lojas = {}, movs = {};
  if (typeof Almox !== 'undefined') Almox.movs().forEach(x => { if (x.manutencaoId) (movs[x.manutencaoId] = movs[x.manutencaoId] || []).push(x); });
  const naLoja = (nome0, v, dia) => { const nome = lojaDoRelatorio(nome0, dia), n = /^transmarina$/i.test(nome) ? 'Transmarina (oficina própria)' : nome || 'Loja sem identificação', k = n.toLowerCase().replace(/[\s.]+/g, ' ').trim(); (lojas[k] = lojas[k] || { nome: n, valor: 0, vazia: !nome }).valor += v; };
  db.veiculos.forEach(v => {
    const todas = db.manutencoes.filter(m => m.placa === v.placa).sort((a, b) => String(a.data).localeCompare(String(b.data))), per = todas.filter(dentro);
    let ofic = 0, comb = 0, litros = 0, nServ = 0; const porClasse = { PREV: 0, 'CORR-NP': 0, 'CORR-PL': 0, PRED: 0, DET: 0, SIN: 0 };
    per.forEach(m => {
      const val = Number(m.valor) || 0;
      if (m.tipo === 'abastecimento') { comb += val; const l = m._litros || ((String(m.observacao || '').match(/Qtd:\s*([\d.]+)\s*L/) || [])[1]); litros += Number(l) || 0; return; }
      if (m.descricao === 'Registro de KM') return;
      ofic += val; nServ++; porClasse[classeDe(m)] += val;
      const nome = nomeManutencao(m); (servicos[nome] = servicos[nome] || { nome, valor: 0, vezes: 0 }); servicos[nome].valor += val; servicos[nome].vezes++; lojasDoServico(m, movs[m.id]).forEach(([l, v]) => naLoja(l, v, m.data));
    });
    const av = pecasAvulsas(v.placa, de, ate); if (av) { ofic += av; const n = 'Peças do estoque, sem serviço'; (servicos[n] = servicos[n] || { nome: n, valor: 0, vezes: 0 }); servicos[n].valor += av; servicos[n].vezes++; naLoja('Almoxarifado (estoque)', av); }
    let km = 0; try { km = Number(estimarKmNoPeriodo(v, db.manutencoes, de, ate).km) || 0; } catch (e) { km = 0; }
    const cons = typeof consumoPares === 'function' ? consumoPares(todas, de, ate) : { km: 0, lit: 0 };
    const total = ofic + comb;
    if (total > 0 || km > 0) linhas.push({ placa: v.placa, modelo: v.modelo || '', ofic, comb, total, km, nServ, porClasse, custoKm: km > 0 ? total / km : 0, oficKm: km > 0 ? ofic / km : 0, kmL: cons.lit > 0 ? cons.km / cons.lit : 0 });
  });
  linhas.sort((a, b) => b.total - a.total);
  const soma = k => linhas.reduce((t, l) => t + l[k], 0), comKm = linhas.filter(l => l.km >= KM_MIN_CUSTO);
  const maisCaroKm = comKm.slice().sort((a, b) => b.custoKm - a.custoKm)[0] || null, maisOficina = linhas.slice().sort((a, b) => b.ofic - a.ofic)[0] || null;
  return { de, ate, linhas, maisCaro: linhas[0] || null, maisCaroKm, maisOficina, total: soma('total'), ofic: soma('ofic'), comb: soma('comb'), km: soma('km'),
    lojas: Object.values(lojas).filter(x => x.valor > 0.004).sort((a, b) => (a.vazia ? 1 : 0) - (b.vazia ? 1 : 0) || b.valor - a.valor),
    servicos: Object.values(servicos).filter(x => x.valor > 0).sort((a, b) => b.valor - a.valor).slice(0, 6) };
}
/* ---- + e − do relatório: o mesmo período no mês anterior ---- */
const _ultDia = iso => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), 0).getDate();
/** Só compara quando o período começa no dia 1 e fica dentro de um mês. Mês inteiro com mês inteiro; mês pela metade, até o mesmo dia. */
function mesAnteriorDe(de, ate) {
  if (!/-01$/.test(de) || de.slice(0, 7) !== ate.slice(0, 7)) return null;
  const y = Number(de.slice(0, 4)), m = Number(de.slice(5, 7)), pre = (m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0')) + '-', ult = _ultDia(pre + '01');
  const dia = d => pre + String(Number(d.slice(8, 10)) >= _ultDia(d) ? ult : Math.min(Number(d.slice(8, 10)), ult)).padStart(2, '0');
  return { de: pre + '01', ate: dia(ate), dia };
}
/** Até que dia as faturas dos postos já chegaram (igual ao servidor, faturasAte_): vêm por semana, até sábado; vale o posto mais atrasado. */
function faturasAteTela(hoje, abast) {
  const soma = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }, ontem = soma(hoje, -1), min = soma(hoje, -21), por = {};
  (abast || []).forEach(a => { const d = String(a.data || '').slice(0, 10), k = String(a.postoFatura || ''); if (a.origem === 'fatura' && d >= min && d <= ontem && (!por[k] || d > por[k])) por[k] = d; });
  const ks = Object.keys(por), uso = ks.some(k => k) ? ks.filter(k => k) : ks; if (!uso.length) return ontem;
  const ate = uso.map(k => soma(por[k], 6 - new Date(por[k] + 'T12:00:00Z').getUTCDay())).sort()[0]; return ate < ontem ? ate : ontem;
}
/** "+12%", "−8%", "=" (menos de 1%), "novo" (não havia no mês anterior) ou "" (não dá para comparar). */
function variacaoTxt(agora, antes, semNovo) {
  if (!(antes > 0.005)) return agora > 0.005 && !semNovo ? 'novo' : '';
  const p = Math.round((agora / antes - 1) * 100); return p === 0 ? '=' : (p > 0 ? '+' : '−') + Math.abs(p).toLocaleString('pt-BR') + '%';
}
/** Coloca em cada linha (e no total) o quanto mudou do mês anterior. O diesel vai só até a última fatura nos dois meses, senão o mês atual pareceria mais barato. */
function compararRelatorioCusto(r) {
  const p = mesAnteriorDe(r.de, r.ate); if (!p) return r;
  const antes = dadosRelatorioCusto(p.de, p.ate); if (!(antes.total > 0)) return r;
  const fat = faturasAteTela(hojeLocal(), ((typeof App !== 'undefined' && App.dados) || {}).abastecimentos), corta = fat < r.ate, temComb = fat >= r.de;
  const combA = corta && temComb ? dadosRelatorioCusto(r.de, fat) : r, combB = corta && temComb ? dadosRelatorioCusto(p.de, p.dia(fat)) : antes;
  const de = (x, placa) => x.linhas.find(l => l.placa === placa) || { ofic: 0, comb: 0, km: 0 };
  const cmp = (a, b, ca, cb) => { const ta = a.ofic + ca, tb = b.ofic + cb; return { ofic: variacaoTxt(a.ofic, b.ofic), comb: temComb ? variacaoTxt(ca, cb) : '', total: temComb ? variacaoTxt(ta, tb) : '', km: variacaoTxt(a.km, b.km, true),
    custoKm: temComb && a.km >= KM_MIN_CUSTO && b.km >= KM_MIN_CUSTO ? variacaoTxt(ta / a.km, tb / b.km, true) : '' }; };
  r.linhas.forEach(l => { l.cmp = cmp(l, de(antes, l.placa), de(combA, l.placa).comb, de(combB, l.placa).comb); });
  r.cmp = cmp(r, antes, combA.comb, combB.comb); r.antes = { de: p.de, ate: p.ate, comb: corta && temComb ? fat : '', semComb: !temComb };
  return r;
}
function abrirRelatorioCusto() {
  const hoje = hojeLocal(), [y, mo] = hoje.split('-').map(Number), z = n => String(n).padStart(2, '0');
  const ultimoDia = (yy, mm) => new Date(yy, mm, 0).getDate();
  const pmY = mo === 1 ? y - 1 : y, pmM = mo === 1 ? 12 : mo - 1;
  const fDe = document.getElementById('dashDataInicio').value, fAte = document.getElementById('dashDataFim').value;
  const op = [
    ['mes', 'Este mês', `${y}-${z(mo)}-01`, hoje],
    ['passado', 'Mês passado', `${pmY}-${z(pmM)}-01`, `${pmY}-${z(pmM)}-${z(ultimoDia(pmY, pmM))}`],
    ['90', 'Últimos 90 dias', App.isoMenos(90), hoje],
    ['ano', 'Este ano', `${y}-01-01`, hoje]
  ];
  if (fDe || fAte) op.unshift(['filtro', 'Período do filtro', fDe || '2000-01-01', fAte || hoje]);
  const esc = { v: op[0][0] }, seg = h('div', { class: 'os-seg rel-seg', role: 'radiogroup' });
  op.forEach(([k, t, d1, d2]) => { const b = h('button', { type: 'button', class: 'os-seg-b' + (k === esc.v ? ' on' : ''), role: 'radio', 'aria-checked': k === esc.v ? 'true' : 'false' }, h('b', { text: t }), h('small', { text: fmtData(d1) + ' a ' + fmtData(d2) }));
    b.onclick = () => { esc.v = k; seg.querySelectorAll('.os-seg-b').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on ? 'true' : 'false'); }); }; seg.append(b); });
  const periodo = () => op.find(o => o[0] === esc.v);
  const preparar = async () => { const [, , d0, d2] = periodo(), ant = mesAnteriorDe(d0, d2), d1 = ant ? ant.de : d0; if (App.precisaHistorico && App.precisaHistorico(d1)) await App.pedirHistorico(d1, true); const [, nome, a, b] = periodo(); return Object.assign(compararRelatorioCusto(dadosRelatorioCusto(a, b)), { nome }); };
  const imp = h('button', { class: 'btn', type: 'button', text: '🖨️ Gerar relatório (imprimir ou PDF)' }), txt = h('button', { class: 'btn secondary', type: 'button', text: '💬 Copiar resumo para o WhatsApp' });
  logoDataUrl();
  imp.onclick = async () => {
    // a janela abre na hora do toque (senão o navegador bloqueia); o conteúdo entra quando os números ficam prontos
    const w = window.open('', '_blank', 'width=960,height=700'); if (!w) return toast('O navegador bloqueou a janela do relatório. Libere pop-ups para este site.', true);
    w.document.write('<p style="font-family:Arial;padding:30px">Montando o relatório…</p>');
    const r = await preparar(); if (!r.linhas.length) { w.close(); return toast('Nenhum gasto nem rodagem nesse período.', true); }
    imprimirRelatorioCusto(r, w); m.fechar();
  };
  txt.onclick = async () => { const r = await preparar(); if (!r.linhas.length) return toast('Nenhum gasto nem rodagem nesse período.', true); compartilharResumoCusto(r); };
  const m = abrirModal('Relatório de custo por caminhão', h('div', { class: 'rel-cfg' }, h('p', { class: 'hint', text: 'Mostra qual caminhão custou mais no período (oficina + combustível), o custo por km e onde foi o dinheiro. Bom para mostrar à equipe.' }), seg, h('div', { class: 'modal-actions' }, txt, imp)), { largo: true });
}
function textoResumoCusto(r) {
  const brl = v => fmtMoeda(v), L = [], x = (o, k) => o.cmp && o.cmp[k] ? ` (${o.cmp[k]})` : '', y = (o, k) => o.cmp && o.cmp[k] ? ' ' + o.cmp[k] : '';
  L.push(`🚛 *Custo da frota — ${fmtData(r.de)} a ${fmtData(r.ate)}*`);
  L.push(`Total: ${brl(r.total)}${y(r, 'total')} (oficina ${brl(r.ofic)}${y(r, 'ofic')} · combustível ${brl(r.comb)}${y(r, 'comb')})`);
  if (r.antes) L.push(`_+ e −: comparado com ${fmtData(r.antes.de)} a ${fmtData(r.antes.ate)}_`);
  if (r.maisCaro) L.push(`\n💸 *Caminhão mais caro:* ${r.maisCaro.placa} — ${brl(r.maisCaro.total)}${r.maisCaro.km ? ` (${brl(r.maisCaro.custoKm)}/km)` : ''}`);
  if (r.maisCaroKm && (!r.maisCaro || r.maisCaroKm.placa !== r.maisCaro.placa)) L.push(`📈 Maior custo por km: ${r.maisCaroKm.placa} — ${brl(r.maisCaroKm.custoKm)}/km`);
  if (r.maisOficina && r.maisOficina.ofic > 0) L.push(`🔧 Mais gasto com oficina: ${r.maisOficina.placa} — ${brl(r.maisOficina.ofic)}`);
  L.push('\n*Ranking*'); r.linhas.slice(0, 10).forEach((l, i) => L.push(`${i + 1}. ${l.placa} — ${brl(l.total)}${x(l, 'total')}${l.km ? ` · ${fmtKm(l.km)} · ${brl(l.custoKm)}/km` : ''}`));
  if (r.servicos.length) { L.push('\n*Onde mais se gastou na oficina*'); r.servicos.slice(0, 4).forEach(x => L.push(`• ${x.nome}: ${brl(x.valor)} (${x.vezes}x)`)); }
  L.push('\nCuidar do caminhão no dia a dia (checklist, avisar defeito cedo) é o que mais baixa esse custo. 👊');
  return L.join('\n');
}
async function compartilharResumoCusto(r) {
  const t = textoResumoCusto(r);
  try { if (navigator.share) { await navigator.share({ text: t }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(t); toast('Resumo copiado. É só colar no WhatsApp.'); }
  catch (e) { const ta = h('textarea', { rows: 12, readonly: true }); ta.value = t; abrirModal('Copie o resumo', ta); ta.select(); }
}
let _logoDataUrl = null;
async function logoDataUrl() {     // a logo vai embutida no relatório: aparece no PDF e na impressão mesmo sem internet
  if (_logoDataUrl) return _logoDataUrl;
  try { const b = await (await fetch('logotrm.png')).blob(); _logoDataUrl = await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = () => ok(''); fr.readAsDataURL(b); }); } catch (e) { _logoDataUrl = ''; }
  return _logoDataUrl;
}
function imprimirRelatorioCusto(r, janela) {
  const e = escHtml, brl = fmtMoeda, max = Math.max(1, ...r.linhas.map(l => l.total)), logo = _logoDataUrl || new URL('logotrm.png', location.href).href, emitido = new Date().toLocaleString('pt-BR').slice(0, 17);
  const destaque = (rot, l, valor, sub) => l ? `<div class="dest"><div class="dest-rot">${rot}</div><div class="dest-placa">${e(l.placa)}</div><div class="dest-val">${valor}</div><div class="dest-sub">${sub}</div></div>` : '';
  const usadas = Object.keys(CLASSES).filter(k => r.linhas.some(l => l.porClasse[k] > 0));
  // impressora preto e branco: o tipo de oficina vai escrito (sigla + %), não em cores
  const pctClasse = l => Object.keys(CLASSES).filter(k => l.porClasse[k] > 0).sort((a, b) => l.porClasse[b] - l.porClasse[a]).map(k => `<span>${k} ${Math.round(l.porClasse[k] / Math.max(1, l.ofic) * 100)}%</span>`).join('');
  const css = `*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:0;padding:24px 28px;font-size:12px}
  header{display:flex;align-items:center;gap:16px;border-bottom:3px solid #111;padding-bottom:8px;margin-bottom:12px}header img{height:44px}header h1{font-size:20px;margin:0}header p{margin:3px 0 0;color:#444}
  .dests{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:12px}.dest{border:2px solid #111;border-radius:10px;padding:8px 10px}.dest:first-child{background:#111;color:#fff}.dest-rot{font-size:11px;text-transform:uppercase;letter-spacing:.06em;opacity:.8}
  .dest-placa{font-size:22px;font-weight:bold;letter-spacing:.04em;margin:2px 0}.dest-val{font-size:15px;font-weight:bold}.dest-sub{font-size:12px;opacity:.85;margin-top:2px}
  .tot{display:flex;gap:24px;margin:0 0 10px;font-size:12px}.tot b{font-size:15px;display:block}
  table{width:100%;border-collapse:collapse;margin-bottom:10px;font-size:11.5px}th{text-align:left;vertical-align:bottom;font-size:9.5px;line-height:1.2;text-transform:uppercase;letter-spacing:.03em;border-bottom:2px solid #111;padding:4px 5px}th.n{text-align:right}td{padding:4px 5px;border-bottom:1px solid #ddd;vertical-align:middle}tr{break-inside:avoid}
  td.cam{white-space:nowrap}
  td.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}td.mx{font-weight:bold;background:#dedede}td.bar{width:70px}.barra{height:9px;border:1px solid #111;border-radius:2px;overflow:hidden;min-width:60px;background:#fff}.barra i{display:block;height:100%;background:#111}
  .vr{display:inline-block;min-width:36px;margin-left:5px;font-style:normal;font-weight:bold;font-size:9.5px;text-align:left}.tot .vr{font-size:11px;min-width:0;margin-left:6px}
  .cmp td.bar,.cmp th.bar{display:none}.cmp td,.cmp th{padding:6px 5px}.cmp td.n{border-left:1px solid #ddd}.cmp th.n{text-align:left}.cmp td.tipo{border-left:1px solid #ddd}
  td.tipo{font-size:9.5px;line-height:1.3;white-space:nowrap}td.tipo span{display:block}
  .leg{font-size:10.5px;line-height:1.5;color:#222;margin:0 0 7px}.legs{margin-top:16px;padding-top:10px;border-top:1px solid #111;break-inside:avoid}.fonte{margin-top:12px;font-size:10px;line-height:1.5;color:#444;break-inside:avoid}.fonte b{color:#111}
  h2{font-size:14px;margin:0 0 6px;break-after:avoid}.onde{display:grid;grid-template-columns:1fr 1fr;gap:24px;break-inside:avoid}.serv li.semloja{color:#555;font-style:italic}.serv{margin:0;padding:0;list-style:none}.serv li{padding:3px 0;border-bottom:1px dotted #bbb;break-inside:avoid;display:flex;justify-content:space-between;gap:10px}
  /* margem zero na folha: é o que tira a data, a hora e o título que o navegador põe no papel; quem dá a margem é a moldura, repetida em cada página */
  .folha,.folha>tbody>tr>td{width:100%;margin:0;padding:0;border:0;font-size:12px}.folha>*>tr{break-inside:auto}.folha>thead td,.folha>tfoot td{padding:0;border:0;height:0}
  @media print{@page{size:A4;margin:0}body{padding:0 10mm}.folha>thead td,.folha>tfoot td{height:10mm}}`;
  // o mais alto de cada coluna (no Km/L, o mais baixo) ganha o fundo cinza (o 1º lugar em si não tem destaque); no R$/km, só quem rodou o mínimo
  const melhor = (k, serve, menor) => r.linhas.filter(l => l[k] > 0 && (!serve || serve(l))).reduce((a, l) => !a || (menor ? l[k] < a[k] : l[k] > a[k]) ? l : a, null), topo = { total: melhor('total'), ofic: melhor('ofic'), comb: melhor('comb'), km: melhor('km'), custoKm: melhor('custoKm', l => l.km >= KM_MIN_CUSTO), kmL: melhor('kmL', null, true) };
  const mx = (l, k) => topo[k] === l && r.linhas.length > 1 ? ' mx' : '';
  const vr = (o, k) => r.antes ? `<i class="vr">${(o.cmp && o.cmp[k]) || ''}</i>` : '';
  const num = v => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });      // na tabela o "R$" fica no título da coluna: menos coisa por linha
  const tabela = r.linhas.map((l, i) => `<tr><td>${i + 1}º</td><td class="cam"><b>${e(l.placa)}</b></td>
    <td class="bar"><div class="barra"><i style="width:${(l.total / max * 100).toFixed(1)}%"></i></div></td><td class="n${mx(l, 'total')}"><b>${num(l.total)}</b>${vr(l, 'total')}</td><td class="n${mx(l, 'ofic')}">${num(l.ofic)}${vr(l, 'ofic')}</td><td class="n${mx(l, 'comb')}">${num(l.comb)}${vr(l, 'comb')}</td>
    <td class="n${mx(l, 'km')}">${l.km ? Math.round(l.km).toLocaleString('pt-BR') : '-'}${vr(l, 'km')}</td><td class="n${mx(l, 'custoKm')}">${l.km ? num(l.custoKm) : '-'}${vr(l, 'custoKm')}</td><td class="n${mx(l, 'kmL')}">${l.kmL ? l.kmL.toFixed(2).replace('.', ',') : '-'}</td><td class="tipo">${l.ofic > 0 ? pctClasse(l) : '-'}</td></tr>`).join('');
  const corpo = `<header><img src="${logo}" alt="Transmarina"><div><h1>Custo da frota por caminhão</h1><p>${e(r.nome)}: ${fmtData(r.de)} a ${fmtData(r.ate)} · emitido em ${emitido}</p></div></header>
    <div class="dests">${destaque('💸 Caminhão mais caro', r.maisCaro, r.maisCaro ? brl(r.maisCaro.total) : '', r.maisCaro ? `oficina ${brl(r.maisCaro.ofic)} · combustível ${brl(r.maisCaro.comb)}` : '')}
      ${destaque('📈 Maior custo por km', r.maisCaroKm, r.maisCaroKm ? brl(r.maisCaroKm.custoKm) + ' / km' : '', r.maisCaroKm ? fmtKm(r.maisCaroKm.km) + ' rodados no período' : '')}
      ${destaque('🔧 Mais gasto com oficina', r.maisOficina && r.maisOficina.ofic > 0 ? r.maisOficina : null, r.maisOficina ? brl(r.maisOficina.ofic) : '', r.maisOficina ? r.maisOficina.nServ + ' serviço(s)' : '')}</div>
    <div class="tot"><div>Total da frota<b>${brl(r.total)}${vr(r, 'total')}</b></div><div>Oficina<b>${brl(r.ofic)}${vr(r, 'ofic')}</b></div><div>Combustível<b>${brl(r.comb)}${vr(r, 'comb')}</b></div><div>Rodagem estimada<b>${fmtKm(r.km)}${vr(r, 'km')}</b></div><div>Custo médio<b>${r.km ? brl(r.total / r.km) + ' / km' : '-'}${vr(r, 'custoKm')}</b></div></div>
    <table class="${r.antes ? 'cmp' : ''}"><thead><tr><th></th><th>Caminhão</th><th class="bar"></th><th class="n">Total (R$)</th><th class="n">Oficina (R$)</th><th class="n">Combustível (R$)</th><th class="n">Km</th><th class="n">R$/km</th><th class="n kml">Km/L</th><th>Oficina<br>por tipo</th></tr></thead><tbody>${tabela}</tbody></table>
    ${r.servicos.length ? `<div class="onde"><div><h2>Onde mais se gastou na oficina</h2><ul class="serv">${r.servicos.map(x => `<li><span>${e(x.nome)} <small>(${x.vezes}x)</small></span><b>${brl(x.valor)}</b></li>`).join('')}</ul></div>
      <div><h2>Lojas com mais gastos</h2><ul class="serv">${r.lojas.filter(x => !x.vazia).slice(0, 6).map(x => `<li><span>${e(x.nome)}</span><b>${brl(x.valor)}</b></li>`).join('')}${r.lojas.filter(x => x.vazia).map(x => `<li class="semloja"><span>${e(x.nome)}</span><b>${brl(x.valor)}</b></li>`).join('')}</ul></div></div>` : ''}
    <div class="legs">${usadas.length ? `<p class="leg"><b>Oficina por tipo:</b> ${usadas.map(k => `<b>${k}</b> ${CLASSE_CURTA[k]}`).join(' · ')}</p>` : ''}
      ${r.antes ? `<p class="leg"><b>Porcentagem (%):</b> Comparado com o mesmo período do mês passado (${fmtData(r.antes.de)} a ${fmtData(r.antes.ate)}). <b>=</b> Mudou menos de 1%; <b>novo:</b> não teve esse gasto no mês anterior.</p>` : ''}
      <p class="leg"><b>Fundo cinza:</b> Maior valor de cada coluna (no Km/L, o menor, que é o pior consumo).</p>
      <p class="leg">"Maior custo por km" só considera a partir de ${KM_MIN_CUSTO} km no período, porque com pouca rodagem infla o número. Oficina soma mão de obra e peças. Combustível vem diretamente das faturas do posto.</p></div>
    <div class="fonte"><b>Fonte dos dados:</b> Painel Transmarina. Oficina: manutenções, notas e peças lançadas. Combustível: faturas dos postos${r.antes && r.antes.comb ? `, completas até ${fmtData(r.antes.comb)} (a porcentagem compara os dois meses só até esse dia)` : r.antes && r.antes.semComb ? ' (as deste período ainda não chegaram, por isso o combustível e o total ficam sem porcentagem)' : ''}. Km: rastreador e hodômetro anotado nos abastecimentos.</div>
`;
  const w = janela || window.open('', '_blank', 'width=960,height=700'); if (!w) { toast('O navegador bloqueou a janela do relatório. Libere pop-ups para este site.', true); return; }
  w.document.open(); w.document.write(`<html><head><title>Custo por caminhão · ${fmtData(r.de)} a ${fmtData(r.ate)}</title><style>${css}</style></head><body><table class="folha"><thead><tr><td></td></tr></thead><tbody><tr><td>${corpo}</td></tr></tbody><tfoot><tr><td></td></tr></tfoot></table></body></html>`); w.document.close(); w.focus();
  const img = w.document.querySelector('img'); const imprimir = () => setTimeout(() => w.print(), 300); if (img && !img.complete) { img.onload = imprimir; img.onerror = imprimir; } else imprimir();
}

/* ================= ABA 4: ALERTAS ================= */
/** Aferição do tacógrafo: vale a data do certificado (não o dia de hoje nem o KM). Grava no histórico e o próximo aviso conta dela. */
function informarAfericao(a) {
  const ult = ultimaManut(a.placa, a.tipo), data = h('input', { type: 'date', max: hojeLocal(), 'aria-label': 'Data da aferição' }), msg = h('div', { class: 'msg' });
  const salvar = h('button', { class: 'btn', type: 'button', text: 'Salvar', onclick: () => {
    const d = data.value; if (!d || d > hojeLocal() || d < '2000-01-01') { msg.className = 'msg err'; msg.textContent = !d ? 'Escolha a data que está no certificado.' : 'Confira a data: ela não pode ser no futuro.'; return; }
    if (ult && d <= ult.data) { msg.className = 'msg err'; msg.textContent = 'Já existe uma aferição de ' + fmtData(ult.data) + '. A nova precisa ser depois dela.'; return; }
    m.fechar();
    const registro = { id: gerarId(), placa: a.placa, tipo: a.tipo, descricao: '', km: 0, data: d, valor: 0, observacao: 'Data do certificado', nome: GF.nome() + ' (em ' + dataHoraAtual() + ')' };
    db.manutencoes.push(registro); db.alertas = db.alertas.filter(x => x.id !== a.id); salvarCache(); renderTelaAtual(); toast('Aferição de ' + fmtData(d) + ' gravada. A próxima vence em ' + fmtData(calcularLimite(a.placa, a.tipo).limiteData) + '.');
    execBackground(async () => { await apiLote([acaoLote('addManutencao', registro), acaoLote('deleteAlerta', { id: a.id })]); sincronizarAlertas(true); renderTelaAtual(); }, 'Erro ao gravar a aferição');
  } });
  const m = abrirModal('Tacógrafo · ' + a.placa, h('div', {}, h('p', { class: 'hint', text: 'Informe a data da última aferição, a que está no certificado. Se teve custo, use Lançar manutenção e escreva "aferição do tacógrafo".' }),
    h('div', { class: 'field' }, h('label', { text: 'Data da aferição' }), data), msg, h('div', { class: 'modal-actions' }, h('button', { class: 'btn secondary', type: 'button', text: 'Cancelar', onclick: () => m.fechar() }), salvar)));
}
async function marcarResolvido(id) { 
  const a = db.alertas.find(x => x.id === id); if (!a) return;
  if (a.tipo === 'afericao_tacografo') return informarAfericao(a);
  const v = db.veiculos.find(x => x.placa === a.placa);
  let kmInformado = await pedirKmCustom('Registrar KM', `Alerta: ${nomeTipo(a.tipo)}\n\nInforme o KM ATUAL do veículo ${a.placa} no momento desta troca:`, v ? v.kmAtual : '');
  if (kmInformado === null) return;
  let kmParsed = parseNumeroBR(kmInformado);
  if (isNaN(kmParsed) || kmParsed <= 0) kmParsed = v ? v.kmAtual : 0;
  
  const validacao = validarSaltoKm(a.placa, kmParsed, hojeISO(), false);
  if(validacao) {
     if (validacao.erro) return toast(validacao.msg, true);
     if (validacao.alerta) { const quer = await confirmarCustom('Aviso de KM', validacao.msg); if (!quer) return; }
  }
  if (v && kmParsed > v.kmAtual) v.kmAtual = kmParsed;
  
  const registro = { id: gerarId(), placa: a.placa, tipo: TIPOS_RASTREADOS.includes(a.tipo) ? a.tipo : 'outro', descricao: !TIPOS_RASTREADOS.includes(a.tipo) ? a.tipo : '', km: kmParsed, data: hojeISO(), valor: 0, observacao: '', nome: (GF.nome()) + " (em " + dataHoraAtual() + ")" };
  db.manutencoes.push(registro); db.alertas = db.alertas.filter(x => x.id !== a.id); salvarCache(); renderTelaAtual(); toast('Marcado como resolvido no histórico!');
  execBackground(async () => { await apiLote([acaoLote('addManutencao', registro), acaoLote('deleteAlerta', { id: a.id }), acaoLote('updateKmVeiculo', { placa: a.placa, kmAtual: kmParsed })]); sincronizarAlertas(true); }, 'Erro marcar resolvido');
}

function alterarAlerta(id, status) {
  const a = db.alertas.find(x => x.id === id); if (!a) return;
  a.status = status; a.dataAnalise = status === 'analise' ? hojeISO() : null; a.classificadoPor = quemEQuando(); salvarCache(); renderTelaAtual(); execBackground(async () => { await apiPost('updateAlerta', { id, status, dataAnalise: a.dataAnalise, dataResolucao: null, classificadoPor: a.classificadoPor }); }, 'Erro alerta');
}
function resolverOcorrenciaGF(id) {
  const o = ((App.dados || {}).ocorrencias || []).find(x => x.id === id); if (!o) return;
  abrirResolverOcorrencia(o, () => renderTelaAtual());
}
/** Resolver ocorrência do motorista: abre o mesmo "Lançar manutenção" (vários serviços, mão de obra, peças, nota), já com a
    ocorrência. Salvando, vai para o histórico do caminhão e a ocorrência fica resolvida; ou "Só marcar como resolvida".
    Usado no GF, no quadro de OS e na tela de Ocorrências do Fleet. */
async function abrirResolverOcorrencia(o, depois) {
  const ag = agDaOc(o.id);      // já agendada: conclui o agendamento (traz as peças e o valor), senão ele ficaria sobrando
  if (ag) { if (await confirmarCustom('Concluir pelo agendamento', 'O conserto desta ocorrência está agendado: ' + textoServico(ag) + '.\n\nVou abrir ele com o que já foi preenchido. Ao salvar, a ocorrência fica resolvida.')) resolverAgendamento(ag.id); return; }
  const d = (typeof App !== 'undefined' && App.dados) || {}, m = (d.motoristas || []).find(x => x.id === o.motoristaId);
  abrirNotaServicos({ placa: o.placa, ocorrencia: Object.assign({}, o, { motoristaNome: m ? m.nome : '', dataHora: o.dataAbertura }), depois: () => { if (o.status !== 'RESOLVIDA') { o.status = 'RESOLVIDA'; o.resolvidoEm = hojeLocal() + ' ' + new Date().toTimeString().slice(0, 8); o.resolvidoPor = GF.nome(); } if (depois) depois();
    // a OS do item pode ter sido concluída e o caminhão liberado no servidor: traz a situação nova
    if (typeof App !== 'undefined' && App.recarregar) App.recarregar(true); } });
}
/** Ocorrência: a oficina começou (ou parou) de mexer. Fica na coluna "Em andamento" do quadro. */
function andamentoOcorrenciaGF(id, liga) {
  const o = ((App.dados || {}).ocorrencias || []).find(x => x.id === id); if (!o) return;
  const antes = o.status; o.status = liga ? 'EM_ANDAMENTO' : 'ABERTA'; renderTelaAtual(); toast(liga ? 'Ocorrência em andamento.' : 'Ocorrência voltou para aberta.');
  execBackground(async () => { try { await apiPost('andamentoOcorrencia', { id, andamento: !!liga }); renderTelaAtual(); } catch (e) { o.status = antes; renderTelaAtual(); throw e; } }, 'Não foi possível mudar a ocorrência');
}
/** Pendente com motivo. Item que já está numa OS: muda só a pendência dele; senão abre uma OS para ele, já na coluna Pendente. ref: alerta · agend · oc */
function itemPendente(ref, id) {
  if (ref === 'agend' && !osDoItem(ref, id)) { const x = ocsDoAg(db.agendamentos.find(a => a.id === id))[0]; if (x) { ref = 'oc'; id = x.id; } }      // agendamento ligado: a pendência é a da ocorrência
  const ja = osDoItem(ref, id), semAg = t => String(t).replace(/ \(agendado\)$/, ''), curto = t => semAg(t).replace(/^Ocorrência:\s*/, '') + '. Qual é a pendência?';
  if (ja) { const l = osItensDe(ja), i = l.find(x => x.ref === ref && String(x.id) === String(id)); return l.length > 1 ? osItemPendente(ja, i) : osPendente(ja.id, curto(i.nome)); }
  const it = osItens().find(i => i.ref === ref && String(i.refId) === String(id)); if (!it) return toast('Item não encontrado. Atualize a tela.', true);
  pendenciaModal('Marcar como pendente · ' + it.placa, curto(it.nome), {}, async d => {
    try {
      const r = await apiPost('criarOS', { ordens: [Object.assign({ placa: it.placa, criticidade: it.crit, tipo: it.classe || 'CORR-PL', oficina: 'interna', itens: [{ ref, id: it.refId, nome: semAg(it.nome), crit: it.crit, classe: it.classe }] }, d.pecas ? { pecas: d.pecas } : { pendente: d.motivo })] });
      const o = r && r.os && r.os[0]; if (o) { const l = App.dados.os || (App.dados.os = []), k = l.findIndex(x => x.id === o.id); if (k >= 0) l[k] = o; else l.push(o); }
      renderTelaAtual(); toast(o ? o.numero + ' criada como pendente.' : 'Pendência registrada.'); return true;
    } catch (e) { toast('Não foi possível marcar como pendente: ' + e.message, true); return false; }
  });
}
/** O mesmo problema em outros caminhões: copia a ocorrência e registra quem relatou (motorista ganha pontos por caminhão). */
function copiarOcorrenciaGF(id) {
  const d = App.dados || {}, o = (d.ocorrencias || []).find(x => x.id === id); if (!o) return;
  const placas = db.veiculos.filter(v => v.placa !== o.placa && String(v.ativo || 'SIM').toUpperCase() !== 'NAO').map(v => v.placa).sort();
  const marcadas = new Set(), lista = h('div', { class: 'oc-cp-placas' }, placas.map(p => h('label', { class: 'oc-cp-placa' }, h('input', { type: 'checkbox', onchange: e => { e.target.checked ? marcadas.add(p) : marcadas.delete(p); } }), h('span', { text: p }))));
  const mots = (d.motoristas || []).filter(m => String(m.status || 'Ativo').toLowerCase() !== 'inativo').sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
  const sel = h('select', { 'aria-label': 'Quem relatou' }, h('option', { value: '', text: 'Escolha quem relatou…' }), mots.map(m => h('option', { value: 'm:' + m.id, text: '🚚 ' + m.nome })), h('option', { value: 'outro', text: 'Outra pessoa (gestão, oficina…)' }));
  const outro = h('input', { type: 'text', maxlength: 60, placeholder: 'Nome de quem relatou', hidden: true, 'aria-label': 'Nome de quem relatou' });
  const msg = h('div', { class: 'msg' }), dica = h('div', { class: 'hint' });
  sel.onchange = () => { outro.hidden = sel.value !== 'outro'; dica.textContent = sel.value.startsWith('m:') ? 'O motorista ganha pontos por caminhão em que o problema for copiado.' : ''; if (!outro.hidden) outro.focus(); };
  const ok = h('button', { type: 'button', class: 'btn', text: '📋 Copiar' });
  const m = abrirModal('Copiar ocorrência', h('div', {}, h('p', { class: 'hint', text: o.placa + ' · ' + (o.item || 'Ocorrência') + (o.descricao ? ' — ' + o.descricao : '') }),
    h('div', { class: 'field' }, h('label', { text: 'Também acontece em' }), lista), h('div', { class: 'field' }, h('label', { text: 'Quem relatou' }), sel, outro), dica, msg,
    h('div', { class: 'modal-actions' }, h('button', { type: 'button', class: 'btn secondary', text: 'Voltar', onclick: () => m.fechar() }), ok)));
  ok.onclick = async () => {
    if (!marcadas.size) return mensagem(msg, 'Marque pelo menos um caminhão.');
    if (!sel.value) return mensagem(msg, 'Diga quem relatou.'); if (sel.value === 'outro' && outro.value.trim().length < 2) return mensagem(msg, 'Escreva o nome de quem relatou.');
    ok.disabled = true; ok.textContent = 'Copiando…';
    try {
      const r = await apiPost('copiarOcorrencia', Object.assign({ id, placas: Array.from(marcadas) }, sel.value.startsWith('m:') ? { motoristaId: sel.value.slice(2) } : { relator: outro.value.trim() }));
      m.fechar(); renderTelaAtual();
      toast((r.criadas.length ? 'Copiada para ' + r.criadas.map(c => c.placa).join(', ') : 'Nada copiado') + (r.puladas && r.puladas.length ? ' · já existia em ' + r.puladas.join(', ') : '') + (r.pontos ? ' · +' + r.pontos + ' pontos para o motorista' : '') + '.');
    } catch (e) { ok.disabled = false; ok.textContent = '📋 Copiar'; mensagem(msg, e.message); }
  };
}
/** Selo de "mesmo problema de novo": Nª vez (somada na que estava aberta) ou voltou depois de resolvida. */
function seloRepeticao(o) {
  const n = Number(o.vezes) || 1, t = n > 1 ? n + 'ª vez' : o.reincidencia ? 'Voltou' : '';
  return t ? `<span class="oc-rep" title="${escAttr(n > 1 ? 'O mesmo problema foi relatado ' + n + ' vezes' + (o.ultimoRelato ? ', o último em ' + fmtQuando(o.ultimoRelato) : '') : o.reincidencia)}">🔁 ${t}</span> ` : '';
}
/** Gestão apaga a ocorrência (engano ou duplicada): sai da lista, das OS e do histórico do caminhão. */
async function apagarOcorrenciaGF(id, obj) {
  const o = obj || ((App.dados || {}).ocorrencias || []).find(x => x.id === id); if (!o) return;
  const mt = await pedirTextoCustom('Apagar ocorrência', o.placa + ' · ' + (o.item || 'Ocorrência') + '\nEla some da lista, das OS e do histórico do caminhão. Não dá para desfazer.\nPor que apagar? (fica registrado)');
  if (mt === null) return; if (String(mt).trim().length < 3) return toast('Escreva o motivo.', true);
  try { const r = await apiPost('excluirOcorrencia', { id, motivo: String(mt).trim() }); toast('Ocorrência apagada' + (r && r.osApagadas ? ' (e ' + r.osApagadas + ' OS)' : '') + (r && r.liberou ? '. ' + o.placa + ' liberado.' : '.')); App.recarregar(true); }
  catch (e) { toast(e.message, true); }
}
function reabrirOcorrenciaGF(id) {
  const d = App.dados, o = (d.ocorrencias || []).find(x => x.id === id); if (!o) return;
  const antes = { status: o.status, resolvidoEm: o.resolvidoEm, resolvidoPor: o.resolvidoPor };
  o.status = 'ABERTA'; o.resolvidoEm = ''; o.resolvidoPor = '';
  const semValor = db.manutencoes.filter(m => m.ocorrenciaId === id && !m.valor); db.manutencoes = db.manutencoes.filter(m => semValor.indexOf(m) < 0);
  renderTelaAtual(); toast('Ocorrência reaberta: voltou para pendente.');
  execBackground(async () => { try { await apiPost('reabrirOcorrencia', { id }); } catch (e) { Object.assign(o, antes); db.manutencoes = db.manutencoes.concat(semValor); renderTelaAtual(); throw e; } }, 'Não foi possível reabrir a ocorrência');
}
function marcarAnalise(id) { alterarAlerta(id, 'analise'); }
function reabrirAlerta(id) { alterarAlerta(id, 'ativo'); }

async function reativarResolvido(id) { 
  const m = db.manutencoes.find(x => x.id === id); if (!m) return;
  const quer = await confirmarCustom('Desfazer Manutenção', `Isto apagará o registro de ${fmtMoeda(m.valor)} do histórico do ${m.placa} e recriará a pendência. Confirma?`);
  if (!quer) return;
  db.manutencoes = db.manutencoes.filter(x => x.id !== m.id);
  const novoAg = { id: gerarId(), placa: m.placa, tipo: m.tipo, descricao: m.descricao, dataPrevista: m.data, valor: m.valor, observacao: m.observacao, criadoEm: hojeISO(), nome: GF.nome() };
  db.agendamentos.push(novoAg); salvarCache(); renderTelaAtual(); sincronizarAlertas(false); toast('Desfeito! Voltou para agendamentos.');
  execBackground(async () => { await apiLote([acaoLote('deleteManutencao', { id: m.id }), acaoLote('addAgendamento', novoAg)]); sincronizarAlertas(true); }, 'Erro desfazer');
}

function iniciarAnaliseAgendamento(id) {
  const ag = db.agendamentos.find(a => a.id === id); if (!ag) return;
  const tipoA = ag.tipo === 'outro' ? ag.descricao : ag.tipo;
  let ex = db.alertas.find(a => a.placa === ag.placa && normPeca(a.tipo) === normPeca(tipoA) && a.status !== 'resolvido');
  if (ex) { ex.status = 'analise'; ex.dataAnalise = hojeISO(); ex.classificadoPor = quemEQuando(); salvarCache(); renderTelaAtual(); execBackground(async () => { await apiPost('updateAlerta', { id: ex.id, status: 'analise', dataAnalise: ex.dataAnalise, classificadoPor: ex.classificadoPor }); }, 'Erro andamento'); } 
  else { const novoAlerta = { id: gerarId(), placa: ag.placa, tipo: tipoA, status: 'analise', dataAnalise: hojeISO(), dataResolucao: null, classificadoPor: quemEQuando() }; db.alertas.push(novoAlerta); salvarCache(); renderTelaAtual(); execBackground(async () => { await apiPost('addAlerta', novoAlerta); }, 'Erro andamento'); }
}
function irParaVeiculo(placa) { Hub.ir('frota'); selecionarVeiculo(placa); }
const estadoAccordions = { aprovar: true, ocorrencia: true, atrasado: true, pendente: true, andamento: true, resolvido: false };
/* Resolvido = todo o histórico (milhares de linhas): desenha só os mais recentes e mostra mais quando pedir. */
let limiteResolvidos = 60;
function htmlResolvidos(manuts, ocsRes) {
  const todos = manuts.map(a => ({ d: String(a.dataResolucao || ''), a })).concat(ocsRes.map(o => ({ d: String(o.resolvidoEm || o.dataAbertura || ''), o })))
    .sort((x, y) => y.d.slice(0, 10).localeCompare(x.d.slice(0, 10)));
  const html = todos.slice(0, limiteResolvidos).map(x => x.a ? montarCardAlerta(x.a) : montarCardOcorrencia(x.o, true)).join('');
  const resto = todos.length - limiteResolvidos;
  return html + (resto > 0 ? `<button type="button" class="btn secondary mais-resolvidos" onclick="limiteResolvidos += 100; renderAlertas()">Mostrar mais ${Math.min(100, resto)} (de ${resto})</button>` : '');
}
function toggleSecaoAlerta(header, secaoId) {
  const corpo = header.nextElementSibling; const seta = header.querySelector('.alert-secao-seta'); const estavaAberto = corpo.style.display !== 'none';
  corpo.style.display = estavaAberto ? 'none' : 'block'; seta.textContent = estavaAberto ? '▸' : '▾'; estadoAccordions[secaoId] = !estavaAberto; 
}
/** Aviso do tacógrafo que ainda não venceu: { semData } (ninguém informou a última aferição) ou { vence, dias }. null = não é o caso (vencido, agendado, em andamento, outro serviço). */
function tacografoAviso(a) {
  if (a.tipo !== 'afericao_tacografo' || a.status !== 'ativo' || db.agendamentos.some(g => g.placa === a.placa && g.tipo === a.tipo)) return null;
  const i = calcularLimite(a.placa, a.tipo); if (!i || !i.temUltima) return { semData: true };
  const hoje = hojeLocal(); return i.limiteData && hoje < i.limiteData ? { vence: i.limiteData, dias: Math.round((new Date(i.limiteData + 'T12:00:00') - new Date(hoje + 'T12:00:00')) / 864e5) } : null;
}
function grupoAlerta(a) { if (a.status === 'resolvido') return 'resolvido'; if (a.status === 'analise') return 'andamento'; if (tacografoAviso(a)) return 'pendente'; const ag = db.agendamentos.find(ag => ag.placa === a.placa && ag.tipo === a.tipo); return (!ag || (ag.dataPrevista && ag.dataPrevista < hojeLocal())) ? 'atrasado' : 'pendente'; }
function dataCriacaoAlertaTs(a) { const p = String(a.id || '').split('_'); if (p.length >= 2) { const ts = parseInt(p[1], 36); if (!isNaN(ts)) return ts; } return Date.now(); }

function dicaAlerta(a, grp) {
  const rot = { atrasado: 'Atrasado', pendente: 'Pendente', andamento: 'Em andamento', resolvido: 'Resolvido' }[grp] || grp;
  let quem = a.classificadoPor || '';
  if (grp === 'resolvido') quem = a.nome || quem;
  if (grp === 'atrasado' && !quem) quem = 'Sistema (automático)';
  return quem ? (grp === 'resolvido' ? `👤 Resolvido por: ${quem}` : `👤 ${rot} — classificado por: ${quem}`) : `👤 ${rot} — sem registro de quem classificou`;
}
function dicaAgendamento(ag, rot) { return `👤 ${rot} — ${quemQuando(ag, 'Programado')}`; }
/** Quem lançou/programou e quando (e a última alteração, se houve). Registros antigos não têm a hora: mostra só o nome. */
/** O GF antigo gravava a data junto do nome: "João Paulo (em 10/11 às 16:12)". Separa as duas coisas. */
function separarNomeData(nome) {
  const t = String(nome || ''), m = t.match(/^(.*?)\s*\(em\s+(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)(?:\s+(?:às|as)\s+(\d{1,2}:\d{2}))?\)\s*$/i);
  return m ? { nome: m[1].trim(), quando: m[2] + (m[3] ? ' às ' + m[3] : '') } : { nome: t, quando: '' };
}
function quemQuando(r, verbo) {
  const nd = separarNomeData(r.nome); r = Object.assign({}, r, { nome: nd.nome });
  const cr = String(r.criadoEmTxt || ''), alt = String(r.alteradoEm || ''), temHora = x => /\d{2}:\d{2}/.test(x);
  if (r.criadoPor) {
    let t = verbo + ' por ' + r.criadoPor + (cr ? ' em ' + fmtQuando(cr) : '');
    if (alt && alt.slice(0, 16) !== cr.slice(0, 16)) t += ' · alterado por ' + (r.nome || '—') + ' em ' + fmtQuando(alt);
    return t;
  }
  if (alt) return 'Último registro por ' + (r.nome || 'não identificado') + ' em ' + fmtQuando(alt);
  return (r.nome ? 'Registrado por ' + r.nome : 'Sem autor registrado') + (cr && temHora(cr) ? ' em ' + fmtQuando(cr) : nd.quando ? ' em ' + nd.quando : cr ? ' em ' + fmtData(cr.slice(0, 10)) : ' (sem data registrada)');
}
/** Ocorrências abertas pelos motoristas (checklist) para este caminhão, no mesmo estilo dos cards de alerta. */
/* Ocorrências dos motoristas (checklist aprovado ou defeito relatado) que estão pendentes: entram no GF como pendência. */
/* ---------- Caminhão parado: marcado pela placa, aparece em todos os alertas daquele caminhão ---------- */
function veiculoParado(placa) { const v = db.veiculos.find(x => x.placa === placa); return v && v.paradoDesde ? v : null; }
function fmtQuando(dh) { const t = String(dh || ''); return t.length >= 10 ? fmtData(t.slice(0, 10)) + (t.length >= 16 ? ' ' + t.slice(11, 16) : '') : '-'; }
function tagParado(placa) {
  const r = statusVeiculoOp(placa); if (r.st === 'DISPONIVEL') return '';
  return r.st === 'BLOQUEADO' ? `<span class="tag-parado" title="${escAttr(r.motivo)}">🔴 Bloqueado</span>` : `<span class="tag-parado restrita" title="${escAttr(r.motivo)}">🟠 Restrita</span>`;
}
function placaClicavel(placa) { return `<span class="oc-placa" role="button" tabindex="0" title="Opções do caminhão" onclick="menuPlaca(event,'${escAttr(placa)}')" onkeydown="if(event.key==='Enter')menuPlaca(event,'${escAttr(placa)}')">${escHtml(placa)}</span>${tagParado(placa)}`; }
function fecharMenuPlaca() { const m = document.getElementById('menuPlaca'); if (m) m.remove(); document.removeEventListener('pointerdown', fora_menuPlaca, true); document.removeEventListener('keydown', esc_menuPlaca, true); }
function fora_menuPlaca(e) { const m = document.getElementById('menuPlaca'); if (m && !m.contains(e.target)) fecharMenuPlaca(); }
function esc_menuPlaca(e) { if (e.key === 'Escape') { e.stopImmediatePropagation(); fecharMenuPlaca(); } }
function menuPlaca(ev, placa) {
  ev.stopPropagation(); fecharMenuPlaca();
  const parado = !!veiculoParado(placa), r = ev.currentTarget.getBoundingClientRect(), m = document.createElement('div');
  m.id = 'menuPlaca'; m.className = 'menu-placa'; m.setAttribute('role', 'menu');
  m.innerHTML = `<div class="menu-placa-tit">${escHtml(placa)}${parado ? ' · parado' : ''}</div>
    <button type="button" role="menuitem" data-a="abrir">🚛 Abrir o caminhão</button>
    <button type="button" role="menuitem" data-a="parado" class="${parado ? 'lib' : 'par'}">${parado ? '✅ Liberar (voltou a rodar)' : '🚫 Marcar como parado'}</button>`;
  m.onclick = e => { const b = e.target.closest('button'); if (!b) return; fecharMenuPlaca(); if (b.dataset.a === 'abrir') irParaVeiculo(placa); else alternarParado(placa); };
  document.body.appendChild(m);
  const w = m.offsetWidth, hgt = m.offsetHeight, x = Math.max(8, Math.min(r.left, innerWidth - w - 8)), y = r.bottom + 6 + hgt > innerHeight - 8 ? Math.max(8, r.top - hgt - 6) : r.bottom + 6;
  m.style.left = x + 'px'; m.style.top = y + 'px'; m.querySelector('button').focus();
  setTimeout(() => { document.addEventListener('pointerdown', fora_menuPlaca, true); document.addEventListener('keydown', esc_menuPlaca, true); }, 0);
}
/** Faixa no topo do caminhão: situação (bloqueado/restrita) e, se tiver algo P1–P3, os itens P4 que dá para fazer na mesma parada. */
function faixaSituacao(placa, v) {
  const r = statusVeiculoOp(placa); let html = '';
  if (r.st === 'BLOQUEADO') html += `<div class="parado-faixa">🔴 <b>BLOQUEADO / INDISPONÍVEL</b> — proibido escalar. ${escHtml(r.motivo)}.${v.paradoOrigem === 'checklist' ? ' Bloqueado automaticamente pelo checklist: a gestão confere e pode revogar.' : ''}</div>`;
  else if (r.st === 'RESTRITA') html += `<div class="parado-faixa restrita">🟠 <b>OPERAÇÃO RESTRITA</b> — pode terminar a rota atual e entra na oficina ao voltar. ${escHtml(r.motivo)}.</div>`;
  const op = backlogP4(placa); if (op.length) html += `<div class="oport-faixa">♻️ <b>Aproveite a parada:</b> ${op.length} item(ns) P4 deste caminhão podem ser feitos junto — ${op.slice(0, 3).map(x => escHtml(x.nome)).join(', ')}${op.length > 3 ? '…' : ''}.</div>`;
  return html;
}
/** Regra do backlog: quando o caminhão tem algo P1, P2 ou P3 aberto, os itens P4 dele viram sugestão para a mesma parada. */
function backlogP4(placa) {
  const itens = osItens().filter(i => i.placa === placa);
  const temUrg = itens.some(i => i.crit !== 'P4') || osAbertas().some(o => o.placa === placa && normCrit(o.criticidade) !== 'P4');
  return temUrg ? itens.filter(i => i.crit === 'P4' && !osDoItem(i.ref, i.refId)) : [];
}
async function revogarBloqueioGF(placa) {
  const motivo = await pedirTextoCustom('Revogar bloqueio de ' + placa, 'O checklist bloqueou o caminhão. Por que ele pode rodar? (fica registrado)');
  if (motivo === null) return; if (String(motivo).trim().length < 3) return toast('Escreva o motivo.', true);
  try { await apiPost('revogarBloqueio', { placa, motivo: String(motivo).trim() }); toast(placa + ' liberado.'); App.recarregar(true); }
  catch (e) { toast(e.message, true); }
}
function alternarParado(placa) {
  const v = db.veiculos.find(x => x.placa === placa); if (!v) return;
  const vai = !v.paradoDesde, antes = { paradoDesde: v.paradoDesde, paradoPor: v.paradoPor };
  // grava também nos dados do Hub: quando o histórico antigo chega, o GF é remontado a partir deles
  const bruto = (((typeof App !== 'undefined' && App.dados) || {}).veiculos || []).find(x => String(x.placa).trim().toUpperCase() === placa);
  const marcar = (pd, pp) => { v.paradoDesde = pd; v.paradoPor = pp; if (bruto) { bruto.paradoDesde = pd; bruto.paradoPor = pp; } };
  marcar(vai ? hojeLocal() + ' ' + new Date().toTimeString().slice(0, 8) : '', vai ? GF.nome() : '');
  salvarCache(); renderTelaAtual(); toast(vai ? placa + ' marcado como parado.' : placa + ' liberado.');
  execBackground(async () => {
    try { const r = await apiPost('marcarParado', { placa, parado: vai }); if (vai && r && r.paradoDesde) { marcar(r.paradoDesde, r.paradoPor || v.paradoPor); salvarCache(); } }
    catch (e) { marcar(antes.paradoDesde, antes.paradoPor); salvarCache(); renderTelaAtual(); throw e; }
  }, 'Não foi possível ' + (vai ? 'marcar o caminhão como parado' : 'liberar o caminhão'));
}
function ocorrenciasAbertas() { const d = (typeof App !== 'undefined' && App.dados) || {}; return (d.ocorrencias || []).filter(o => ['ABERTA', 'EM_ANDAMENTO'].includes(String(o.status || '').toUpperCase())); }
function ocorrenciaGrave(o) { return /alta|grave|urgente/i.test(o.prioridade || '') || /sim/i.test(o.restringeCirculacao || ''); }
function montarCardOcorrencia(o, comPlaca) {
  const d = (typeof App !== 'undefined' && App.dados) || {}, m = (d.motoristas || []).find(x => x.id === o.motoristaId);
  const origem = o.origem === 'relato' ? 'defeito relatado' : o.origem === 'copia' ? 'copiada de outro caminhão' : 'checklist', resolvida = String(o.status || '').toUpperCase() === 'RESOLVIDA', pend = resolvida ? null : osPendenteDaOc(o.id), andando = !pend && String(o.status || '').toUpperCase() === 'EM_ANDAMENTO';
  const quando = resolvida ? 'resolvida ' + fmtQuando(o.resolvidoEm) + (o.resolvidoPor ? ' por ' + escHtml(o.resolvidoPor) : '') : (o.dataAbertura ? fmtData(String(o.dataAbertura).slice(0, 10)) : '');
  const id = escAttr(o.id), bt = (t, f, cls) => `<button class="btn small ${cls || ''}" onclick="${f}">${t}</button>`;
  const botao = resolvida ? bt('Reabrir', `reabrirOcorrenciaGF('${id}')`, 'secondary')
    : (andando ? bt('Voltar', `andamentoOcorrenciaGF('${id}', false)`, 'secondary') : bt('Em andamento', `andamentoOcorrenciaGF('${id}', true)`, 'secondary'))
      + bt('Resolvido', `resolverOcorrenciaGF('${id}')`) + bt(pend ? '✏️ Pendência' : '⏸️ Pendente', `itemPendente('oc', '${id}')`, 'secondary') + bt('📋 Copiar', `copiarOcorrenciaGF('${id}')`, 'secondary');
  const apagar = GF.perfil() !== 'mecanico' ? `<button class="btn small secondary oc-apagar" title="Apagar ocorrência" aria-label="Apagar ocorrência" onclick="apagarOcorrenciaGF('${id}')">🗑</button>` : '';
  return `<div class="alert-card ${resolvida ? 'resolvido' : pend ? 'pendente' : andando ? 'andamento' : ocorrenciaGrave(o) ? 'atrasado' : 'pendente'} oc-gf"><div class="alert-info"><div class="alert-title">${comPlaca ? placaClicavel(o.placa) + ' ' : ''}${resolvida ? '📣 ' : ''}${seloRepeticao(o)}${escHtml(o.item || 'Ocorrência')}</div>${pend ? `<div class="os-peca-mot">⏸️ ${escHtml(pend.motivo || 'Pendente')}</div>` : ''}
    <div class="alert-sub">${escHtml(o.descricao || '-')}</div><div class="alert-sub">${andando ? '<span class="oc-andando">🔧 Em andamento</span> · ' : ''}${quando} · ${escHtml(m ? m.nome : o.origem === 'copia' || (o.origem === 'relato' && !o.motoristaId) ? 'Gestão' : 'Motorista')} · ${origem}</div>${resolvida ? obsFeito(o.resolucao) : `<div class="alert-crit">${chipCrit('ocorrencia', o, 'oc')}${tagClasse(critDe('ocorrencia', o) === 'P1' ? 'CORR-NP' : 'CORR-PL')}${tagOsItem('oc', o.id)}${agDaOc(o.id) ? '<span class="tag-os" title="O conserto já está agendado">🗓️ Agendada</span>' : ''}</div>`}</div>
    <div class="alert-actions">${botao}${apagar}</div></div>`;
}
function montarCardOcorrencias(placa, soSeTiver) {
  const lista = ocorrenciasAbertas().filter(o => o.placa === placa).sort((a, b) => (ocorrenciaGrave(b) - ocorrenciaGrave(a)) || String(b.dataAbertura).localeCompare(String(a.dataAbertura)));
  if (!lista.length && soSeTiver) return '';
  return `<div class="card"><h2>📣 Ocorrências do caminhão</h2>${lista.map(o => montarCardOcorrencia(o, false)).join('') || '<p class="empty" style="padding:12px;">Nenhuma ocorrência aberta neste caminhão. ✅</p>'}</div>`;
}

function montarCardAlerta(a) {
  const v = db.veiculos.find(x => x.placa === a.placa), km = v ? fmtKm(v.kmAtual) : '-', grp = grupoAlerta(a);
  const isAdmin = (GF.perfil()) !== "mecanico";
  const tac = tacografoAviso(a), limT = a.tipo === 'afericao_tacografo' && !tac ? (calcularLimite(a.placa, a.tipo) || {}).limiteData : null;
  let btn = grp === 'resolvido' ? `<button class="btn small secondary" onclick="reativarResolvido('${a.id}')">Reabrir</button>${isAdmin ? `<button class="btn-perigo pequeno" title="Excluir do histórico" onclick="excluirManutencao('${a.id}')">🗑 Excluir</button>` : ''}` :
            grp === 'andamento' ? `<button class="btn small" onclick="marcarResolvido('${a.id}')">Resolvido</button><button class="btn small secondary" onclick="reabrirAlerta('${a.id}')">Voltar</button><button class="btn small secondary" onclick="itemPendente('alerta', '${a.id}')">⏸️ Pendente</button>` :
            `<button class="btn small secondary" onclick="marcarAnalise('${a.id}')">Em andamento</button><button class="btn small" onclick="marcarResolvido('${a.id}')">Resolvido</button>${grp === 'atrasado' ? `<button class="btn small secondary" onclick="itemPendente('alerta', '${a.id}')">⏸️ Pendente</button>` : ''}`;
  if (tac && tac.semData) btn = `<button class="btn small" onclick="marcarResolvido('${a.id}')">📅 Informar a data</button>`;
  return `<div class="alert-card ${grp}" title="${escAttr(dicaAlerta(a, grp))}"><div class="alert-info"><div class="alert-title">${placaClicavel(a.placa)} ${nomeTipo(a.tipo)}</div><div class="alert-sub">${tac && tac.semData ? 'Falta a data da última aferição' : tac ? 'Vence em ' + fmtData(tac.vence) + ' (' + tac.dias + (tac.dias === 1 ? ' dia)' : ' dias)') : limT ? 'Validade: ' + fmtData(limT) : 'Km: ' + km}</div>${grp === 'resolvido' ? obsFeito(a.obs) : `<div class="alert-crit">${chipCrit('alerta', a, 'alerta')}${tagClasse('PREV')}${tagOsItem('alerta', a.id)}</div>`}</div><div class="alert-actions">${btn}</div></div>`;
}

/** Peças previstas no agendamento, com o que falta comprar (estoque de agora). */
function resumoPecasAg(ag) {
  const ps = ag && Array.isArray(ag.pecas) ? ag.pecas : []; if (!ps.length) return '';
  const tem = typeof Almox !== 'undefined';
  const itens = ps.map(p => { const pc = tem ? (p.pecaId ? Almox.porId(p.pecaId) : Almox.porNome(p.nome)) : null, q = Number(p.qtd) || 1, nome = (pc ? pc.nome : p.nome) + (q !== 1 ? ' ×' + q.toLocaleString('pt-BR') : '');
    if (p.origem === 'compra') return { t: nome + ' (comprar)', falta: true };
    if (p.origem === 'nota') return { t: nome + ' (na nota)', falta: false };
    const falta = pc ? q > Almox.qtd(pc) : true; return { t: nome + (falta ? ' (falta no estoque)' : ' ✓'), falta }; });
  const n = itens.filter(i => i.falta).length;
  return `<div class="ag-pecas${n ? ' falta' : ''}">🔩 ${escHtml(itens.map(i => i.t).join(' · '))}</div>`;
}
function montarCardAgAtrasado(ag) { 
    return `<div class="alert-card atrasado" title="${escAttr(dicaAgendamento(ag, 'Atrasado'))}"><div class="alert-info"><div class="alert-title">${placaClicavel(ag.placa)} ${(ag.tipo === 'outro' && ag.descricao) ? ag.descricao : nomeTipo(ag.tipo)}</div><div class="alert-sub" style="color:var(--danger); font-weight:bold;">⚠️ Atrasado: ${ag.dataPrevista ? fmtData(ag.dataPrevista) : '-'}</div>${resumoPecasAg(ag)}<div class="quem-quando">👤 ${escHtml(quemQuando(ag, 'Programado'))}</div><div class="alert-crit">${chipCrit('agend', ag, 'agend')}${tagClasse(classeDe(ag))}${tagOsItem('agend', ag.id)}</div></div><div class="alert-actions"><button class="btn small secondary" onclick="iniciarAnaliseAgendamento('${ag.id}')">Em andamento</button><button class="btn small" onclick="resolverAgendamento('${ag.id}')">Resolvido</button><button class="btn small secondary" onclick="editarAgendamento('${ag.id}')">Editar</button><button class="btn small secondary" onclick="itemPendente('agend', '${ag.id}')">⏸️ Pendente</button></div></div>`; 
}

function montarCardAgPendente(ag) { 
    return `<div class="alert-card pendente" title="${escAttr(dicaAgendamento(ag, 'Pendente'))}"><div class="alert-info"><div class="alert-title">${placaClicavel(ag.placa)} ${(ag.tipo === 'outro' && ag.descricao) ? ag.descricao : nomeTipo(ag.tipo)}</div><div class="alert-sub">Agendado para: ${ag.dataPrevista ? fmtData(ag.dataPrevista) : '-'}</div>${resumoPecasAg(ag)}<div class="quem-quando">👤 ${escHtml(quemQuando(ag, 'Programado'))}</div><div class="alert-crit">${chipCrit('agend', ag, 'agend')}${tagClasse(classeDe(ag))}${tagOsItem('agend', ag.id)}</div></div><div class="alert-actions"><button class="btn small secondary" onclick="iniciarAnaliseAgendamento('${ag.id}')">Em andamento</button><button class="btn small" onclick="resolverAgendamento('${ag.id}')">Resolvido</button><button class="btn small secondary" onclick="editarAgendamento('${ag.id}')">Editar</button></div></div>`; 
}

/* A antiga aba Alertas agora vive dentro do quadro de Ordens de serviço (renderOS): esta função só separa o que vai em cada coluna.
   termo = filtro por placa/serviço (já em maiúsculas e sem acento). */
/** Está numa OS aberta que só tem este item: o cartão da OS já mostra tudo, não repete embaixo. */
function soNaOS(ref, id) { const o = osDoItem(ref, id); return !!o && osItensDe(o).length === 1; }
function quadroAlertas(termoLimpo) {
  const bate = t => !termoLimpo || String(t || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(termoLimpo);
  const baseAgs = db.agendamentos.filter(ag => { const tipoMapeado = ag.tipo === 'outro' ? (ag.descricao || 'outro') : ag.tipo; return !db.alertas.some(a => a.placa === ag.placa && normPeca(a.tipo) === normPeca(tipoMapeado) && a.status !== 'resolvido'); })
    .filter(ag => !soNaOS('agend', ag.id)).filter(ag => bate(ag.placa + ' ' + ((ag.tipo === 'outro' && ag.descricao) ? ag.descricao : nomeTipo(ag.tipo))));
  const baseAlertas = db.alertas.filter(a => a.tipo !== 'Registro de KM' && !soNaOS('alerta', a.id) && bate(a.placa + ' ' + nomeTipo(a.tipo)));
  const g = { atrasado: [], pendente: [], andamento: [], resolvido: [] };
  baseAlertas.forEach(a => g[grupoAlerta(a)].push(a));
  // ocorrência marcada como resolvida sem valor: o card dela (com Reabrir) já está na lista; o registro R$ 0 do histórico não repete
  const resolvidos = db.manutencoes.filter(m => m.descricao !== 'Registro de KM' && m.tipo !== 'abastecimento' && !(m.ocorrenciaId && !m.valor))
    .map(m => ({ id: m.id, placa: m.placa, tipo: m.tipo === 'outro' ? m.descricao : m.tipo, status: 'resolvido', dataResolucao: m.data, nome: m.nome, obs: m.observacao })).filter(a => bate(a.placa + ' ' + a.tipo));
  const todasOcs = ((typeof App !== 'undefined' && App.dados && App.dados.ocorrencias) || []).filter(o => !soNaOS('oc', o.id) && bate(o.placa + ' ' + o.item + ' ' + o.descricao));
  const st = o => String(o.status || '').toUpperCase(), pend = o => osPendenteDaOc(o.id), ordOc = (a, b) => (CRITS[critDe('ocorrencia', a)].n - CRITS[critDe('ocorrencia', b)].n) || String(b.dataAbertura).localeCompare(String(a.dataAbertura));
  const hoje = hojeLocal(), agsAtrasados = baseAgs.filter(ag => ag.dataPrevista && ag.dataPrevista < hoje), agsPendentes = baseAgs.filter(ag => !(ag.dataPrevista && ag.dataPrevista < hoje));
  const atrasados = [...g.atrasado.map(a => ({ html: montarCardAlerta(a), ts: dataCriacaoAlertaTs(a), c: CRITS[critDe('alerta', a)].n })), ...agsAtrasados.map(ag => ({ html: montarCardAgAtrasado(ag), ts: new Date(ag.dataPrevista + 'T00:00:00').getTime(), c: CRITS[critDe('agend', ag)].n }))]
    .sort((a, b) => (a.c - b.c) || (a.ts - b.ts)).map(x => x.html);
  const pendentes = [...g.pendente.map(a => ({ c: CRITS[critDe('alerta', a)].n, html: montarCardAlerta(a) })), ...agsPendentes.map(ag => ({ c: CRITS[critDe('agend', ag)].n, html: montarCardAgPendente(ag) }))].sort((x, y) => x.c - y.c).map(x => x.html);
  const mms = manutMotoristaPendentes().filter(x => bate(x.placa + ' ' + x.servico));
  return { aprovar: mms.map(montarCardManutMotorista), ocs: todasOcs.filter(o => st(o) === 'ABERTA' && !pend(o)).sort(ordOc).map(o => montarCardOcorrencia(o, true)),
    ocsAnd: todasOcs.filter(o => st(o) === 'EM_ANDAMENTO' && !pend(o)).sort(ordOc).map(o => montarCardOcorrencia(o, true)),
    ocsPend: todasOcs.filter(o => ['ABERTA', 'EM_ANDAMENTO'].includes(st(o)) && pend(o)).sort(ordOc).map(o => montarCardOcorrencia(o, true)), atrasados, pendentes, andamento: g.andamento.map(montarCardAlerta),
    resolvidos: resolvidos.sort((a, b) => new Date(b.dataResolucao) - new Date(a.dataResolucao)), ocsRes: todasOcs.filter(o => st(o) === 'RESOLVIDA') };
}
function renderAlertas() { if (typeof renderOS === 'function') renderOS(); }

function filtrarHistorico() {
  const input = document.getElementById('filtroHistorico').value.toLowerCase(); const termo = input.normalize('NFD').replace(/[\u0300-\u036f]/g, ""); const linhas = document.querySelectorAll('#tabelaHistorico tbody tr');
  linhas.forEach(linha => { const textoLinha = linha.textContent.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ""); linha.style.display = textoLinha.includes(termo) ? '' : 'none'; });
}


/* ================= DASHBOARD CICLOS / REPETIÇÃO ================= */
function renderDashboardCiclos() {
  const sel = document.getElementById('dashFiltroCiclo');
  if (!sel) return;

  const servicosSet = new Set();
  db.manutencoes.forEach(m => {
    if (m.descricao !== 'Registro de KM' && m.tipo !== 'abastecimento') {
      let nomeServico = m.tipo === 'outro' ? m.descricao : (TIPOS[m.tipo] || m.tipo);
      if (nomeServico) servicosSet.add(nomeServico);
    }
  });

  const servicosArray = Array.from(servicosSet).sort();
  const atual = sel.value;
  const resEl = document.getElementById('dashCiclosTabela');

  if (servicosArray.length === 0) {
    sel.innerHTML = '<option value="">Nenhum serviço registrado</option>';
    if (resEl) resEl.innerHTML = '<div class="empty" style="padding: 15px; font-size: 13px; color: var(--dim);">As médias de repetição aparecerão aqui assim que houver manutenções cadastradas.</div>';
    return;
  }

  sel.innerHTML = '<option value="">Selecione um serviço ou peça...</option>' + servicosArray.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
  
  if ([...sel.options].some(o => o.value === atual)) {
    sel.value = atual;
  }

  if (sel.value && typeof calcularCicloServico === 'function') {
    calcularCicloServico(sel.value);
  } else if (resEl && !sel.value) {
    resEl.innerHTML = '<div class="empty" style="padding: 15px; font-size: 13px; color: var(--dim);">Selecione um item acima para ver o intervalo médio de troca por veículo.</div>';
  }
}

function calcularCicloServico(servicoNome) {
  const resEl = document.getElementById('dashCiclosTabela');
  if (!resEl || !servicoNome) return;

  const termoBusca = normPeca(servicoNome);
  const historico = db.manutencoes.filter(m => {
    let nomeServico = m.tipo === 'outro' ? m.descricao : (TIPOS[m.tipo] || m.tipo);
    return normPeca(nomeServico) === termoBusca;
  });

  if (historico.length === 0) {
    resEl.innerHTML = `<div class="empty" style="padding: 15px; font-size: 13px; color: var(--dim);">Nenhum registro encontrado para "${esc(servicoNome)}".</div>`;
    return;
  }

  const porVeiculo = {};
  historico.forEach(m => {
    if (!porVeiculo[m.placa]) porVeiculo[m.placa] = [];
    porVeiculo[m.placa].push(m);
  });

  let htmlResult = `<div class="rep-lista">`;

  Object.keys(porVeiculo).sort().forEach(placa => {
    const manutencoesPlaca = porVeiculo[placa].sort((a, b) => new Date(a.data) - new Date(b.data));
    let somaKm = 0, contagemIntervalos = 0;
    const comKm = manutencoesPlaca.filter(m => m.km > 0);
    for (let i = 1; i < comKm.length; i++) { const diffKm = comKm[i].km - comKm[i - 1].km; if (diffKm > 0) { somaKm += diffKm; contagemIntervalos++; } }
    const mediaKmPlaca = contagemIntervalos > 0 ? Math.round(somaKm / contagemIntervalos) : 0, ult = manutencoesPlaca[manutencoesPlaca.length - 1];
    htmlResult += `<div class="rep-lin"><div class="rep-placa">🚛 ${esc(placa)}</div>
      <div class="rep-media">${mediaKmPlaca > 0 ? `<b>a cada ~${fmtKm(mediaKmPlaca)}</b>` : '<span class="rep-sem">precisa de 2 lançamentos com KM para ter média</span>'}</div>
      <div class="rep-info">${manutencoesPlaca.length} ${manutencoesPlaca.length > 1 ? 'vezes' : 'vez'} · última em ${fmtData(ult.data)}${ult.km ? ' (' + fmtKm(ult.km) + ')' : ''}</div></div>`;
  });

  htmlResult += `</div>`;
  resEl.innerHTML = htmlResult;
}


/* =======================================================
   FUNÇÃO DE IMPRESSÃO (Aviso de Serviço para Oficina)
   ======================================================= */
/* ---------- Ordem de Serviço: escolhe o que imprimir (interna ou externa) ---------- */
/* A lista é montada uma vez por desenho de tela (o quadro de OS pede ela para cada cartão): guarda até o fim desta rodada. */
let _osItensMemo = null;
function osItens() {
  if (_osItensMemo) return _osItensMemo.slice();
  const r = osItensMontar(); _osItensMemo = r; setTimeout(() => { _osItensMemo = null; }, 0); return r.slice();
}
function osItensMontar() {
  const itens = [], d = (typeof App !== 'undefined' && App.dados) || {}, mot = {}; (d.motoristas || []).forEach(m => { mot[m.id] = m.nome; });
  db.alertas.forEach(a => {
    if (a.status === 'resolvido' || a.tipo === 'Registro de KM' || ultimaManut(a.placa, a.tipo) === null) return;
    const v = db.veiculos.find(x => x.placa === a.placa), kmAtual = v ? v.kmAtual : 0, info = calcularLimite(a.placa, a.tipo);
    let ultima = 'Sem histórico', sit = '-';
    if (info && info.temUltima) {
      ultima = `${fmtData(info.ultima.data)} (${info.ultima.km > 0 ? 'aos ' : ''}${fmtKmServ(info.ultima.km)})`;
      let txtKm = '', txtData = '';
      if (info.limiteKm !== null) { const f = info.limiteKm - kmAtual; txtKm = f >= 0 ? `Faltam ${fmtKm(f)}` : `Excedido há ${fmtKm(-f)}`; }
      if (info.limiteData !== null) { const dd = Math.round((new Date(info.limiteData + 'T00:00:00') - new Date(hojeISO() + 'T00:00:00')) / 864e5); txtData = dd >= 0 ? `Faltam ${dd} dias` : `Excedido há ${-dd} dias`; }
      sit = info.cfg.modo === 'km' ? txtKm : info.cfg.modo === 'meses' ? txtData : [txtKm, txtData].filter(Boolean).join(' | ');
    }
    itens.push({ id: 'al:' + a.id, kind: 'alerta', placa: a.placa, nome: nomeTipo(a.tipo), ultima, sit, detalhe: '', crit: critDe('alerta', a), classe: 'PREV', ref: 'alerta', refId: a.id });
  });
  db.agendamentos.forEach(ag => {
    if (db.alertas.some(a => a.placa === ag.placa && normPeca(a.tipo) === normPeca(ag.tipo === 'outro' ? ag.descricao : ag.tipo) && a.status !== 'resolvido')) return;
    if (ocsDoAg(ag).length) return;      // já entra pela ocorrência que ele vai resolver
    const nome = (ag.tipo === 'outro' && ag.descricao) ? ag.descricao : nomeTipo(ag.tipo), h0 = ultimaManut(ag.placa, ag.tipo === 'outro' ? ag.descricao : ag.tipo);
    itens.push({ id: 'ag:' + (ag.id || ag.placa + nome), kind: 'agend', placa: ag.placa, nome: nome + ' (agendado)', ultima: h0 ? `${fmtData(h0.data)} (${h0.km > 0 ? 'aos ' : ''}${fmtKmServ(h0.km)})` : 'Serviço avulso (sem histórico)', sit: ag.dataPrevista ? `Agendado para ${fmtData(ag.dataPrevista)}` : 'Agendamento pendente', detalhe: ag.descricao || '' , crit: critDe('agend', ag), classe: classeDe(ag), ref: 'agend', refId: ag.id });
  });
  (d.ocorrencias || []).filter(o => ['ABERTA', 'EM_ANDAMENTO'].includes(String(o.status || '').toUpperCase())).forEach(o => {
    itens.push({ id: 'oc:' + o.id, kind: 'ocorrencia', placa: o.placa, nome: 'Ocorrência: ' + (o.item || ''), ultima: '-', sit: (o.dataAbertura ? 'Relatada em ' + fmtData(String(o.dataAbertura).slice(0, 10)) : 'Relatada pelo motorista') + (/sim/i.test(o.restringeCirculacao || '') ? ' · restringe circulação' : ''), detalhe: (o.descricao || '') + (mot[o.motoristaId] ? ' (relato de ' + mot[o.motoristaId] + ')' : ''), alta: /alta/i.test(o.prioridade || '') , crit: critDe('ocorrencia', o), classe: critDe('ocorrencia', o) === 'P1' ? 'CORR-NP' : 'CORR-PL', ref: 'oc', refId: o.id });
  });
  // Ordem da OS: o caminhão com o item mais crítico primeiro; dentro dele, do mais crítico para o menos
  const pior = {}; itens.forEach(i => { const n = CRITS[i.crit].n; pior[i.placa] = Math.min(pior[i.placa] === undefined ? 9 : pior[i.placa], n); });
  return itens.sort((a, b) => (pior[a.placa] - pior[b.placa]) || a.placa.localeCompare(b.placa) || (CRITS[a.crit].n - CRITS[b.crit].n) || a.nome.localeCompare(b.nome));
}

function imprimirRelatorioMecanico() {
  const itens = osItens();
  if (!itens.length) { toast('Nenhum serviço vencido, agendado ou ocorrência aberta para imprimir.'); return; }
  const marcados = {}, cks = {}, tipo = { v: 'interna' };
  const prest = h('input', { type: 'text', placeholder: 'Ex.: Elétrica do Zé, Retífica Sul', maxlength: 80 });
  const obs = h('textarea', { rows: 2, placeholder: 'Opcional', maxlength: 400 });
  const extra = h('div', { class: 'os-externa', hidden: true }, h('label', {}, h('span', { text: 'Para onde vai' }), prest), h('label', {}, h('span', { text: 'Observações para quem vai executar' }), obs));
  const seg = h('div', { class: 'os-seg', role: 'radiogroup' });
  const opcao = (v, t, sub) => { const b = h('button', { type: 'button', class: 'os-seg-b' + (v === 'interna' ? ' on' : ''), role: 'radio', 'aria-checked': v === 'interna' ? 'true' : 'false' }, h('b', { text: t }), h('small', { text: sub }));
    b.onclick = () => { tipo.v = v; extra.hidden = v !== 'externa'; seg.querySelectorAll('.os-seg-b').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on ? 'true' : 'false'); }); }; return b; };
  seg.append(opcao('interna', 'OS interna', 'Nossa oficina'), opcao('externa', 'OS externa', 'Prestador de fora'));
  const cont = h('span', { class: 'os-cont' }), lista = h('div', { class: 'os-lista' }), imp = h('button', { class: 'btn', type: 'button', text: 'Abrir OS e imprimir' });
  const tudoPl = {};
  const att = () => {
    const n = itens.filter(i => marcados[i.id]).length; cont.textContent = n ? n + ' de ' + itens.length + ' selecionado' + (n > 1 ? 's' : '') : 'Nada selecionado'; imp.disabled = !n;
    Object.keys(tudoPl).forEach(pl => { const d = itens.filter(i => i.placa === pl), k = d.filter(i => marcados[i.id]).length; tudoPl[pl].checked = k === d.length; tudoPl[pl].indeterminate = k > 0 && k < d.length; });
  };
  const marcar = (lst, v) => { lst.forEach(i => { marcados[i.id] = v; cks[i.id].checked = v; }); att(); };
  const naOS = i => i.ref ? osDoItem(i.ref, i.refId) : null;
  Array.from(new Set(itens.map(i => i.placa))).forEach(pl => {
    const doVeic = itens.filter(i => i.placa === pl), tudo = h('input', { type: 'checkbox', 'aria-label': 'Marcar tudo de ' + pl }); tudoPl[pl] = tudo;
    tudo.onchange = () => marcar(doVeic, tudo.checked);
    const grupo = h('div', { class: 'os-grupo' }, h('label', { class: 'os-placa' }, tudo, h('b', { text: pl }), h('span', { text: doVeic.length + (doVeic.length > 1 ? ' itens' : ' item') })));
    doVeic.forEach(i => { const c = h('input', { type: 'checkbox' }); cks[i.id] = c; c.onchange = () => { marcados[i.id] = c.checked; att(); };
      grupo.append(h('label', { class: 'os-item' }, c, h('span', { class: 'os-tx' }, h('b', { text: i.nome }), h('small', { text: i.sit + (i.detalhe ? ' — ' + i.detalhe : '') })), h('span', { class: 'crit-chip ' + CRITS[i.crit].cls, text: CRITS[i.crit].ic + ' ' + i.crit }), naOS(i) ? h('span', { class: 'tag-os', text: '🧾 ' + naOS(i).numero }) : null, i.crit === 'P4' && doVeic.some(x => x.crit !== 'P4') ? h('span', { class: 'tag-oport', text: '♻️ aproveitar' }) : null)); });
    lista.append(grupo);
  });
  const barra = h('div', { class: 'os-barra' }, h('button', { class: 'btn small secondary', type: 'button', text: 'Marcar tudo', onclick: () => marcar(itens, true) }), h('button', { class: 'btn small secondary', type: 'button', text: 'Limpar', onclick: () => marcar(itens, false) }));
  imp.onclick = async () => {
    const escolhidos = itens.filter(i => marcados[i.id]); if (!escolhidos.length) return;
    const w = window.open('', '_blank', 'width=800,height=600'); if (!w) return toast('O navegador bloqueou a janela de impressão. Libere pop-ups para este site.', true);
    w.document.write('<p style="font-family:Arial;padding:30px">Abrindo as ordens de serviço…</p>'); imp.disabled = true;
    let nums = {}; try { nums = await osGerarDosItens(escolhidos, tipo.v, prest.value.trim(), obs.value.trim()); } catch (e) { w.close(); imp.disabled = false; return toast(e.message, true); }
    imprimirOS(escolhidos, tipo.v, prest.value.trim(), obs.value.trim(), nums, w); m.fechar();
    const n = Object.keys(nums).length; toast(n ? n + ' ordem(ns) de serviço aberta(s). Acompanhe em Manutenção › OS.' : 'Impresso (os itens já estavam numa OS aberta).'); renderTelaAtual();
  };
  const soImp = h('button', { class: 'btn secondary', type: 'button', text: 'Só imprimir', title: 'Imprime sem abrir OS no sistema', onclick: () => { const escolhidos = itens.filter(i => marcados[i.id]); if (!escolhidos.length) return; imprimirOS(escolhidos, tipo.v, prest.value.trim(), obs.value.trim()); m.fechar(); } });
  const cx = h('div', { class: 'os-sel' }, seg, extra, barra, lista, h('div', { class: 'os-rodape' }, cont, h('span', { class: 'os-rod-bt' }, soImp, imp)));
  const m = abrirModal('Ordem de serviço', cx, { largo: true }); att();
}

function imprimirOS(itens, tipo, prestador, obs, nums, janela) {
  nums = nums || {};
  const esc = escHtml, hoje = new Date().toLocaleDateString('pt-BR'), externa = tipo === 'externa';
  const css = `body{font-family:Arial,sans-serif;padding:20px;color:#000}h1{text-align:center;border-bottom:2px solid #000;padding-bottom:10px;text-transform:uppercase;font-size:22px}
  .emissao{text-align:right;margin-bottom:16px;font-size:13px;color:#333}.item{border:2px solid #000;margin-bottom:16px;padding:14px;border-radius:8px;page-break-inside:avoid}
  .placa{font-size:24px;font-weight:bold;margin-bottom:8px}.servico{font-size:20px;margin-bottom:10px;display:flex;align-items:center;gap:10px}.cb{width:28px;height:28px;border:3px solid #000;border-radius:4px;display:inline-block;flex:0 0 auto}
  .info{margin-top:10px;border-top:1px dashed #666;padding-top:10px;font-size:16px;line-height:1.6}.lb{color:#555}.vl{font-weight:bold}
  .veiculo{border:2px solid #000;border-radius:8px;padding:12px;margin-bottom:14px;font-size:16px;line-height:1.6}.pagina{page-break-after:always}.pagina:last-child{page-break-after:auto}
  .linha{border-bottom:1px solid #000;display:inline-block;min-width:160px}.campos{display:flex;gap:30px;margin:14px 0;font-size:15px}.ass{display:flex;gap:40px;margin-top:50px;text-align:center;font-size:14px;font-weight:bold}.ass div{flex:1;border-top:2px solid #000;padding-top:4px}
  .def{font-size:16px;line-height:1.5;margin:4px 0}.obs{border:1px solid #666;border-radius:6px;padding:8px;margin:10px 0;font-size:15px}
  .placa small{font-size:15px;font-weight:normal;color:#333}.serv{display:flex;gap:12px;align-items:flex-start;padding:10px 0;border-top:1px dashed #999}.serv:first-of-type{border-top:0}.serv .cb{margin-top:2px}
  .serv-tx{flex:1}.serv-nome{font-size:18px;display:flex;flex-wrap:wrap;gap:8px;align-items:center}.serv .info{margin-top:4px;border:0;padding:0;font-size:14px;line-height:1.5}
  .crit{display:inline-block;font-size:12px;font-weight:bold;border:2px solid #000;border-radius:4px;padding:1px 6px;letter-spacing:.03em}.crit.p1{background:#000;color:#fff}.crit.p2{border-style:solid}.crit.p3{border-style:dashed}.crit.p4{border-style:dotted;color:#444}
  .cls{font-size:12px;color:#333;text-transform:uppercase;letter-spacing:.04em}.osn{display:inline-block;border:2px solid #000;border-radius:4px;padding:0 6px;font-size:16px;margin-right:4px}
  *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  /* OS interna: uma tabela por caminhão. O cabeçalho (placa) se repete em cada folha, o rodapé fecha o quadro e nenhum serviço é cortado no meio. */
  .cam{width:100%;border-collapse:separate;border-spacing:0;margin-bottom:16px}.cam th{text-align:left;font-weight:normal;border:2px solid #000;border-bottom-width:1px;border-radius:8px 8px 0 0;padding:10px 14px}.cam .placa{margin:0}
  .cam td{border:solid #000;border-width:0 2px;padding:0 14px}.cam tr{break-inside:avoid;page-break-inside:avoid}.cam tbody tr:first-child .serv{border-top:0}.cam tfoot td{border-width:0 2px 2px;border-radius:0 0 8px 8px;height:6px;padding:0}
  .cam .serv{padding:8px 0}.cam .serv-nome{font-size:16px}.cam .info{font-size:13px;line-height:1.4}
  .pagina .item{padding:10px 14px;margin-bottom:10px}.pagina .servico{font-size:18px;flex-wrap:wrap;margin-bottom:4px}.pagina .servico strong{max-width:calc(100% - 50px)}.pagina .def{font-size:14px;line-height:1.4}.crit{white-space:nowrap}
  .veiculo,.obs,.campos,.ass,h1{break-inside:avoid;page-break-inside:avoid}h1,.emissao,.titulo{break-after:avoid;page-break-after:avoid}
  @media print{@page{size:A4;margin:1cm}body{padding:0;margin:0}h1{margin-top:0}}`;
  let corpo = '';
  const critTxt = i => `<span class="crit ${CRITS[i.crit].cls}">${i.crit} · ${CRITS[i.crit].c.toUpperCase()}</span> <span class="cls">${esc(i.classe || '')}${i.classe ? ' · ' + esc(CLASSE_CURTA[i.classe] || '') : ''}</span>`;
  const placas = Array.from(new Set(itens.map(i => i.placa)));          // já vêm na ordem de criticidade (osItens)
  if (!externa) {
    // um bloco por caminhão, com todos os serviços dele juntos, do mais crítico para o menos
    corpo = `<h1>🔧 Ordem de Serviço - Oficina</h1><div class="emissao">Impresso em: ${hoje} · ${itens.length} serviço(s) em ${placas.length} caminhão(ões) · ordem: o mais crítico primeiro</div>` + placas.map(pl => {
      const v = db.veiculos.find(x => x.placa === pl) || {}, doVeic = itens.filter(i => i.placa === pl), parado = statusVeiculoOp(pl).st === 'BLOQUEADO';
      return `<table class="cam"><thead><tr><th><div class="placa">${nums[pl] ? '<span class="osn">' + esc(nums[pl]) + '</span> ' : ''}🚛 ${esc(pl)}${v.modelo ? ' <small>· ' + esc(v.modelo) + '</small>' : ''} <small>· ${fmtKm(v.kmAtual || 0)}</small>${parado ? ' <span class="crit p1">🔴 BLOQUEADO</span>' : ''}</div></th></tr></thead><tfoot><tr><td></td></tr></tfoot><tbody>
        ${doVeic.map(i => `<tr><td><div class="serv"><div class="cb"></div><div class="serv-tx"><div class="serv-nome"><strong>${esc(i.nome.toUpperCase())}</strong> ${critTxt(i)}</div>
          <div class="info">${i.detalhe ? `<span class="lb">Relato:</span> <span class="vl">${esc(i.detalhe)}</span><br>` : ''}${i.ultima && i.ultima !== '-' ? `<span class="lb">Última troca:</span> <span class="vl">${esc(i.ultima)}</span><br>` : ''}<span class="lb">Situação:</span> <span class="vl">${esc(i.sit)}</span></div></div></div></td></tr>`).join('')}
        <tr><td><div class="campos"><span>Mecânico: <span class="linha"></span></span><span>Concluído em: ___/___/______</span></div></td></tr></tbody></table>`;
    }).join('') + `<div class="ass"><div>Visto da Oficina</div><div>Gestão</div></div>`;
  } else {
    corpo = placas.map(pl => {
      const v = db.veiculos.find(x => x.placa === pl) || {}, doVeic = itens.filter(i => i.placa === pl);
      return `<div class="pagina"><h1>Ordem de Serviço Externa${nums[pl] ? ' · ' + esc(nums[pl]) : ''}</h1><div class="emissao">Emitida em: ${hoje} · Transmarina</div>
        <div class="veiculo"><b>Veículo:</b> ${esc(pl)}${v.modelo ? ' · ' + esc(v.modelo) : ''}${v.ano ? ' · ' + esc(String(v.ano)) : ''}<br><b>Km atual:</b> ${fmtKm(v.kmAtual || 0)}<br><b>Prestador / local:</b> ${prestador ? esc(prestador) : '<span class="linha"></span>'}</div>
        <div class="titulo" style="font-size:18px;font-weight:bold;margin-bottom:6px">O que precisa ser feito</div>
        ${doVeic.map(i => `<div class="item"><div class="servico"><div class="cb"></div><strong>${esc(i.nome)}</strong> ${critTxt(i)}</div><div class="def">${i.detalhe ? `<b>Defeito / relato:</b> ${esc(i.detalhe)}<br>` : ''}<b>Situação:</b> ${esc(i.sit)}${i.ultima && i.ultima !== '-' ? `<br><b>Última vez feito:</b> ${esc(i.ultima)}` : ''}</div></div>`).join('')}
        ${obs ? `<div class="obs"><b>Observações:</b> ${esc(obs)}</div>` : ''}
        <div class="campos"><span>Orçamento: R$ <span class="linha"></span></span><span>Prazo: <span class="linha"></span></span></div>
        <div class="campos"><span>Entrada: ___/___/______</span><span>Saída: ___/___/______</span><span>Km: <span class="linha" style="min-width:90px"></span></span></div>
        <div class="obs" style="min-height:70px"><b>Serviço realizado / peças trocadas:</b></div>
        <div class="ass"><div>Responsável Transmarina</div><div>Prestador</div></div></div>`;
    }).join('');
  }
  const w = janela || window.open('', '_blank', 'width=800,height=600'); if (!w) { toast('O navegador bloqueou a janela de impressão. Libere pop-ups para este site.', true); return; }
  w.document.open(); w.document.write(`<html><head><title>${externa ? 'OS Externa' : 'Ordem de Manutenção'}</title><style>${css}</style></head><body>${corpo}</body></html>`); w.document.close(); w.focus(); setTimeout(() => w.print(), 500);
}

function notificarNovosAlertas() {}  // o Hub mostra os alertas na tela Início (sem pop-up)