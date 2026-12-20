// ============================================================
// aba_acoes.js — aba Ações: slider 52s + cards + renda mensal
// ============================================================

const CSV_PATRIMONIO = 'https://raw.githubusercontent.com/mec4tronico/painel-financeiro/main/patrimonio_consolidado.csv';
const CSV_ACOES = 'https://raw.githubusercontent.com/mec4tronico/painel-financeiro/main/acoes.csv';
const TETO_DY_ACOES = 10; // % — teto para a nota de Renda

// ---------- utilitários ----------
function parseCSV(texto) {
  return texto.trim().split(/\r?\n/).map(l =>
    l.split(',').map(c => c.trim().replace(/^"(.*)"$/, '$1').replace(/""/g, '"'))
  );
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

function num(v) {
  if (v == null) return 0;
  const s = String(v).replace(/[%R$\s]/g, '').replace(/\./g, '').replace(',', '.');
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

// ROE e ROA: regra de 3 em função da média ponderada (média = 5, teto 10, piso 0)
function notaPorMedia(valor, media) {
  if (!media || media <= 0) return 0;
  return Math.min(10, Math.max(0, (valor / media) * 5));
}

// DivLiqEBITDA (invertida: menor é melhor)
function notaDivLiqEbitda(v) {
  if (v <= 0.5) return 10;
  if (v <= 2.5) return 10 - ((v - 0.5) / 2.0) * 5;   // 10 → 5
  if (v <= 4.0) return 5 - ((v - 2.5) / 1.5) * 5;    // 5 → 0
  return 0;
}

// DivLiqPL (invertida)
function notaDivLiqPl(v) {
  if (v <= 0.3) return 10;
  if (v <= 1.0) return 10 - ((v - 0.3) / 0.7) * 5;   // 10 → 5
  if (v <= 2.0) return 5 - ((v - 1.0) / 1.0) * 5;    // 5 → 0
  return 0;
}

// Liquidez corrente (maior é melhor)
function notaLiquidez(v) {
  if (v >= 2.0) return 10;
  if (v >= 1.0) return 5 + ((v - 1.0) / 1.0) * 5;    // 5 → 10
  if (v >= 0.5) return (v - 0.5) / 0.5 * 5;          // 0 → 5
  return 0;
}

// Média de um par, ignorando 0.0 (não aplicável). Se ambos 0.0 → 5 (neutro).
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
        peso: 0 // preenchido depois
      };
    });

  // pesos = valorMedio / soma
  const somaValorMedio = acoes.reduce((s, a) => s + a.valorMedio, 0) || 1;
  acoes.forEach(a => { a.peso = (a.valorMedio / somaValorMedio) * 100; });

  // médias ponderadas de ROE e ROA
  const mediaPondROE = acoes.reduce((s, a) => s + (a.peso * a.roe), 0) / 100;
  const mediaPondROA = acoes.reduce((s, a) => s + (a.peso * a.roa), 0) / 100;

  // notas
  acoes.forEach(a => {
    a.notaROE = notaPorMedia(a.roe, mediaPondROE);
    a.notaROA = notaPorMedia(a.roa, mediaPondROA);
    a.rentabilidade = mediaPar(a.notaROE, a.notaROA);

    a.notaDivLiqEbitda = a.divLiqEbitda > 0 ? notaDivLiqEbitda(a.divLiqEbitda) : 0;
    a.notaDivLiqPl = a.divLiqPl > 0 ? notaDivLiqPl(a.divLiqPl) : 0;
    a.alavancagem = mediaPar(a.notaDivLiqEbitda, a.notaDivLiqPl);

    a.liquidezScore = a.liquidez > 0 ? notaLiquidez(a.liquidez) : 5; // 0.0 → neutro

    a.negocio = a.rentabilidade + a.alavancagem + a.liquidezScore; // 0–30

    a.precoScore = (1 - a.posicao / 100) * 35; // 0–35
    a.rendaScore = Math.min(a.dy / TETO_DY_ACOES, 1) * 35; // 0–35

    a.nota = a.precoScore + a.rendaScore + a.negocio; // 0–100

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

  // donut Top 5 + Outros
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

export async function renderizarAbaAcoes(dadosPatrimonio) {
  const secao = document.getElementById('acoes');
  if (!secao) return;

  try {
    // dadosPatrimonio pode vir do principal.js; se não vier, busca do CSV
    let patrimonio = dadosPatrimonio;
    if (!Array.isArray(patrimonio) || !patrimonio.length) {
      const resp = await fetch(CSV_PATRIMONIO + '?t=' + Date.now(), { cache: 'no-store' });
      patrimonio = csvParaObjetos(await resp.text());
    }

    const respAcoes = await fetch(CSV_ACOES + '?t=' + Date.now(), { cache: 'no-store' });
    const fundamentos = csvParaObjetos(await respAcoes.text());

    const { acoes } = calcularAcoes(patrimonio, fundamentos);

    secao.innerHTML = `
      <div class="acoes-layout">
        ${renderSlider(acoes)}
        <div class="acoes-direita">
          ${renderCards(acoes)}
          ${renderRenda(acoes)}
        </div>
      </div>`;
  } catch (e) {
    console.error('[Ações] erro:', e);
    secao.innerHTML = `<div class="erro-aba">Erro ao carregar a aba Ações: ${e.message}</div>`;
  }
}