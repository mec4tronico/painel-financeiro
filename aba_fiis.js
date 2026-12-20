// ============================================================
// aba_fiis.js — aba FIIs: cards + slider 52s + renda mensal
// ============================================================

const CSV_PATRIMONIO = 'https://raw.githubusercontent.com/mec4tronico/painel-financeiro/main/patrimonio_consolidado.csv';
const CSV_FIIS = 'https://raw.githubusercontent.com/mec4tronico/painel-financeiro/main/fiis.csv';
const WORKER_FUNDAMENTOS = 'https://painelfinanceiro-fundamento.augusto-gouveia2000.workers.dev/?arquivo=fiis.csv';
const TETO_DY_FIIS = 20; // %
const DELAY_MS = 2000;

// ---------- utilitários ----------
function parseCSV(texto) {
  return texto.trim().split(/\r?\n/).map(l => {
    const valores = [];
    let atual = '', dentroAspas = false;
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (ch === '"') { dentroAspas = !dentroAspas; continue; }
      if (ch === ',' && !dentroAspas) { valores.push(atual); atual = ''; continue; }
      atual += ch;
    }
    valores.push(atual);
    return valores.map(c => c.trim());
  });
}

function csvParaObjetos(texto) {
  const linhas = parseCSV(texto);
  if (!linhas.length) return [];
  const header = linhas[0].map(h => h.trim());
  return linhas.slice(1).filter(l => l.join('').trim()).map(l => {
    const obj = {};
    header.forEach((h, i) => { obj[h] = l[i] ?? ''; });
    return obj;
  });
}

function escaparCampo(v) {
  const s = String(v ?? '');
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

// Corrigido: detecta formato BR (vírgula decimal) vs US (ponto decimal)
function num(v) {
  if (v == null) return 0;
  let s = String(v).replace(/[%R$\s]/g, '');
  if (s.includes(',')) {
    s = s.replace(/\./g, '').replace(',', '.');
  }
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}

function fmtR(v) {
  return 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtPct(v, casas = 1) {
  return v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }) + '%';
}

// ---------- notas individuais (0–10) ----------
function notaPVP(v) {
  if (v <= 0) return 5;
  if (v < 1) return 10;
  if (v === 1) return 5;
  return Math.max(0, 5 - (v - 1) * 5);
}

function notaVacancia(v) {
  if (v <= 0) return 10;
  if (v <= 10) return 10 - (v / 10) * 5;
  if (v <= 20) return 5 - ((v - 10) / 10) * 5;
  return 0;
}

function notaLiquidez(v) {
  if (v >= 1_000_000) return 10;
  if (v >= 500_000) return 5 + ((v - 500_000) / 500_000) * 5;
  if (v >= 100_000) return (v / 500_000) * 5;
  return 0;
}

function mediaPar(a, b) {
  const va = a > 0 ? a : null;
  const vb = b > 0 ? b : null;
  if (va === null && vb === null) return 5;
  if (va === null) return vb;
  if (vb === null) return va;
  return (va + vb) / 2;
}

// ---------- frases qualitativas ----------
function frasePreco(posicao) {
  if (posicao < 30) return 'Está na baixa';
  if (posicao <= 70) return 'Está no meio';
  return 'Está no topo';
}
function fraseRenda(dy) {
  if (dy >= 0.8 * TETO_DY_FIIS) return 'Paga muito bem';
  if (dy >= 0.4 * TETO_DY_FIIS) return 'Paga bem';
  return 'Paga pouco';
}
function frasePVP(score) {
  if (score >= 7) return 'Desconto';
  if (score >= 4) return 'Neutro';
  return 'Ágio';
}
function fraseVacancia(score) {
  if (score >= 7) return 'Ocupação boa';
  if (score >= 4) return 'Vacância média';
  return 'Vacância alta';
}
function fraseLiquidez(score) {
  if (score >= 7) return 'Liquidez boa';
  if (score >= 4) return 'Liquidez média';
  return 'Liquidez baixa';
}

