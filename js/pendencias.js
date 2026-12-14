/* Pendências de placa — cupons de combustível que o robô não soube a quem atribuir. Só o master resolve (o servidor também confere). */
const Pendencias = {
  async abrir() {
    const caixa = h('div', {}, h('div', { class: 'empty', text: 'Carregando…' })), mod = abrirModal('Pendências de placa', caixa, { largo: true });
    const desenhar = async () => {
      let r; try { r = await API.chamar('listarPendenciasPlaca'); } catch (e) { limpar(caixa).append(h('div', { class: 'msg show err', text: e.message })); return; }
      limpar(caixa);
      if (App.dados) App.dados.pendenciasPlaca = r.pendencias.length;
      if (App.sessao) { App.montarUsuario(); App.montarNavegacao(); }
      if (!r.pendencias.length) { caixa.append(h('div', { class: 'vazio-ok', text: 'Nenhuma pendência. ✅' })); return; }
      caixa.append(h('p', { class: 'hint', text: 'O posto leu uma placa que não existe na frota. Escolha a placa certa: o cupom é lançado e o sistema lembra a correção para os próximos.' }));
      // Cupons com a MESMA placa lida ficam num cartão só: uma escolha resolve todos.
      const grupos = new Map();
      r.pendencias.forEach(p => { const k = p.placaLida || ('#' + p.id); if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(p); });
      const litrosTxt = l => Number(l).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' L';
      const linhaCupom = p => fmtData(p.data) + (p.hora ? ' ' + p.hora.slice(0, 5) : '') + ' · ' + p.produto + ' · ' + litrosTxt(p.litros) + ' · ' + fmtReais(p.valor) + (p.posto ? ' · ' + p.posto : '');
      grupos.forEach(lista => {
        const p = lista[0], n = lista.length, varios = n > 1;
        const sel = h('select', {}, h('option', { value: '' }, 'Escolha a placa…'),
          ...p.candidatas.map(c => h('option', { value: c.placa }, c.placa + (c.parecida ? '  ★ parecida' : ''))));
        const lembrar = h('input', { type: 'checkbox', checked: true });
        const agir = async placa => {
          if (!placa) return toast('Escolha a placa.', true);
          try { const x = await API.chamar('resolverPendenciaPlaca', { id: p.id, placa, lembrar: lembrar.checked, grupo: true });
            const qt = x.resolvidos > 1 ? x.resolvidos + ' cupons' : 'Cupom';
            toast(placa === 'IGNORAR' ? qt + (x.resolvidos > 1 ? ' descartados.' : ' descartado.') : (x.resolvidos > 1 ? qt + ' corrigidos' : 'Pendência resolvida') + (x.lancados ? ' e lançados.' : '.')); await App.recarregar(true); }
          catch (e) { toast(e.message, true); }
          desenhar();
        };
        const totLitros = lista.reduce((a, x) => a + (Number(x.litros) || 0), 0), totValor = lista.reduce((a, x) => a + (Number(x.valor) || 0), 0);
        const duvidas = [...new Set(lista.map(x => x.sugestao).filter(Boolean))];
        const detalhe = varios
          ? h('div', { class: 'hint', style: 'margin:2px 0', text: n + ' cupons · ' + litrosTxt(totLitros) + ' · ' + fmtReais(totValor) })
          : h('div', { class: 'hint', style: 'margin:2px 0', text: linhaCupom(p) });
        const listaEl = varios ? h('details', { style: 'margin-top:8px;font-size:12px' }, h('summary', { style: 'cursor:pointer;color:var(--dim)', text: 'Ver os ' + n + ' cupons' }),
          h('ul', { style: 'margin:6px 0 0;padding-left:18px;color:var(--dim)' }, lista.map(x => h('li', { text: linhaCupom(x) })))) : null;
        const oQue = varios ? 'estes ' + n + ' cupons' : 'este cupom';
        caixa.append(h('div', { class: 'card', style: 'padding:14px' },
          h('div', { class: 'row', style: 'align-items:center;gap:14px' }, placaHtmlEl(p.placaLida),
            h('div', { style: 'flex:1;min-width:180px' }, h('b', { text: 'Lida como ' + p.placaLida + (varios ? ' · ' + n + ' vezes' : '') }), detalhe,
              duvidas.length ? h('div', { class: 'hint', style: 'margin:0', text: 'Dúvida do robô: ' + duvidas.join(' / ') }) : null)),
          listaEl,
          h('div', { class: 'row', style: 'margin-top:12px;align-items:center' }, h('div', { class: 'field', style: 'margin:0;min-width:200px' }, sel),
            h('button', { class: 'btn small success', type: 'button', text: varios ? 'Corrigir os ' + n : 'Corrigir', onclick: () => agir(sel.value) }),
            h('button', { class: 'btn small secondary', type: 'button', text: 'Não é da frota', onclick: () => confirmarCustom(varios ? 'Descartar ' + n + ' cupons' : 'Descartar cupom', 'Descartar ' + oQue + '?' + (lembrar.checked ? ' A placa ' + p.placaLida + ' será ignorada nos próximos.' : '')).then(ok => { if (ok) agir('IGNORAR'); }) })),
          h('label', { class: 'pers-item', style: 'border:0;padding:8px 0 0;font-size:12px;color:var(--dim)' }, lembrar, h('span', { text: 'Lembrar: sempre que o posto ler ' + p.placaLida + ', tratar conforme esta escolha' }))));
      });
    };
    desenhar();
  }
};
