// ============================================================
// aba_fiis.js — aba FIIs: slider 52s + cards + renda mensal
// ============================================================

const CSV_PATRIMONIO = 'https://raw.githubusercontent.com/mec4tronico/painel-financeiro/main/patrimonio_consolidado.csv';
const CSV_FIIS = 'https://raw.githubusercontent.com/mec4tronico/painel-financeiro/main/fiis.csv';
const TETO_DY_FIIS = 20; // % — teto para a nota de Renda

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

// P/VP: desconto (<1) é bom; ágio (>1) é ruim. Teto em 10.
function notaPVP(v) {
  if (v <= 0) return 5; // sem dado → neutro
  if (v < 1) return 10; // desconto → máximo
  if (v === 1) return 5; // neutro
  // ágio: quanto maior, pior (1 → 5, 2 → 0)
  return Math.max(0, 5 - (v - 1) * 5);
}

// Vacância: quanto menor, melhor.
function notaVacancia(v) {
  if (v <= 0) return 10;
  if (v <= 10) return 10 - (v / 10) * 5; // 0 → 10, 10 → 5
  if (v <= 20) return 5 - ((v - 10) / 10) * 5; // 10 → 5, 20 → 0
  return 0;
}

// Liquidez: quanto maior, melhor. Referência: ≥ R$ 1 mi/dia → 10.
function notaLiquidez(v) {
  if (v >= 1_000_000) return 10;
  if (v >= 500_000) return 5 + ((v - 500_000) / 500_000) * 5; // 5 → 10
  if (v >= 100_000) return (v / 500_000) * 5; // 0 → 5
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

    a.negocio = a.pvpScore + a.vacanciaScore + a.liquidezScore; // 0–30

    a.precoScore = (1 - a.posicao / 100) * 35; // 0–35
    a.rendaScore = Math.min(a.dy / TETO_DY_FIIS, 1) * 35; // 0–35

    a.nota = a.precoScore + a.rendaScore + a.negocio; // 0–100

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
      <div class="acoes-layout">
        ${renderSlider(fiis)}
        <div class="acoes-direita">
          ${renderCards(fiis)}
          ${renderRenda(fiis)}
        </div>
      </div>`;
  } catch (e) {
    console.error('[FIIs] erro:', e);
    secao.innerHTML = `<div class="erro-aba">Erro ao carregar a aba FIIs: ${e.message}</div>`;
  }
}