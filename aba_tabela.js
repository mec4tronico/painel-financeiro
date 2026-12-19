// ============================================================
// aba_tabela.js — renderiza a Tabela de Patrimônio
// ============================================================
import { estadoDY } from './estado.js';
export function renderizarTabelaPatrimonio(cabecalho, dados) {
  try {
    const wrap = document.getElementById('tabela-wrap');
    if (!wrap) return;

    const theadHtml = '<tr>' + cabecalho.map(c => `<th>${c}</th>`).join('') + '</tr>';
    const tbodyHtml = dados.map(linha => {
      return '<tr>' + cabecalho.map(col => {
        const valor = linha[col] ?? '';
        let classe = '';
        if (col === 'Ativo') classe = 'ativo-nome';
        else if (col === 'Tipo') classe = 'tipo';
        else if (['LucroPrejuizo', 'Rentabilidade'].includes(col)) {
          const n = parseFloat(String(valor).replace(',', '.'));
          if (isFinite(n)) classe = n > 0 ? 'positivo' : (n < 0 ? 'negativo' : 'zero');
        }
        if (col === 'DY' && estadoDY.get(linha.Ativo) === 'alerta') {
          classe = 'dy-alerta';
        }
        return `<td class="${classe}">${valor}</td>`;
      }).join('') + '</tr>';
    }).join('');

    wrap.innerHTML = `<table id="tabelaPatrimonio"><thead>${theadHtml}</thead><tbody>${tbodyHtml}</tbody></table>`;
  } catch (e) {
    console.error('[Tabela] erro ao renderizar:', e);
    const wrap = document.getElementById('tabela-wrap');
    if (wrap) wrap.innerHTML = `<div class="erro-aba">Não foi possível renderizar a Tabela: ${e.message}</div>`;
  }
}
