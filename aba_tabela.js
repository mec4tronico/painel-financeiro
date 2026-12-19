// ============================================================
// aba_tabela.js — renderiza a Tabela de Patrimônio
// ============================================================
import { estadoDY } from './estado.js';

// Colunas formatadas como percentual
const COLUNAS_PCT = new Set(['PesoCarteira', 'DY', 'Rentabilidade']);

// Colunas formatadas como moeda sem sinal
const COLUNAS_MOEDA = new Set([
  'ValorAtual', 'ValorAtualPosicao',
  'ValorPosicaoMax52', 'ValorPosicaoMin52',
  'RendaAnualEstimada', 'RendaMensalEstimada'
]);

// Colunas formatadas como moeda com sinal (+/−)
const COLUNAS_MOEDA_SINAL = new Set([
  'PotencialFinanceiroMax52', 'RiscoFinanceiroMin52', 'LucroPrejuizo'
]);

// Colunas que recebem cor conforme o sinal
const COLUNAS_COR_SINAL = new Set([
  'LucroPrejuizo', 'Rentabilidade',
  'PotencialFinanceiroMax52', 'RiscoFinanceiroMin52'
]);

function paraNumero(valor) {
  if (valor === undefined || valor === null || valor === '') return NaN;
  const n = parseFloat(String(valor).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
}

function fmtMoeda(n) {
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatarCelula(col, valor) {
  if (valor === undefined || valor === null || valor === '') return '—';

  // Percentuais
  if (COLUNAS_PCT.has(col)) {
    const n = paraNumero(valor);
    if (!Number.isFinite(n)) return valor;
    return n.toFixed(2).replace('.', ',') + '%';
  }

  // Risco: sempre exibido com sinal de menos
  if (col === 'RiscoFinanceiroMin52') {
    const n = paraNumero(valor);
    if (!Number.isFinite(n)) return valor;
    return '− ' + fmtMoeda(Math.abs(n));
  }

  // Moeda com sinal (+/−)
  if (COLUNAS_MOEDA_SINAL.has(col)) {
    const n = paraNumero(valor);
    if (!Number.isFinite(n)) return valor;
    const sinal = n > 0 ? '+ ' : n < 0 ? '− ' : '';
    return sinal + fmtMoeda(Math.abs(n));
  }

  // Moeda sem sinal
  if (COLUNAS_MOEDA.has(col)) {
    const n = paraNumero(valor);
    if (!Number.isFinite(n)) return valor;
    return fmtMoeda(n);
  }

  return valor;
}

export function renderizarTabelaPatrimonio(cabecalho, dados) {
  try {
    const wrap = document.getElementById('tabela-wrap');
    if (!wrap) return;

    // Cabeçalho: fonte maior que a dos dados (inline para não depender do CSS)
    const theadHtml = '<tr>' + cabecalho.map(c =>
      `<th style="font-size:0.95rem;">${c}</th>`
    ).join('') + '</tr>';

    const tbodyHtml = dados.map(linha => {
      return '<tr>' + cabecalho.map(col => {
        const valorBruto = linha[col] ?? '';
        const valorExibido = formatarCelula(col, valorBruto);

        let classe = '';
        if (col === 'Ativo') classe = 'ativo-nome';
        else if (col === 'Tipo') classe = 'tipo';
        else if (COLUNAS_COR_SINAL.has(col)) {
          const n = paraNumero(valorBruto);
          if (Number.isFinite(n)) classe = n > 0 ? 'positivo' : (n < 0 ? 'negativo' : 'zero');
        }

        if (col === 'DY' && estadoDY.get(linha.Ativo) === 'alerta') {
          classe = (classe ? classe + ' ' : '') + 'dy-alerta';
        }

        return `<td class="${classe}" style="font-weight:700;">${valorExibido}</td>`;
      }).join('') + '</tr>';
    }).join('');

    wrap.innerHTML = `<table id="tabelaPatrimonio"><thead>${theadHtml}</thead><tbody>${tbodyHtml}</tbody></table>`;
  } catch (e) {
    console.error('[Tabela] erro ao renderizar:', e);
    const wrap = document.getElementById('tabela-wrap');
    if (wrap) wrap.innerHTML = `<div class="erro-aba">Não foi possível renderizar a Tabela: ${e.message}</div>`;
  }
}
