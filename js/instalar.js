/* Aviso "Instale o app" no topo, só no celular/tablet e só quando o site está aberto no navegador (não no app instalado).
   Android: o botão abre a instalação do Chrome quando o navegador permite; senão mostra o passo a passo daquele navegador.
   iPhone: a Apple não deixa o site abrir a instalação, então é sempre passo a passo. Fechou no ✕: volta só depois de 7 dias. */
const Instalar = {
  pedido: null,
  K: 'trm.instalar',
  ler() { try { return JSON.parse(localStorage.getItem(this.K)) || {}; } catch (e) { return {}; } },
  gravar(o) { try { localStorage.setItem(this.K, JSON.stringify(o)); } catch (e) { /* modo privado: só não lembra */ } },
  /** Que aparelho e que navegador é este? (só para escolher o texto certo) */
  onde(ua = navigator.userAgent, toques = navigator.maxTouchPoints || 0) {
    const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && toques > 1), android = /Android/i.test(ua);
    const dentro = /FBAN|FBAV|Instagram|WhatsApp|Line\/|; wv\)/i.test(ua) || (ios && /AppleWebKit/.test(ua) && !/Safari\//.test(ua));
    if (ios) return dentro ? 'ios-dentro' : 'ios';
    if (!android) return '';
    return dentro ? 'android-dentro' : /SamsungBrowser/i.test(ua) ? 'samsung' : /Firefox/i.test(ua) ? 'firefox' : 'android';
  },
  noApp() { return navigator.standalone === true || ['standalone', 'fullscreen', 'minimal-ui'].some(m => matchMedia('(display-mode: ' + m + ')').matches); },
  mostrar() {
    const g = this.ler();
    if (!this.onde() || this.noApp() || g.instalado || (g.fechado && Date.now() - g.fechado < 7 * 86400000)) return this.tirar();
    if ($('#avisoInstalar')) return;
    document.body.prepend(h('div', { id: 'avisoInstalar', class: 'aviso-instalar', role: 'region', 'aria-label': 'Instalar o aplicativo' },
      h('img', { src: 'icons/trm-192.png', alt: '', width: '40', height: '40' }),
      h('div', { class: 'ai-txt' }, h('b', { text: 'Instale o aplicativo' }), h('small', { text: 'Fica na tela do celular.' })),
      h('button', { type: 'button', class: 'ai-ok', text: 'Instalar', onclick: () => this.instalar() }),
      h('button', { type: 'button', class: 'ai-x', 'aria-label': 'Fechar aviso', text: '✕', onclick: () => { this.gravar({ fechado: Date.now() }); this.tirar(); } })));
  },
  tirar() { const a = $('#avisoInstalar'); if (a) a.remove(); },
  async instalar() {
    const p = this.pedido; if (!p) return this.passos();
    this.pedido = null;                                   // o navegador só deixa usar cada pedido uma vez
    try { await p.prompt(); const r = await p.userChoice; if (r && r.outcome === 'accepted') this.pronto(); } catch (e) { this.passos(); }
  },
  pronto() { if (this.ler().instalado) return; this.gravar({ instalado: Date.now() }); this.tirar(); toast('Instalando. O ícone da Transmarina vai aparecer na tela do celular.'); },
  passos() {
    const onde = this.onde(), b = t => h('b', { text: t });
    const P = {
      ios: [['Toque em ', b('Compartilhar'), ' (o quadrado com a seta para cima).'], ['Role a lista e toque em ', b('Adicionar à Tela de Início'), '.'], ['Toque em ', b('Adicionar'), '.']],
      'ios-dentro': [['O site está aberto dentro de outro aplicativo. Copie o endereço e abra no ', b('Safari'), '.'], ['No Safari, toque em ', b('Compartilhar'), ' (o quadrado com a seta para cima).'], ['Toque em ', b('Adicionar à Tela de Início'), '.']],
      android: [['Toque nos ', b('três pontinhos'), ' no canto de cima do Chrome.'], ['Toque em ', b('Adicionar à tela inicial'), ' ou ', b('Instalar app'), '. Se não aparecer, role o menu até o fim.'], ['Se ele perguntar, escolha ', b('Instalar'), '.']],
      'android-dentro': [['O site está aberto dentro de outro aplicativo. Toque em ', b('Abrir no Chrome'), ' aqui embaixo.'], ['No Chrome, toque em ', b('Instalar'), ' no aviso do topo.']],
      samsung: [['Toque no ', b('menu'), ' (três risquinhos) embaixo da tela.'], ['Toque em ', b('Adicionar página a'), ' e depois em ', b('Tela inicial'), '.']],
      firefox: [['Toque nos ', b('três pontinhos'), '.'], ['Toque em ', b('Instalar'), ' ou ', b('Adicionar à tela inicial'), '.']]
    }[onde] || [];
    const chrome = onde === 'android' || onde === 'android-dentro', copiar = onde === 'ios-dentro';
    const m = abrirModal('Como instalar', h('div', { class: 'ai-passos' }, h('ol', {}, ...P.map(l => h('li', {}, ...l))),
      onde === 'android' ? h('p', { class: 'hint', text: 'Abriu pelo WhatsApp e a opção não aparece? Toque em "Abrir no Chrome". Na aba anônima não dá para instalar.' }) : null,
      onde.startsWith('ios') ? null : h('p', { class: 'hint', text: 'O ícone de baixar (a setinha) só salva uma cópia da página, não instala o app.' }),
      h('div', { class: 'modal-actions' },
        chrome ? h('button', { class: 'btn secondary', type: 'button', text: 'Abrir no Chrome', onclick: () => { location.href = 'intent://' + location.host + '/#Intent;scheme=https;package=com.android.chrome;end'; } }) : null,
        copiar ? h('button', { class: 'btn secondary', type: 'button', text: 'Copiar endereço', onclick: async () => { try { await navigator.clipboard.writeText(location.origin + '/'); toast('Endereço copiado.'); } catch (e) { toast('Endereço: ' + location.host); } } }) : null,
        h('button', { class: 'btn', type: 'button', text: 'Entendi', onclick: () => m.fechar() }))), { centro: true });
  }
};
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); Instalar.pedido = e;
  const g = Instalar.ler(); if (g.instalado) Instalar.gravar({});        // o navegador voltou a oferecer: o app foi desinstalado
  Instalar.mostrar();
});
window.addEventListener('appinstalled', () => Instalar.pronto());
document.addEventListener('DOMContentLoaded', () => Instalar.mostrar());
