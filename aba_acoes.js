// ============================================================
// aba_acoes.js — aba Ações: cards + slider 52s + renda mensal
// ============================================================

const CSV_PATRIMONIO = 'https://raw.githubusercontent.com/mec4tronico/painel-financeiro/main/patrimonio_consolidado.csv';
const CSV_ACOES = 'https://raw.githubusercontent.com/mec4tronico/painel-financeiro/main/acoes.csv';
const WORKER_FUNDAMENTOS = 'https://painelfinanceiro-fundamento.augusto-gouveia2000.workers.dev/?arquivo=acoes.csv';
const TETO_DY_ACOES = 10; // %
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
function notaPorMedia(valor, media) {
  if (!media || media <= 0) return 0;
  return Math.min(10, Math.max(0, (valor / media) * 5));
}

function notaDivLiqEbitda(v) {
  if (v <= 0.5) return 10;
  if (v <= 2.5) return 10 - ((v - 0.5) / 2.0) * 5;
  if (v <= 4.0) return 5 - ((v - 2.5) / 1.5) * 5;
  return 0;
}

function notaDivLiqPl(v) {
  if (v <= 0.3) return 10;
  if (v <= 1.0) return 10 - ((v - 0.3) / 0.7) * 5;
  if (v <= 2.0) return 5 - ((v - 1.0) / 1.0) * 5;
  return 0;
}

function notaLiquidez(v) {
  if (v >= 2.0) return 10;
  if (v >= 1.0) return 5 + ((v - 1.0) / 1.0) * 5;
  if (v >= 0.5) return (v - 0.5) / 0.5 * 5;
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
function fraseRentabilidade(score) {
  if (score >= 7) return 'boa';
  if (score >= 4) return 'média';
  return 'fraca';
}
function fraseAlavancagem(score) {
  if (score >= 7) return 'controlada';
  if (score >= 4) return 'atenção';
  return 'alta';
}
function fraseLiquidez(score) {
  if (score >= 7) return 'ok';
  if (score >= 4) return 'apertada';
  return 'crítica';
}
function frasePreco(posicao) {
  if (posicao < 30) return 'Está na baixa';
  if (posicao <= 70) return 'Está no meio';
  return 'Está no topo';
}
function fraseRenda(dy) {
  if (dy >= 0.8 * TETO_DY_ACOES) return 'Paga muito bem';
  if (dy >= 0.4 * TETO_DY_ACOES) return 'Paga bem';
  return 'Paga pouco';
}

// ---------- cálculo principal ----------
function calcularAcoes(patrimonio, fundamentos) {
  const mapaFund = {};
  fundamentos.forEach(f => { mapaFund[f.Ativo] = f; });

  const acoes = patrimonio
    .filter(p => (p.Tipo || '').toLowerCase() === 'acoes')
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
        setor: f.Setor || '',
        roe: num(f.ROE),
        roa: num(f.ROA),
        divLiqEbitda: num(f.DivLiqEBITDA),
        divLiqPl: num(f.DivLiqPL),
        liquidez: num(f.LiquidezCorrente),
        min52, max52, atual, media52,
        posicao,
        dy,
        rendaMensal,
        valorMedio,
        qtd,
        peso: 0
      };
    });

  const somaValorMedio = acoes.reduce((s, a) => s + a.valorMedio, 0) || 1;
  acoes.forEach(a => { a.peso = (a.valorMedio / somaValorMedio) * 100; });

  const mediaPondROE = acoes.reduce((s, a) => s + (a.peso * a.roe), 0) / 100;
  const mediaPondROA = acoes.reduce((s, a) => s + (a.peso * a.roa), 0) / 100;

  acoes.forEach(a => {
    a.notaROE = notaPorMedia(a.roe, mediaPondROE);
    a.notaROA = notaPorMedia(a.roa, mediaPondROA);
    a.rentabilidade = mediaPar(a.notaROE, a.notaROA);

    a.notaDivLiqEbitda = a.divLiqEbitda > 0 ? notaDivLiqEbitda(a.divLiqEbitda) : 0;
    a.notaDivLiqPl = a.divLiqPl > 0 ? notaDivLiqPl(a.divLiqPl) : 0;
    a.alavancagem = mediaPar(a.notaDivLiqEbitda, a.notaDivLiqPl);

    a.liquidezScore = a.liquidez > 0 ? notaLiquidez(a.liquidez) : 5;

    a.negocio = a.rentabilidade + a.alavancagem + a.liquidezScore;

    a.precoScore = (1 - a.posicao / 100) * 35;
    a.rendaScore = Math.min(a.dy / TETO_DY_ACOES, 1) * 35;

    a.nota = a.precoScore + a.rendaScore + a.negocio;

    a.faixa = a.nota > 67 ? 'verde' : (a.nota >= 33 ? 'amarelo' : 'laranja');
  });

  return { acoes, mediaPondROE, mediaPondROA };
}

