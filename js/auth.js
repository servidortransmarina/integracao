/* Telas de acesso: entrar, criar conta (e-mail → código → dados), recuperar senha. */
const Auth = {
  telas: {},
  mostrar(nome) {
    // saiu para pegar o código no e-mail e o celular fechou o site? volta direto para a etapa do código (vale 10 min)
    if (nome === 'entrar' && !this._retomou) { this._retomou = true; const p = this.pendente(); if (p) nome = p.tela; }
    const raiz = limpar($('#authBox')); raiz.append(this.telas[nome]()); const i = $('input:not([readonly])', raiz); if (i && window.innerWidth > 820) i.focus();
  },
  /** Código pedido há menos de 10 min (criar conta ou recuperar senha): { tela, email, t }. Só o e-mail fica guardado, nada de CPF ou senha. */
  pendente() { try { const p = JSON.parse(localStorage.getItem('trm.authPend')); return p && Date.now() - p.t < 10 * 60000 && (p.tela === 'cadastro' || p.tela === 'recuperar') ? p : null; } catch (e) { return null; } },
  marcarPendente(tela, email) { try { if (tela) localStorage.setItem('trm.authPend', JSON.stringify({ tela, email, t: Date.now() })); else localStorage.removeItem('trm.authPend'); } catch (e) { /* privado: segue sem */ } },
  /** Na tela do código: se já tinha pedido o código há pouco, mostra a etapa 2 com o e-mail e um aviso. */
  retomar(tela, email, passo2, m, bEnviar) {
    const p = this.pendente(); if (!p || p.tela !== tela) return;
    email.value = p.email; email.readOnly = true; passo2.hidden = false; bEnviar.textContent = 'Enviar o código de novo'; bEnviar.className = 'btn secondary block';
    mensagem(m, 'Já enviamos um código para ' + p.email + ' às ' + new Date(p.t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + '. Digite o código abaixo (vale 10 minutos).', 'ok');
  },

  cartao(titulo, sub, ...filhos) {
    return h('div', { class: 'auth-card' },
      h('div', { class: 'brand' }, h('img', { src: 'logotrm.png', alt: 'Transmarina', decoding: 'async', onload: function () { this.classList.add('pronta'); }, onerror: function () { this.replaceWith(h('div', { class: 'logo-txt', text: 'TRANSMARINA' })); } })),
      h('h1', { text: titulo }), h('p', { class: 'sub', text: sub }), ...filhos);
  }
};

Auth.telas.entrar = () => {
  const u = h('input', { type: 'text', id: 'usuario', name: 'username', autocomplete: 'username', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', inputmode: 'text', enterkeyhint: 'next', placeholder: 'Joao.123456' });
  if (Auth._usuarioNovo) u.value = Auth._usuarioNovo;
  const s = h('input', { type: 'password', id: 'senha', name: 'password', autocomplete: 'current-password', enterkeyhint: 'go' });
  const m = h('div', { class: 'msg' }), b = h('button', { class: 'btn block', type: 'submit', text: 'Entrar' });
  // A chave da senha (cálculo de ~0,3 s no PC, até 1 s no celular) já começa a ser feita quando a pessoa para de digitar
  // (ou o gerenciador de senhas preenche): ao tocar em Entrar, normalmente já está pronta. Fica só na memória desta tela.
  let pre = null, tPre = 0;
  const preparar = () => { clearTimeout(tPre); tPre = setTimeout(() => { const uv = u.value.trim(), sv = s.value; if (!uv || !sv || uv.indexOf('@') >= 0 || (pre && pre.uv === uv && pre.sv === sv)) return;
    pre = { uv, sv, p: Cripto.chave(uv, sv).catch(() => null) }; }, 300); };
  [u, s].forEach(x => { x.addEventListener('input', preparar); x.addEventListener('change', preparar); });
  const f = h('form', { method: 'post', action: '#', id: 'form-login', onsubmit: async e => {
    e.preventDefault(); mensagem(m, ''); b.disabled = true; b.textContent = 'Entrando…';
    try {
      const usuario = u.value.trim(); if (usuario.indexOf('@') >= 0) { mensagem(m, 'Aqui vai o seu usuário (como Nome.123456), não o e-mail. Se não lembra, use "Esqueci a senha".'); b.disabled = false; b.textContent = 'Entrar'; return; }
      const chave = (pre && pre.uv === usuario && pre.sv === s.value && await pre.p) || await Cripto.chave(usuario, s.value); pre = null; let r;
      // já tem os dados desta pessoa guardados no aparelho: o login volta só com a sessão (bem mais rápido) e a tela abre com o que estava guardado
      const comDados = !Local.tem(usuario);
      try { r = await API.chamar('login', { usuario, chave, comDados }, { semExpirar: true }); }
      catch (e1) { if (e1.codigo !== 'ATUALIZAR') throw e1; r = await API.chamar('login', { usuario, chave, senha: s.value, comDados }, { semExpirar: true }); }   // conta antiga: converte uma vez
      // Pede ao navegador para guardar/atualizar a senha (Chrome/Android e Edge); no iPhone o preenchimento vem do Chaveiro do Safari.
      try { if (window.PasswordCredential && navigator.credentials && navigator.credentials.store) navigator.credentials.store(new PasswordCredential({ id: usuario, password: s.value, name: usuario })).catch(() => {}); } catch (e2) { /* sem suporte: segue */ }   // não espera: abre o Painel já
      s.value = ''; await App.iniciar(r);
    }
    catch (err) { mensagem(m, err.message); }
    b.disabled = false; b.textContent = 'Entrar';
  } }, campo('Usuário', u), campo('Senha', s), m, b,
    h('div', { class: 'auth-links' }, h('button', { class: 'link', type: 'button', text: 'Criar conta', onclick: () => Auth.mostrar('cadastro') }),
      h('button', { class: 'link', type: 'button', text: 'Esqueci a senha / primeiro acesso', onclick: () => Auth.mostrar('recuperar') })));
  return Auth.cartao('Entrar', 'Um só acesso para todos os sistemas', f);
};

/** O gerenciador de senhas do celular/navegador pega o primeiro campo de texto antes da senha (o e-mail) como usuário.
    Por isso estas telas têm um campo de usuário escondido, preenchido com o LOGIN quando o servidor devolve; e, onde dá, já guardamos a credencial certa. */
function campoLoginOculto() { return h('input', { type: 'text', name: 'username', autocomplete: 'username', tabindex: '-1', 'aria-hidden': 'true', class: 'login-oculto', value: '' }); }
function guardarLogin(oculto, usuario, senha) {
  if (!usuario) return; oculto.value = usuario;
  try { if (window.PasswordCredential && navigator.credentials && navigator.credentials.store) navigator.credentials.store(new PasswordCredential({ id: usuario, password: senha, name: usuario })).catch(() => {}); } catch (e) { /* navegador sem suporte: o campo escondido resolve */ }
}
Auth.telas.cadastro = () => {
  const oculto = campoLoginOculto();
  const email = h('input', { type: 'email', name: 'email', autocomplete: 'email', autocapitalize: 'none' });
  const cod = h('input', { type: 'text', inputmode: 'numeric', maxlength: '6', autocomplete: 'one-time-code', placeholder: '000000' });
  const nome = h('input', { type: 'text', autocomplete: 'name' });
  const cpf = h('input', { type: 'text', inputmode: 'numeric', maxlength: '14', placeholder: '000.000.000-00' });
  const s1 = h('input', { type: 'password', autocomplete: 'new-password' }), s2 = h('input', { type: 'password', autocomplete: 'new-password' });
  const m = h('div', { class: 'msg' }), passo2 = h('div', { hidden: true });
  const bEnviar = h('button', { class: 'btn block', type: 'button', text: 'Enviar código por e-mail' });
  const bFim = h('button', { class: 'btn block', type: 'submit', text: 'Solicitar cadastro' });
  bEnviar.onclick = async () => {
    mensagem(m, ''); bEnviar.disabled = true;
    try { await API.chamar('solicitarCodigoCadastro', { email: email.value.trim() }, { semExpirar: true }); passo2.hidden = false; email.readOnly = true; Auth.marcarPendente('cadastro', email.value.trim());
      mensagem(m, 'Se o e-mail puder ser usado, enviamos um código (vale 10 minutos).', 'ok'); cod.focus(); }
    catch (err) { mensagem(m, err.message); }
    bEnviar.disabled = false;
  };
  // CPF primeiro: se ele está no cadastro da empresa, o nome vem preenchido (e confere sozinho)
  const dicaNome = h('small', { class: 'hint' });
  let ultimoCpf = '';
  const buscarNome = async () => {
    const dig = cpf.value.replace(/\D/g, ''); if (dig.length !== 11 || dig === ultimoCpf || cod.value.trim().length !== 6) return;
    ultimoCpf = dig; dicaNome.textContent = 'Procurando seu nome no cadastro da empresa…';
    try {
      const r = await API.chamar('consultarCpfCadastro', { email: email.value.trim(), codigo: cod.value.trim(), cpf: cpf.value }, { semExpirar: true });
      if (r.encontrado) { nome.value = nomeBonito(r.nome); nome.readOnly = true; dicaNome.textContent = '✅ Nome encontrado no cadastro da empresa.'; s1.focus(); }
      else { nome.readOnly = false; dicaNome.textContent = 'CPF não encontrado no cadastro: digite seu nome completo.'; nome.focus(); }
    } catch (err) { nome.readOnly = false; ultimoCpf = ''; dicaNome.textContent = err.message; }
  };
  cpf.addEventListener('input', () => { let d = cpf.value.replace(/\D/g, '').slice(0, 11); cpf.value = d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2'); if (d.length < 11) { ultimoCpf = ''; if (nome.readOnly) { nome.readOnly = false; nome.value = ''; dicaNome.textContent = ''; } } else buscarNome(); });
  cod.addEventListener('input', () => { if (cod.value.trim().length === 6) buscarNome(); });
  passo2.append(campo('Código recebido', cod), campo('CPF', cpf, 'Usado só para confirmar sua identidade; guardamos apenas um código irreversível.'), campo('Nome completo', nome), dicaNome,
    campo('Senha', s1), h('div', { class: 'regras', text: REGRA_SENHA }), campo('Repita a senha', s2), bFim);
  const f = h('form', { onsubmit: async e => {
    e.preventDefault(); mensagem(m, '');
    if (passo2.hidden) { bEnviar.click(); return; }          // Enter no e-mail: envia o código primeiro
    if (s1.value !== s2.value) return mensagem(m, 'As senhas não conferem.');
    bFim.disabled = true;
    try { const r = await API.chamar('concluirCadastro', { email: email.value.trim(), codigo: cod.value.trim(), nome: nome.value.trim(), cpf: cpf.value, senha: s1.value }, { semExpirar: true });
      Auth._usuarioNovo = r.usuario; Auth.marcarPendente(''); guardarLogin(oculto, r.usuario, s1.value); Auth.mostrar('cadastroOk'); }
    catch (err) { mensagem(m, err.message); }
    bFim.disabled = false;
  } }, oculto, campo('E-mail', email), bEnviar, m, passo2,
    h('div', { class: 'auth-links' }, h('button', { class: 'link', type: 'button', text: '← Voltar ao login', onclick: () => { Auth.marcarPendente(''); Auth.mostrar('entrar'); } })));
  Auth.retomar('cadastro', email, passo2, m, bEnviar);
  return Auth.cartao('Criar conta', 'O administrador aprova seu acesso', f);
};

Auth.telas.cadastroOk = () => Auth.cartao('Cadastro enviado', 'Aguarde a aprovação do administrador',
  h('p', { text: 'Seu usuário de acesso é:' }), h('p', { style: 'font-size:22px;font-weight:700;text-align:center;margin:8px 0 14px', text: Auth._usuarioNovo || '' }),
  h('p', { class: 'hint', text: 'Anote este usuário. Quando for aprovado, entre com esse usuário e a senha que criou.' }),
  h('button', { class: 'btn block', text: 'Ir para o login', onclick: () => Auth.mostrar('entrar') }));

Auth.telas.recuperar = () => {
  const oculto = campoLoginOculto();
  const email = h('input', { type: 'email', name: 'email', autocomplete: 'email', autocapitalize: 'none' });
  const cod = h('input', { type: 'text', inputmode: 'numeric', maxlength: '6', autocomplete: 'one-time-code', placeholder: '000000' });
  const s1 = h('input', { type: 'password', autocomplete: 'new-password' }), s2 = h('input', { type: 'password', autocomplete: 'new-password' });
  const m = h('div', { class: 'msg' }), passo2 = h('div', { hidden: true });
  const bEnviar = h('button', { class: 'btn block', type: 'button', text: 'Enviar código por e-mail' });
  const bFim = h('button', { class: 'btn block', type: 'submit', text: 'Definir nova senha' });
  bEnviar.onclick = async () => {
    mensagem(m, ''); bEnviar.disabled = true;
    try { await API.chamar('solicitarRecuperacao', { email: email.value.trim() }, { semExpirar: true }); passo2.hidden = false; email.readOnly = true; Auth.marcarPendente('recuperar', email.value.trim());
      mensagem(m, 'Se houver uma conta com esse e-mail, enviamos um código (vale 10 minutos).', 'ok'); cod.focus(); }
    catch (err) { mensagem(m, err.message); }
    bEnviar.disabled = false;
  };
  passo2.append(campo('Código recebido', cod), campo('Nova senha', s1), h('div', { class: 'regras', text: REGRA_SENHA }), campo('Repita a senha', s2), bFim);
  const f = h('form', { onsubmit: async e => {
    e.preventDefault(); mensagem(m, '');
    if (passo2.hidden) { bEnviar.click(); return; }          // Enter no campo de e-mail: envia o código (antes tentava definir uma senha vazia)
    if (s1.value !== s2.value) return mensagem(m, 'As senhas não conferem.');
    bFim.disabled = true;
    try { const r = await API.chamar('redefinirSenha', { email: email.value.trim(), codigo: cod.value.trim(), senha: s1.value }, { semExpirar: true }); guardarLogin(oculto, r.usuario, s1.value); Auth.marcarPendente('');
      toast(r.usuario ? 'Senha definida. Seu usuário é ' + r.usuario + '.' : 'Senha definida. Faça login.'); Auth._usuarioNovo = r.usuario || ''; Auth.mostrar('entrar'); }
    catch (err) { mensagem(m, err.message); }
    bFim.disabled = false;
  } }, oculto, campo('E-mail da conta', email), bEnviar, m, passo2,
    h('div', { class: 'auth-links' }, h('button', { class: 'link', type: 'button', text: '← Voltar ao login', onclick: () => { Auth.marcarPendente(''); Auth.mostrar('entrar'); } })));
  Auth.retomar('recuperar', email, passo2, m, bEnviar);
  return Auth.cartao('Recuperar acesso', 'Também serve para o primeiro acesso de quem foi convidado', f);
};

/** Troca obrigatória de senha (contas migradas). Bloqueia o app até concluir. */
function exigirTrocaSenha(aoConcluir) {
  const a = h('input', { type: 'password', autocomplete: 'current-password' }), n = h('input', { type: 'password', autocomplete: 'new-password' }), n2 = h('input', { type: 'password', autocomplete: 'new-password' });
  const m = h('div', { class: 'msg' }), b = h('button', { class: 'btn', type: 'submit', text: 'Salvar nova senha' });
  const f = h('form', { onsubmit: async e => {
    e.preventDefault(); mensagem(m, ''); if (n.value !== n2.value) return mensagem(m, 'As senhas não conferem.');
    b.disabled = true;
    try { await Cripto.trocarSenha(App.sessao.usuario, a.value, n.value); modal.fechar(); toast('Senha atualizada.'); aoConcluir(); }
    catch (err) { mensagem(m, err.message); }
    b.disabled = false;
  } }, h('p', { class: 'hint', text: 'Por segurança, defina uma nova senha antes de continuar.' }), campo('Senha atual', a), campo('Nova senha', n), h('div', { class: 'regras', text: REGRA_SENHA }), campo('Repita a nova senha', n2), m,
    h('div', { class: 'modal-actions' }, h('button', { class: 'btn secondary', type: 'button', text: 'Sair', onclick: () => App.sair() }), b));
  const modal = abrirModal('Troque sua senha', f, { fixo: true, centro: true });
}
