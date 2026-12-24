/* Leitor de serviços: transforma o que a pessoa digitou ("troca de óleo e filtro", "oleo mot", "alinhamento + balanceamento")
   em uma ou mais manutenções com o tipo certo. O MESMO arquivo roda no site (js/servicos.js) e no Apps Script (Servicos.gs):
   se mudar um, copie para o outro (o teste automático confere que são iguais).
   Tipos rastreados (zeram o contador de troca): oleo, oleo_caixa, oleo_diferencial, alinhamento, engraxamento, afericao_tacografo. O resto é "outro" + descrição. */
var Servicos = (function () {
  var NOMES = { oleo: 'Troca de óleo do motor', oleo_caixa: 'Troca de óleo da caixa', oleo_diferencial: 'Troca de óleo do diferencial', alinhamento: 'Alinhamento', engraxamento: 'Engraxamento', afericao_tacografo: 'Aferição do tacógrafo' };
  var PERGUNTA_OLEO = 'Qual óleo? Escreva motor, caixa, diferencial, freio, direção ou embreagem (ex.: "óleo do motor").';
  var PERGUNTA_FILTRO = 'Qual filtro? Escreva de óleo, de combustível, de ar ou separador de água (ex.: "filtro de ar").';
  var PERGUNTA_FILTROS = 'Quais filtros? Escreva cada um, separado por vírgula: filtro de óleo, de combustível, de ar ou separador de água.';

  var PERGUNTA_TACO = 'O que foi feito no tacógrafo? Escreva "aferição do tacógrafo" (a de 2 em 2 anos), "conserto do tacógrafo" ou "disco do tacógrafo".';

  /** O mesmo problema ou serviço escrito de outro jeito dá a mesma chave: "Vazamento" = "Vazamentos", "Freio de mão" = "Freio de estacionamento".
      Só junta quando as palavras são as mesmas (sem acento, plural, "de/da", ordem) ou o par está em NOMES_IGUAIS: lado, eixo e "de quê" continuam separando.
      A MESMA regra existe em backend/Util.gs (_chaveProblema_) e site/js/servicos.js (Servicos.chave): se mudar uma, mude a outra (o teste confere). */
  var NOMES_IGUAIS = [['Freio de mão (estacionamento)', 'Freio de mão', 'Freio de estacionamento', 'Freio estacionário'], ['Limpadores e esguicho', 'Limpadores', 'Limpador de para-brisa'],
    ['Mangueiras de ar (cavalo/carreta)', 'Mangueira de ar', 'Mangueiras de ar e cabos elétricos (cavalo/carreta)'], ['Cabos elétricos (cavalo/carreta)', 'Cabos elétricos'],
    ['Tacógrafo (disco/fita e certificado)', 'Tacógrafo', 'Cronotacógrafo'], ['Caixa de marcha', 'Câmbio', 'Caixa de câmbio'], ['Baú', 'Baú / carroceria'], ['Carrinho de transporte', 'Carrinho']], iguais = null;
  function chaveCrua(t) {
    var s = String(t == null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^\s*outro:\s*/, '')
      .replace(/\bd['\u2019\u00b4`"\u201d]\s*/g, '').replace(/\bpara[\s-]?(brisa|choque|barro|lama)/g, 'para$1').replace(/[^a-z0-9_]+/g, ' ').trim();
    var ps = s.split(' ').filter(function (p) { return p && !/^(a|o|as|os|e|de|da|do|das|dos|no|na|nos|nas|em|com|para|p|c|troca|trocar)$/.test(p); }).map(function (p) {
      if (p.length < 4 || !/s$/.test(p)) return p;
      return p.replace(/oes$/, 'ao').replace(/([ae])is$/, '$1l').replace(/ois$/, 'ol').replace(/ens$/, 'em').replace(/([rz])es$/, '$1').replace(/([^s])s$/, '$1');
    });
    return ps.filter(function (p, i) { return ps.indexOf(p) === i; }).sort().join(' ') || s;
  }
  function chave(t) {
    if (!iguais) { iguais = {}; NOMES_IGUAIS.forEach(function (g) { g.forEach(function (n) { iguais[chaveCrua(n)] = chaveCrua(g[0]); }); }); }
    var k = chaveCrua(t); return iguais[k] || k;
  }

  function norm(t) {
    return String(t == null ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function bonito(t) { t = String(t || '').replace(/\s+/g, ' ').trim(); return t ? t.charAt(0).toUpperCase() + t.slice(1) : t; }

  /** Divide nos separadores: "e", "+", vírgula, ponto e vírgula, "&", barra (menos 295/80), e "com"/"c/" quando o que vem depois é um filtro. */
  function partes(texto) {
    var t = String(texto || '').replace(/\s+/g, ' ').trim();
    if (!t) return [];
    t = t.replace(/\s*(?:\bc\/|\bcom\b)\s*(?=filtro)/gi, ' + ');
    return t.split(/\s*(?:\+|,|;|&|(?:^|\s)e(?=\s)|(?<!\d)\/|\/(?!\d))\s*/i).map(function (p) { return p.trim(); }).filter(function (p) { return p && !/^(e|troca|troca de|trocar)$/i.test(p); });
  }

  function qualOleo(n) {
    if (/\bfreio/.test(n)) return { tipo: 'outro', descricao: 'Troca de óleo do freio' };
    if (/\bembreag/.test(n)) return { tipo: 'outro', descricao: 'Troca de fluido da embreagem' };
    if (/\bdirecao\b|\bhidraulic/.test(n)) return { tipo: 'outro', descricao: 'Troca de óleo da direção' };
    if (/\bcaixa\b|\bcambio\b|\bcx\b|\bmarcha/.test(n)) return { tipo: 'oleo_caixa', descricao: '' };
    if (/\bdiferencial\b|\bdif\b|\beixo\b|\btraseir/.test(n)) return { tipo: 'oleo_diferencial', descricao: '' };
    if (/\bmotor\b|\bmot\b|\b\d{1,2}w\d{2}\b/.test(n)) return { tipo: 'oleo', descricao: '' };
    return null;
  }
  function qualFiltro(n) {
    if (/cabine|condicionado/.test(n)) return 'Troca de filtro de cabine';
    if (/secador/.test(n)) return 'Troca de filtro secador de ar';
    if (/separador|racor|\bagua\b/.test(n)) return 'Troca de filtro separador de água';
    if (/combust|diesel/.test(n)) return 'Troca de filtro de combustível';
    if (/hidraulic|direcao/.test(n)) return 'Troca de filtro hidráulico';
    if (/\boleo\b|lubrif/.test(n)) return 'Troca de filtro de óleo';
    if (/\bar\b/.test(n)) return 'Troca de filtro de ar';
    return '';
  }

  /** Uma parte → {tipo, descricao} ou {erro}. "ant" é o serviço anterior da mesma frase (dá o contexto de "e filtro", "e caixa"). */
  function classificar(parte, ant) {
    var n = norm(parte);
    if (!n) return null;
    if (/\b(diesel|arla|abastec)/.test(n) && !/filtro/.test(n)) return { tipo: 'abastecimento', descricao: bonito(parte) };
    if (/\balinha/.test(n)) return { tipo: 'alinhamento', descricao: '' };
    if (/\bbalancea/.test(n)) return { tipo: 'outro', descricao: 'Balanceamento' };
    if (/engrax|\bgraxa\b|lubrificacao (do |de )?chassi/.test(n)) return { tipo: 'engraxamento', descricao: '' };
    if (/\b(crono)?tacografo/.test(n)) {      // no papel do Inmetro vem "Ensaio Cronotacógrafo"
      if (/aferi|certific|verifica|inspe|inmetro|ensaio|metrolog/.test(n)) return { tipo: 'afericao_tacografo', descricao: '' };
      if (/^(o |do )?(crono)?tacografos?$/.test(n)) return { erro: PERGUNTA_TACO };
    }
    if (/\bfiltros? (de |do )?particulas?\b|\bdpf\b/.test(n)) return { tipo: 'outro', descricao: bonito(parte) };      // limpeza, regeneração ou troca: fica como foi escrito
    if (/\bfiltros?\b/.test(n)) {
      var f = qualFiltro(n);
      if (f) return { tipo: 'outro', descricao: f };
      if (/\bfiltros\b/.test(n)) return { erro: PERGUNTA_FILTROS };
      if (ant && (ant.tipo === 'oleo' || ant.descricao === 'Troca de filtro de óleo')) return { tipo: 'outro', descricao: 'Troca de filtro de óleo' };
      return { erro: PERGUNTA_FILTRO };
    }
    if (/\boleos?\b|\blubrificante\b|\bfluidos?\b|\b\d{1,2}w\d{2}\b/.test(n)) {
      var o = qualOleo(n);
      if (o) return o;
      return { erro: PERGUNTA_OLEO };
    }
    // "óleo do motor e caixa": a segunda parte herda o "óleo"
    if (ant && /^(oleo|oleo_caixa|oleo_diferencial)$/.test(ant.tipo) && /^(da |do |de )?(caixa|cambio|cx|diferencial|dif|motor|mot)\b/.test(n)) return qualOleo(n);
    return { tipo: 'outro', descricao: bonito(parte) };
  }

  /** Texto → { itens: [{tipo, descricao, texto, nome}], erro? }. Mais de um item = mais de uma manutenção. */
  function ler(texto) {
    var ps = partes(texto), itens = [], ant = null, i, c;
    // "troca de óleo e filtro": óleo sem dizer qual, junto com filtro, é a troca do motor (é como a oficina fala)
    var temFiltro = ps.some(function (p) { return /\bfiltros?\b/.test(norm(p)); });
    for (i = 0; i < ps.length; i++) {
      c = classificar(ps[i], ant);
      if (c && c.erro === PERGUNTA_OLEO && temFiltro && !/\bfiltro/.test(norm(ps[i]))) c = { tipo: 'oleo', descricao: '' };
      if (!c) continue;
      if (c.erro) return { itens: itens, erro: c.erro, parte: ps[i] };
      c.texto = ps[i]; c.nome = c.tipo === 'outro' || c.tipo === 'abastecimento' ? c.descricao : NOMES[c.tipo];
      itens.push(c); ant = c;
    }
    // abastecimento ("diesel e arla") nunca vira várias manutenções
    if (itens.length > 1 && itens.some(function (x) { return x.tipo === 'abastecimento'; })) itens = [{ tipo: 'abastecimento', descricao: bonito(texto), texto: texto, nome: bonito(texto) }];
    // o mesmo serviço repetido ("óleo motor + troca de óleo do motor") conta uma vez só
    var vistos = {}; itens = itens.filter(function (x) { var k = x.tipo + '|' + norm(x.descricao); if (vistos[k]) return false; vistos[k] = 1; return true; });
    return { itens: itens };
  }

  /* ---------- problemas escritos com palavras diferentes ----------
     Reconhece de que parte do caminhão o texto fala. Serve só para PERGUNTAR ("parece com a Suspensão aberta em 14/12, é a mesma?"):
     quem decide se é o mesmo problema é a pessoa. A ordem importa: "luz de freio" sai antes de "freio", "motor de partida" antes de "motor". */
  var TEMAS = [['Filtro de partículas', /\b(luz (do |de |no )?)?filtros? (de |do )?particulas?\b|\bdpf\b|\bregeneracao\b|\bnivel (de |do )?enchimento\b/g], ['Ar-condicionado', /\bar ?condicionado\b|\bclimatizador\b/g],
    ['Luz de freio', /\b(luz|luzes|lampadas?|lanternas?) (de |do )?freio\b/g], ['Luz de ré', /\b(luz|luzes|lampadas?|lanternas?) (de |da )?re\b/g], ['Freio de mão', /\bfreio (de )?(mao|estacionamento|estacionario)\b/g], ['Freio motor', /\bfreio motor\b/g],
    ['Vazamento', /\bvaza(m\w*|nd\w*|r)?\b|\bvazou\b/g], ['Farol', /\bfar(ol|ois|oes)\b/g], ['Setas', /\bsetas?\b|\bpisca\b/g], ['Lanternas', /\blanternas?\b/g],
    ['Suspensão', /\bsuspens\w*|\b(buchas? (da )?)?(barra )?estabilizador\w*|\bamortecedor\w*|\bfeixe\b|\bmolas?\b|\bmolejo\b|\bbolsas? (de ar|da suspensao)\b|\bjumelos?\b/g], ['Alinhamento', /\balinha\w*|\bpuxando\b/g], ['Direção', /\bdirecao\b|\bvolante\b/g],
    ['Para-brisa', /\bpara ?brisas?\b/g], ['Limpadores', /\blimpador\w*|\bpalhetas?\b|\besguicho\b/g], ['Retrovisor', /\bretrovisor\w*|\bespelhos?\b/g], ['Para-choque', /\bpara ?choques?\b/g], ['Para-barro', /\bpara ?(barros?|lamas?)\b/g],
    ['Pneu', /\bpneus?\b|\bestepe\b/g], ['Roda', /\brodas?\b/g], ['Embreagem', /\bembreagem\b/g], ['Câmbio', /\bcambio\b|\bcaixa (de |da )?marchas?\b|\bmarchas?\b/g], ['Motor de partida', /\bmotor (de |do )?(partida|arranque)\b|\barranque\b/g],
    ['Turbina', /\bturbinas?\b/g], ['Radiador', /\bradiador\b/g], ['Correia', /\bcorreias?\b/g], ['Bateria', /\bbaterias?\b/g], ['Alternador', /\balternador\b/g], ['Motor', /\bmotor\b|\bsuperaquec\w*/g], ['Arla', /\barla\b/g],
    ['Freios', /\bfreios?\b|\blonas? (de |do )?freio\b|\bpastilhas?\b|\bcuicas?\b/g], ['Baú', /\bbau\b|\bcarroceria\b/g], ['Porta', /\bportas?\b/g], ['Tacógrafo', /\b(crono)?tacografos?\b/g], ['Mangueira', /\bmangueiras?\b/g], ['Escapamento', /\bescapamento\b/g], ['Tanque', /\btanques?\b/g],
    ['Cadeado', /\bcadeados?\b/g], ['Extintor', /\bextintor\w*/g], ['Triângulo', /\btriangulos?\b/g], ['Buzina', /\bbuzinas?\b/g], ['Cinto', /\bcintos?\b/g], ['Alçapão', /\balcapao\b/g], ['Teto solar', /\bteto solar\b/g], ['Carrinho', /\bcarrinhos?\b/g], ['Vidro', /\bvidros?\b/g], ['Lubrificação', /\blubrific\w*|\bengrax\w*/g],
    ['Elétrica', /\beletric[ao]s?\b|\bfusive(l|is)\b|\bcurto\b|\bfiacao\b/g]];
  /** Partes do caminhão citadas no texto, na ordem em que aparecem: ["Suspensão", "Vazamento"]. */
  function temas(texto) {
    var s = norm(texto), ach = [];
    TEMAS.forEach(function (t) { var pos = -1; s = s.replace(t[1], function (m) { var p = arguments[arguments.length - 2]; if (pos < 0) pos = p; return m.replace(/[a-z0-9]/g, '#'); }); if (pos >= 0) ach.push([pos, t[0]]); });
    return ach.sort(function (a, b) { return a[0] - b[0]; }).map(function (a) { return a[1]; });
  }
  function fluido(n) { return ['oleo', 'agua', 'ar', 'combustivel', 'diesel', 'arla'].filter(function (f) { return new RegExp('\\b' + f + '\\b').test(n.replace(/\bar ?condicionado\b/g, '')); }).map(function (f) { return f === 'diesel' ? 'combustivel' : f; }); }
  /** Pedaço sem vírgula com mais de uma parte do caminhão ("barulho na suspensão traseira ar condicionado não funciona lubrificação"): corta antes de cada parte nova.
      Não corta quando a palavra está ligada à anterior ("mangueira do radiador", "barulho no freio") nem quando antes só há uma palavra ("direção puxando"), nem em par que costuma ser um problema só (vazamento, mangueira, elétrica…). */
  var LIGA = /(^|\s)(d[eoa]s?|n[oa]s?|em|ao?s?|com|sem|para|pr[ao]|pel[oa]s?|e|ou)$/i, JUNTO = ['Vazamento', 'Mangueira', 'Elétrica', 'Correia', 'Roda', 'Vidro', 'Cadeado'];
  function cortar(ped) {
    var pal = ped.split(/\s+/), saida = [], atual = [], tAtual = null;
    pal.forEach(function (w, i) {
      var antes = atual.join(' '), t = null, k, g;
      // a parte do caminhão que começa exatamente nesta palavra (até 4 palavras: "ar condicionado", "luz de freio")
      for (k = Math.min(4, pal.length - i); k > 0 && !t; k--) { g = temas(pal.slice(i, i + k).join(' ')); if (g.length === 1 && !temas(pal.slice(i + 1, i + k).join(' ')).length) t = g[0]; }
      if (t && tAtual && t !== tAtual && atual.length > 1 && !LIGA.test(antes) && JUNTO.indexOf(t) < 0 && JUNTO.indexOf(tAtual) < 0) { saida.push(antes); atual = []; tAtual = t; }
      else if (t && !tAtual) tAtual = t;
      atual.push(w);
    });
    if (atual.length) saida.push(atual.join(' '));
    return saida;
  }
  /** O motorista escreveu vários problemas de uma vez ("suspensão com barulho, vazamento de ar, ar-condicionado não gela"):
      devolve um por parte do caminhão, [{item, descricao}]. Pedaço que não diz a parte fica junto do anterior. */
  function problemas(texto) {
    var peds = String(texto || '').replace(/\s+(?=(?:luz (?:d[oe] )?)?filtro (?:d[oe] )?part[ií]cula)/i, ', ').split(/\s*(?:[,;\n]+|\.(?!\d)|\+|\s[eE](?=\s))\s*/).map(function (p) { return p.trim(); }).filter(Boolean).reduce(function (l, p) { return l.concat(cortar(p)); }, []), saida = [], solto = [], ult = null;
    peds.forEach(function (p) {
      var t = temas(p)[0];
      if (!t) { if (ult) ult.t.push(p); else solto.push(p); return; }
      var ja = saida.filter(function (x) { return x.tema === t; })[0];
      if (!ja) { ja = { tema: t, t: solto }; solto = []; saida.push(ja); }
      ja.t.push(p); ult = ja;
    });
    return saida.map(function (x) {
      var d = bonito(x.t.join(', ')), f = x.tema === 'Vazamento' ? fluido(norm(d)) : [], nomes = { oleo: 'óleo', agua: 'água', ar: 'ar', combustivel: 'combustível', arla: 'arla' };
      return { item: x.tema + (f.length === 1 ? ' de ' + nomes[f[0]] : ''), descricao: d };
    });
  }
  var OPOSTOS = [[/\b(lado )?(do )?motorista\b|\besquerd[ao]\b|\ble\b/, /\bpassageiro\b|\bcarona\b|\bdireit[ao]\b|\bld\b/], [/\bdianteir[ao]s?\b/, /\btraseir[ao]s?\b/], [/\balto\b/, /\bbaixo\b/]];
  /** Ocorrências da lista que parecem falar do mesmo problema que o texto (as mais parecidas primeiro). */
  function parecidas(texto, lista, servico) {      // servico = só o nome do serviço: o lado (dianteiro/traseiro…) vale por ele, não pelo nome das peças
    var n = norm(texto), lado = norm(servico || texto), tx = temas(texto), k = chave(texto), fx = fluido(n);
    return (lista || []).map(function (o) {
      var item = String(o.item || '').replace(/^\s*outro:\s*/i, ''), tudo = item + ' , ' + String(o.descricao || ''), m = norm(tudo), pts = k && chave(item) === k ? 5 : 0, ti = temas(item), to = temas(tudo);
      if (OPOSTOS.some(function (p) { var a0 = p[0].test(lado), a1 = p[1].test(lado), b0 = p[0].test(m), b1 = p[1].test(m); return (a0 && !a1 && b1 && !b0) || (a1 && !a0 && b0 && !b1); })) return { o: o, p: 0 };
      tx.forEach(function (t) {
        if (to.indexOf(t) < 0) return;
        if (t === 'Vazamento') { var fo = fluido(m); if (fx.length && fo.length && !fx.some(function (f) { return fo.indexOf(f) >= 0; })) return; }
        pts += ti.indexOf(t) >= 0 ? 3 : 2;
      });
      return { o: o, p: pts };
    }).filter(function (x) { return x.p > 0; }).sort(function (a, b) { return b.p - a.p; }).map(function (x) { return x.o; });
  }
  return { ler: ler, partes: partes, norm: norm, chave: chave, temas: temas, problemas: problemas, parecidas: parecidas, NOMES: NOMES };
})();