// ---------- renderização ----------
function corPosicao(posicao) {
  if (posicao < 30) return 'vermelho';
  if (posicao <= 70) return 'amarelo';
  return 'verde';
}

function renderSlider(acoes) {
  const linhas = acoes.map(a => {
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

function renderCards(acoes) {
  const ordenadas = [...acoes].sort((a, b) => b.nota - a.nota);
  const cards = ordenadas.map(a => {
    const frases = [
      `Comportamento: ${frasePreco(a.posicao)}`,
      `Renda: ${fraseRenda(a.dy)}`,
      `Rentabilidade: ${fraseRentabilidade(a.rentabilidade)}`,
      `Alavancagem: ${fraseAlavancagem(a.alavancagem)}`,
      `Liquidez: ${fraseLiquidez(a.liquidezScore)}`
    ];
    return `
      <div class="card-oportunidade ${a.faixa}">
        <div class="cabecalho">
          <span class="nome">${a.ativo}</span>
          <span class="nota">${a.nota.toFixed(0)}</span>
        </div>
        <div class="setor">${a.setor || '—'}</div>
        ${frases.map(f => `<div class="frase">${f}</div>`).join('')}
      </div>`;
  }).join('');

  return `
    <div class="acoes-cards">
      <h2>Onde aportar — oportunidades para novos aportes</h2>
      <div class="cards-grade">${cards}</div>
    </div>`;
}

function renderRenda(acoes) {
  const total = acoes.reduce((s, a) => s + a.rendaMensal, 0);
  const top5 = [...acoes].sort((a, b) => b.rendaMensal - a.rendaMensal).slice(0, 5);
  const maxRenda = top5[0]?.rendaMensal || 1;

  const barras = top5.map(a => `
    <div class="linha">
      <span class="ticker">${a.ativo}</span>
      <div class="barra" style="width:${(a.rendaMensal / maxRenda) * 100}%"></div>
      <span class="valor">${fmtR(a.rendaMensal)} · ${fmtPct((a.rendaMensal / total) * 100)}</span>
    </div>`).join('');

  const outros = total - top5.reduce((s, a) => s + a.rendaMensal, 0);
  const fatias = [...top5.map(a => ({ nome: a.ativo, valor: a.rendaMensal })), { nome: 'Outros', valor: outros }];
  const cores = ['#2f7fd8', '#0a7d3b', '#b26a00', '#c2410c', '#5a6b7d', '#d7e2ef'];

  let acc = 0;
  const raio = 60, circ = 2 * Math.PI * raio;
  const arcos = fatias.map((f, i) => {
    const frac = f.valor / total;
    const dash = frac * circ;
    const offset = -acc * circ;
    acc += frac;
    return `<circle cx="80" cy="80" r="${raio}" fill="none" stroke="${cores[i % cores.length]}"
      stroke-width="24" stroke-dasharray="${dash} ${circ - dash}" stroke-dashoffset="${offset}"
      transform="rotate(-90 80 80)"></circle>`;
  }).join('');

  const concentracao = total > 0 ? ((top5.reduce((s, a) => s + a.rendaMensal, 0) / total) * 100) : 0;

  return `
    <div class="acoes-renda">
      <h2>Quem banca a renda mensal hoje</h2>
      <div class="renda-grid">
        <div class="renda-barras">${barras}</div>
        <div class="renda-donut">
          <svg viewBox="0 0 160 160">
            ${arcos}
            <text x="80" y="76" text-anchor="middle" font-size="11" fill="#5a6b7d">Renda total</text>
            <text x="80" y="94" text-anchor="middle" font-size="13" font-weight="700" fill="#123a6b">${fmtR(total)}</text>
          </svg>
          <div class="renda-concentracao">Os 5 maiores respondem por ${fmtPct(concentracao)} da renda</div>
        </div>
      </div>
    </div>`;
}

// ---------- atualizar fundamentos ----------
async function atualizarFundamentos(btn, statusEl) {
  btn.disabled = true;
  if (statusEl) statusEl.textContent = 'Atualizando fundamentos...';
  try {
    const respCSV = await fetch(CSV_ACOES + '?t=' + Date.now(), { cache: 'no-store' });
    if (!respCSV.ok) throw new Error(`HTTP ${respCSV.status} ao ler acoes.csv`);
    const tickers = csvParaObjetos(await respCSV.text()).map(o => o.Ativo).filter(Boolean);

    const registros = [];
    for (const ticker of tickers) {
      try {
        const r = await window.buscarFundamentosAcao(ticker);
        registros.push(r);
        if (statusEl) statusEl.textContent = `Atualizando... ${ticker}`;
      } catch (e) {
        registros.push({
          ativo: ticker, roe: '0.0', divLiqEbitda: '0.0',
          liquidezCorrente: '0.0', roa: '0.0', divLiqPl: '0.0',
          setor: '0.0', dataAtualizacao: new Date().toISOString().slice(0, 10)
        });
      }
      await new Promise(res => setTimeout(res, DELAY_MS));
    }

    const header = 'Ativo,ROE,DivLiqEBITDA,LiquidezCorrente,ROA,DivLiqPL,Setor,DataAtualizacao';
    const linhas = registros.map(r =>
      [r.ativo, r.roe, r.divLiqEbitda, r.liquidezCorrente, r.roa, r.divLiqPl, r.setor, r.dataAtualizacao]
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
    console.error('[Ações] erro ao atualizar fundamentos:', e);
    if (statusEl) statusEl.textContent = 'Erro: ' + e.message;
  } finally {
    btn.disabled = false;
  }
}

// ---------- render principal ----------
export async function renderizarAbaAcoes(dadosPatrimonio) {
  const secao = document.getElementById('acoes');
  if (!secao) return;

  try {
    let patrimonio = dadosPatrimonio;
    if (!Array.isArray(patrimonio) || !patrimonio.length) {
      const resp = await fetch(CSV_PATRIMONIO + '?t=' + Date.now(), { cache: 'no-store' });
      patrimonio = csvParaObjetos(await resp.text());
    }

    const respAcoes = await fetch(CSV_ACOES + '?t=' + Date.now(), { cache: 'no-store' });
    const fundamentos = csvParaObjetos(await respAcoes.text());

    const { acoes } = calcularAcoes(patrimonio, fundamentos);

    secao.innerHTML = `
      <div class="barra-acoes">
        <button id="btnAtualizarFundamentosAcoes" class="btn-atualizar">🔄 Atualizar Fundamentos</button>
        <span id="statusFundamentosAcoes" class="status-inline"></span>
      </div>
      <div class="acoes-layout">
        <div class="acoes-esquerda">
          ${renderCards(acoes)}
        </div>
        <div class="acoes-direita">
          ${renderSlider(acoes)}
          ${renderRenda(acoes)}
        </div>
      </div>`;

    const btn = document.getElementById('btnAtualizarFundamentosAcoes');
    const statusEl = document.getElementById('statusFundamentosAcoes');
    btn?.addEventListener('click', async () => {
      await atualizarFundamentos(btn, statusEl);
      await renderizarAbaAcoes(patrimonio);
    });
  } catch (e) {
    console.error('[Ações] erro:', e);
    secao.innerHTML = `<div class="erro-aba">Erro ao carregar a aba Ações: ${e.message}</div>`;
  }
}