// ---------- cálculo principal ----------
function calcularFiis(patrimonio, fundamentos) {
  const mapaFund = {};
  fundamentos.forEach(f => { mapaFund[f.Ativo] = f; });

  const fiis = patrimonio
    .filter(p => (p.Tipo || '').toLowerCase() === 'fii')
    .map(p => {
      const f = mapaFund[p.Ativo] || {};
      const min52 = num(p.Min52), max52 = num(p.Max52);
      const atual = num(p.ValorAtual);
      const media52 = (min52 + max52) / 2;
      const qtd = num(p.Quantidade);
      const valorMedio = media52 * qtd;
      const posicao = max52 > min52 ? ((atual - min52) / (max52 - min52)) * 100 : 50;
      const dy = num(p.DY);
      const rendaMensal = num(p.RendaMensalEstimada);

      return {
        ativo: p.Ativo,
        segmento: f.Segmento || '',
        pVp: num(f.P_VP),
        vacancia: num(f.Vacancia),
        liquidez: num(f.Liquidez),
        patrimonioLiquido: num(f.PatrimonioLiquido),
        min52, max52, atual, media52,
        posicao,
        dy,
        rendaMensal,
        valorMedio,
        qtd,
        peso: 0
      };
    });

  const somaValorMedio = fiis.reduce((s, a) => s + a.valorMedio, 0) || 1;
  fiis.forEach(a => { a.peso = (a.valorMedio / somaValorMedio) * 100; });

  fiis.forEach(a => {
    a.pvpScore = notaPVP(a.pVp);
    a.vacanciaScore = a.vacancia > 0 ? notaVacancia(a.vacancia) : 5;
    a.liquidezScore = a.liquidez > 0 ? notaLiquidez(a.liquidez) : 5;

    a.negocio = a.pvpScore + a.vacanciaScore + a.liquidezScore;

    a.precoScore = (1 - a.posicao / 100) * 35;
    a.rendaScore = Math.min(a.dy / TETO_DY_FIIS, 1) * 35;

    a.nota = a.precoScore + a.rendaScore + a.negocio;

    a.faixa = a.nota > 67 ? 'verde' : (a.nota >= 33 ? 'amarelo' : 'laranja');
  });

  return { fiis };
}

// ---------- renderização ----------
function corPosicao(posicao) {
  if (posicao < 30) return 'vermelho';
  if (posicao <= 70) return 'amarelo';
  return 'verde';
}

function renderSlider(fiis) {
  const linhas = fiis.map(a => {
    const cor = corPosicao(a.posicao);
    return `
      <div class="slider-linha">
        <span class="renda">${fmtR(a.rendaMensal)}</span>
        <span class="ticker">${a.ativo}</span>
        <div>
          <div class="slider-barra">
            <div class="media"></div>
            <div class="marcador" style="left:${Math.max(0, Math.min(100, a.posicao))}%"></div>
          </div>
          <div class="slider-rotulos">
            <span>${a.min52.toFixed(2)}</span>
            <span>${a.atual.toFixed(2)}</span>
            <span>${a.max52.toFixed(2)}</span>
          </div>
        </div>
        <span class="posicao ${cor}">${a.posicao.toFixed(0)}%</span>
      </div>`;
  }).join('');

  return `
    <div class="acoes-slider">
      <h2>Posição na faixa 52s</h2>
      ${linhas}
    </div>`;
}

function renderCards(fiis) {
  const ordenadas = [...fiis].sort((a, b) => b.nota - a.nota);
  const cards = ordenadas.map(a => {
    const frases = [
      `Comportamento: ${frasePreco(a.posicao)}`,
      `Renda: ${fraseRenda(a.dy)}`,
      `P/VP: ${frasePVP(a.pvpScore)}`,
      `Vacância: ${fraseVacancia(a.vacanciaScore)}`,
      `Liquidez: ${fraseLiquidez(a.liquidezScore)}`
    ];
    return `
      <div class="card-oportunidade ${a.faixa}">
        <div class="cabecalho">
          <span class="nome">${a.ativo}</span>
          <span class="nota">${a.nota.toFixed(0)}</span>
        </div>
        <div class="setor">${a.segmento || '—'}</div>
        ${frases.map(f => `<div class="frase">${f}</div>`).join('')}
      </div>`;
  }).join('');

  return `
    <div class="acoes-cards">
      <h2>Onde aportar — oportunidades para novos aportes</h2>
      <div class="cards-grade">${cards}</div>
    </div>`;
}

function renderRenda(fiis) {
  const total = fiis.reduce((s, a) => s + a.rendaMensal, 0);
  const top5 = [...fiis].sort((a, b) => b.rendaMensal - a.rendaMensal).slice(0, 5);
  const maxRenda = top5[0]?.rendaMensal || 1;

  const barras = top5.map(a => `
    <div class="linha">
      <span class="ticker">${a.ativo}</span>
      <div class="barra" style="width:${(a.rendaMensal / maxRenda) * 100}%"></div>
      <span class="valor">${fmtR(a.rendaMensal)} · ${fmtPct((a.rendaMensal / total) * 100)}</span>
    </div>`).join('');

  const concentracao = total > 0 ? ((top5.reduce((s, a) => s + a.rendaMensal, 0) / total) * 100) : 0;

  return `
    <div class="acoes-renda">
      <h2>Quem banca a renda mensal hoje</h2>
      <div class="renda-barras">${barras}</div>
      <div class="renda-concentracao">Os 5 maiores respondem por ${fmtPct(concentracao)} da renda</div>
    </div>`;
}

