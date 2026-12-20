// teste_novidades.js — botão "Atualizar Ações": lê acoes.csv, scrapeia, grava via Worker novo

const CSV_ACOES_URL = 'https://raw.githubusercontent.com/mec4tronico/painel-financeiro/main/acoes.csv';
const WORKER_FUNDAMENTOS = 'https://painelfinanceiro-fundamento.augusto-gouveia2000.workers.dev/?arquivo=acoes.csv';
const DELAY_MS = 2000;

function log(msg) {
  const el = document.getElementById('log');
  if (!el) return;
  const line = document.createElement('div');
  line.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
  el.appendChild(line);
  el.scrollTop = el.scrollHeight;
}

// --- CSV: parse com remoção de aspas e escaping só quando necessário ---

function parseCSV(texto) {
  return texto.trim().split(/\r?\n/).map(l =>
    l.split(',').map(c => c.trim().replace(/^"(.*)"$/, '$1').replace(/""/g, '"'))
  );
}

function escaparCampo(v) {
  const s = String(v ?? '');
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function extrairTickers(textoCSV) {
  const linhas = parseCSV(textoCSV);
  if (!linhas.length) return [];
  const header = linhas[0].map(h => h.trim().toLowerCase());
  const idxAtivo = header.indexOf('ativo');
  const idx = idxAtivo >= 0 ? idxAtivo : 0;
  return linhas.slice(1).map(l => (l[idx] || '').trim()).filter(Boolean);
}

function montarCSV(registros) {
  const header = 'Ativo,ROE,DivLiqEBITDA,LiquidezCorrente,ROA,DivLiqPL,Setor,DataAtualizacao';
  const linhas = registros.map(r =>
    [r.ativo, r.roe, r.divLiqEbitda, r.liquidezCorrente, r.roa, r.divLiqPl, r.setor, r.dataAtualizacao]
      .map(escaparCampo)
      .join(',')
  );
  return [header, ...linhas].join('\n');
}

// --- fluxo principal ---

async function atualizarAcoes() {
  const btn = document.getElementById('btnAtualizarAcoes');
  if (btn) btn.disabled = true;
  log('Iniciando atualização de ações...');

  try {
    const respCSV = await fetch(CSV_ACOES_URL + '?t=' + Date.now(), { cache: 'no-store' });
    if (!respCSV.ok) throw new Error(`Falha ao ler acoes.csv: HTTP ${respCSV.status}`);
    const textoCSV = await respCSV.text();
    const tickers = extrairTickers(textoCSV);
    log(`Tickers encontrados: ${tickers.length} (${tickers.join(', ')})`);

    const registros = [];
    for (const ticker of tickers) {
      try {
        const r = await window.buscarFundamentosAcao(ticker);
        registros.push(r);
        log(`✓ ${ticker} — ROE=${r.roe} | DivLiqEBITDA=${r.divLiqEbitda} | LiqCorr=${r.liquidezCorrente} | ROA=${r.roa} | DivLiqPL=${r.divLiqPl} | Setor=${r.setor || '(vazio)'}`);
      } catch (e) {
        log(`✗ ${ticker} — erro: ${e.message}`);
        registros.push({
          ativo: ticker,
          roe: '0.0',
          divLiqEbitda: '0.0',
          liquidezCorrente: '0.0',
          roa: '0.0',
          divLiqPl: '0.0',
          setor: '0.0',
          dataAtualizacao: new Date().toISOString().slice(0, 10)
        });
      }
      await new Promise(res => setTimeout(res, DELAY_MS));
    }

    const csvNovo = montarCSV(registros);
    log('Gravando acoes.csv via Worker...');
    const respPost = await fetch(WORKER_FUNDAMENTOS, {
      method: 'POST',
      headers: { 'Content-Type': 'text/csv; charset=UTF-8' },
      body: csvNovo
    });
    if (!respPost.ok) {
      const t = await respPost.text().catch(() => '');
      throw new Error(`Worker respondeu HTTP ${respPost.status}: ${t}`);
    }
    log('✓ acoes.csv gravado com sucesso.');

    await carregarTabela();
    log('Tabela recarregada.');
  } catch (e) {
    log(`ERRO GERAL: ${e.message}`);
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function carregarTabela() {
  const tbody = document.querySelector('#tabelaAcoes tbody');
  if (!tbody) return;
  try {
    const resp = await fetch(CSV_ACOES_URL + '?t=' + Date.now(), { cache: 'no-store' });
    const texto = await resp.text();
    const linhas = parseCSV(texto);
    const header = linhas[0].map(h => h.trim());
    tbody.innerHTML = '';
    for (const l of linhas.slice(1)) {
      if (!l.join('').trim()) continue;
      const tr = document.createElement('tr');
      for (const cell of l) {
        const td = document.createElement('td');
        td.textContent = cell;
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    const thead = document.querySelector('#tabelaAcoes thead');
    if (thead) {
      thead.innerHTML = '<tr>' + header.map(h => `<th>${h}</th>`).join('') + '</tr>';
    }
  } catch (e) {
    log(`Erro ao carregar tabela: ${e.message}`);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const btn = document.getElementById('btnAtualizarAcoes');
  if (btn) btn.addEventListener('click', atualizarAcoes);
  carregarTabela();
});