// ---------- atualizar fundamentos ----------
async function atualizarFundamentos(btn, statusEl) {
  btn.disabled = true;
  if (statusEl) statusEl.textContent = 'Atualizando fundamentos...';
  try {
    const respCSV = await fetch(CSV_FIIS + '?t=' + Date.now(), { cache: 'no-store' });
    if (!respCSV.ok) throw new Error(`HTTP ${respCSV.status} ao ler fiis.csv`);
    const tickers = csvParaObjetos(await respCSV.text()).map(o => o.Ativo).filter(Boolean);

    const registros = [];
    for (const ticker of tickers) {
      try {
        const r = await window.buscarFundamentosFii(ticker);
        registros.push(r);
        if (statusEl) statusEl.textContent = `Atualizando... ${ticker}`;
      } catch (e) {
        registros.push({
          ativo: ticker, pVp: '0.0', vacancia: '0.0',
          liquidez: '0.0', segmento: '0.0', patrimonioLiquido: '0.0',
          dataAtualizacao: new Date().toISOString().slice(0, 10)
        });
      }
      await new Promise(res => setTimeout(res, DELAY_MS));
    }

    const header = 'Ativo,P_VP,Vacancia,Liquidez,Segmento,PatrimonioLiquido,DataAtualizacao';
    const linhas = registros.map(r =>
      [r.ativo, r.pVp, r.vacancia, r.liquidez, r.segmento, r.patrimonioLiquido, r.dataAtualizacao]
        .map(escaparCampo).join(',')
    );
    const csvNovo = [header, ...linhas].join('\n');

    const respPost = await fetch(WORKER_FUNDAMENTOS, {
      method: 'POST',
      headers: { 'Content-Type': 'text/csv; charset=UTF-8' },
      body: csvNovo
    });
    if (!respPost.ok) {
      const t = await respPost.text().catch(() => '');
      throw new Error(`Worker HTTP ${respPost.status}: ${t}`);
    }
    if (statusEl) statusEl.textContent = 'Fundamentos atualizados.';
  } catch (e) {
    console.error('[FIIs] erro ao atualizar fundamentos:', e);
    if (statusEl) statusEl.textContent = 'Erro: ' + e.message;
  } finally {
    btn.disabled = false;
  }
}

// ---------- render principal ----------
export async function renderizarAbaFiis(dadosPatrimonio) {
  const secao = document.getElementById('fiis');
  if (!secao) return;

  try {
    let patrimonio = dadosPatrimonio;
    if (!Array.isArray(patrimonio) || !patrimonio.length) {
      const resp = await fetch(CSV_PATRIMONIO + '?t=' + Date.now(), { cache: 'no-store' });
      patrimonio = csvParaObjetos(await resp.text());
    }

    const respFiis = await fetch(CSV_FIIS + '?t=' + Date.now(), { cache: 'no-store' });
    const fundamentos = csvParaObjetos(await respFiis.text());

    const { fiis } = calcularFiis(patrimonio, fundamentos);

    secao.innerHTML = `
      <div class="barra-acoes">
        <button id="btnAtualizarFundamentosFiis" class="btn-atualizar">🔄 Atualizar Fundamentos</button>
        <span id="statusFundamentosFiis" class="status-inline"></span>
      </div>
      <div class="acoes-layout">
        <div class="acoes-esquerda">
          ${renderCards(fiis)}
        </div>
        <div class="acoes-direita">
          ${renderSlider(fiis)}
          ${renderRenda(fiis)}
        </div>
      </div>`;

    const btn = document.getElementById('btnAtualizarFundamentosFiis');
    const statusEl = document.getElementById('statusFundamentosFiis');
    btn?.addEventListener('click', async () => {
      await atualizarFundamentos(btn, statusEl);
      await renderizarAbaFiis(patrimonio);
    });
  } catch (e) {
    console.error('[FIIs] erro:', e);
    secao.innerHTML = `<div class="erro-aba">Erro ao carregar a aba FIIs: ${e.message}</div>`;
  }
}
