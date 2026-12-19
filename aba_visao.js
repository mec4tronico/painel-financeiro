// ============================================================
// aba_visao.js — Visão Geral (Partes 1, 2 e 3)
// ============================================================

function converterNumero(valor) {
  if (typeof valor === 'number' && Number.isFinite(valor)) return valor;
  if (valor === undefined || valor === null) return NaN;
  let texto = String(valor).trim().replace(/\s/g, '').replace(/R\$/gi, '').replace(/%/g, '');
  if (!texto) return NaN;
  if (texto.includes(',')) texto = texto.replace(/\./g, '').replace(',', '.');
  const n = Number(texto);
  return Number.isFinite(n) ? n : NaN;
}

function fmtMoeda(n) {
  if (!isFinite(n)) return '—';
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
function fmtPct(n, casas = 2) {
  if (!isFinite(n)) return '—';
  return n.toFixed(casas).replace('.', ',') + '%';
}
function fmtPctSinal(n, casas = 2) {
  if (!isFinite(n)) return '—';
  const sinal = n > 0 ? '+' : '';
  return sinal + n.toFixed(casas).replace('.', ',') + '%';
}

export function renderizarVisaoGeral(dados) {
  try {
    const sec = document.getElementById('visao-geral');
    if (!sec) return;
    sec.innerHTML = `
      <div class="vg-secao" id="vg-somatorios"></div>
      <div class="vg-secao" id="vg-saude-classe"></div>
      <div class="vg-secao" id="vg-renda-mensal"></div>
    `;
    renderizarSomatorios(dados);
    renderizarSaudePorClasse(dados);
    renderizarRendaMensal(dados);
  } catch (e) {
    console.error('[Visão Geral] erro:', e);
    const sec = document.getElementById('visao-geral');
    if (sec) sec.innerHTML = `<div class="erro-aba">Não foi possível renderizar a Visão Geral: ${e.message}</div>`;
  }
}

// ---------- Parte 1: Somatórios ----------
function renderizarSomatorios(dados) {
  const wrap = document.getElementById('vg-somatorios');
  if (!wrap) return;

  const patrimonioAtual = dados.reduce((s, d) => s + (converterNumero(d.ValorAtualPosicao) || 0), 0);
  const potencialMax = dados.reduce((s, d) => s + (converterNumero(d.PotencialFinanceiroMax52) || 0), 0);
  const riscoMin = dados.reduce((s, d) => s + (converterNumero(d.RiscoFinanceiroMin52) || 0), 0);
  const rendaAnual = dados.reduce((s, d) => s + (converterNumero(d.RendaAnualEstimada) || 0), 0);

  // Patrimônio que a carteira teria se cada ativo estivesse na média 52s
  let patrimonioNaMedia = 0;
  for (const d of dados) {
    const qtd = converterNumero(d.Quantidade);
    const min = converterNumero(d.Min52);
    const max = converterNumero(d.Max52);
    if (![qtd, min, max].every(Number.isFinite)) continue;
    const media = (min + max) / 2;
    patrimonioNaMedia += qtd * media;
  }

  // Relação da carteira com a média (100% = exatamente na média)
  const relacaoMedia = patrimonioNaMedia > 0
    ? (patrimonioAtual / patrimonioNaMedia) * 100
    : NaN;

  // Diferença absoluta em relação à média
  const diferencaMedia = Number.isFinite(patrimonioNaMedia)
    ? patrimonioAtual - patrimonioNaMedia
    : NaN;

  const nTotal = dados.length;
  const nAcoes = dados.filter(d => String(d.Tipo).toLowerCase() === 'acoes').length;
  const nFiis = dados.filter(d => String(d.Tipo).toLowerCase() === 'fii').length;

  const dyMedioPonderado = patrimonioAtual > 0 ? (rendaAnual / patrimonioAtual) * 100 : NaN;

  const pctPotencial = patrimonioAtual > 0 ? (potencialMax / patrimonioAtual) * 100 : NaN;
  const pctRisco = patrimonioAtual > 0 ? (riscoMin / patrimonioAtual) * 100 : NaN;

  wrap.innerHTML = `
    <h2 class="vg-titulo">Somatórios</h2>
    <div class="vg-grade-cards">
      <div class="vg-card grande">
        <div class="rotulo">Patrimônio atual</div>
        <div class="valor">${fmtMoeda(patrimonioAtual)}</div>
      </div>
      <div class="vg-card grande">
        <div class="rotulo">Posição vs. média 52s</div>
        <div class="valor ${relacaoMedia > 100 ? 'verde' : relacaoMedia < 100 ? 'vermelho' : ''}">
          ${Number.isFinite(relacaoMedia) ? fmtPct(relacaoMedia) + ' da média' : '—'}
        </div>
        <div class="detalhe ${diferencaMedia > 0 ? 'verde' : diferencaMedia < 0 ? 'vermelho' : ''}">
          ${Number.isFinite(diferencaMedia)
            ? (diferencaMedia > 0 ? '+ ' : '− ') + fmtMoeda(Math.abs(diferencaMedia))
            : ''}
        </div>
      </div>
      <div class="vg-card">
        <div class="rotulo">Potencial até máximas</div>
        <div class="valor verde">${fmtPctSinal(pctPotencial)}</div>
      </div>
      <div class="vg-card">
        <div class="rotulo">Risco até mínimas</div>
        <div class="valor vermelho">${fmtPctSinal(pctRisco)}</div>
      </div>
      <div class="vg-card">
        <div class="rotulo">Ativos na carteira</div>
        <div class="valor">${nTotal}</div>
        <div class="detalhe">Ações: ${nAcoes} · FIIs: ${nFiis}</div>
      </div>
      <div class="vg-card">
        <div class="rotulo">DY médio ponderado</div>
        <div class="valor">${fmtPct(dyMedioPonderado)}</div>
      </div>
    </div>
  `;
}

// ---------- Parte 2: Saúde por classe ----------
function renderizarSaudePorClasse(dados) {
  const wrap = document.getElementById('vg-saude-classe');
  if (!wrap) return;

  const enriquecidos = dados.map(d => {
    const val = converterNumero(d.ValorAtual);
    const min = converterNumero(d.Min52);
    const max = converterNumero(d.Max52);
    const dy = converterNumero(d.DY);
    const media = Number.isFinite(min) && Number.isFinite(max) ? (min + max) / 2 : NaN;
    const posicao = Number.isFinite(val) && Number.isFinite(min) && Number.isFinite(max) && max !== min
      ? ((val - min) / (max - min)) * 100
      : (Number.isFinite(max) && max === min ? 50 : NaN);
    const vsMedia = Number.isFinite(val) && Number.isFinite(media) && media !== 0
      ? ((val - media) / media) * 100
      : NaN;
    return { ...d, _posicao: posicao, _vsMedia: vsMedia, _dy: dy };
  });

  const acoes = enriquecidos.filter(d => String(d.Tipo).toLowerCase() === 'acoes');
  const fiis = enriquecidos.filter(d => String(d.Tipo).toLowerCase() === 'fii');

  const ordenarTopo = arr => [...arr].sort((a, b) => (b._posicao ?? -Infinity) - (a._posicao ?? -Infinity)).slice(0, 5);
  const ordenarMin = arr => [...arr].sort((a, b) => (a._posicao ?? Infinity) - (b._posicao ?? Infinity)).slice(0, 5);

  const blocoClasse = (titulo, lista) => `
    <div class="vg-classe">
      <h3>${titulo}</h3>
      ${miniTabela('Top 5 perto do topo', ordenarTopo(lista))}
      ${miniTabela('Top 5 perto do mínimo', ordenarMin(lista))}
    </div>
  `;

  const miniTabela = (titulo, lista) => {
    if (!lista.length) return `<p class="detalhe">Sem ativos.</p>`;
    const linhas = lista.map(d => {
      const v = d._vsMedia;
      let seta = '—', classe = 'neutro', sinal = '', texto = '—';
      if (Number.isFinite(v)) {
        seta = v > 0 ? '▲' : v < 0 ? '▼' : '—';
        classe = v > 0 ? 'positivo' : v < 0 ? 'negativo' : 'neutro';
        sinal = v > 0 ? '+' : '';
        texto = `${seta} ${sinal}${v.toFixed(2).replace('.', ',')}%`;
      }
      const dyTexto = Number.isFinite(d._dy) && d._dy !== 0 ? fmtPct(d._dy) : '—';
      return `<tr>
        <td>${d.Ativo}</td>
        <td class="vs-media ${classe}">${texto}</td>
        <td class="dy">${dyTexto}</td>
      </tr>`;
    }).join('');
    return `
      <div class="vg-mini-titulo">${titulo}</div>
      <table class="vg-mini-tabela">
        <thead><tr><th>Ticker</th><th>vs. média 52s</th><th>DY</th></tr></thead>
        <tbody>${linhas}</tbody>
      </table>
    `;
  };

  wrap.innerHTML = `
    <h2 class="vg-titulo">Saúde por classe</h2>
    <div class="vg-saude-grid">
      ${blocoClasse('Ações', acoes)}
      ${blocoClasse('FIIs', fiis)}
    </div>
  `;
}

// ---------- Parte 3: Renda mensal ----------
function renderizarRendaMensal(dados) {
  const wrap = document.getElementById('vg-renda-mensal');
  if (!wrap) return;

  const calcular = lista => {
    let atual = 0, potencial = 0, risco = 0;
    for (const d of lista) {
      const rendaM = converterNumero(d.RendaMensalEstimada) || 0;
      const pot = converterNumero(d.PotencialFinanceiroMax52) || 0;
      const ris = converterNumero(d.RiscoFinanceiroMin52) || 0;
      const dy = converterNumero(d.DY) || 0;
      atual += rendaM;
      potencial += pot * dy / 100 / 12;
      risco += ris * dy / 100 / 12;
    }
    return { atual, potencial, risco };
  };

  const total = calcular(dados);
  const acoes = calcular(dados.filter(d => String(d.Tipo).toLowerCase() === 'acoes'));
  const fiis = calcular(dados.filter(d => String(d.Tipo).toLowerCase() === 'fii'));

  const card = (titulo, r) => `
    <div class="vg-renda-card">
      <h3>${titulo}</h3>
      <div class="vg-renda-linha"><span class="rotulo">Renda atual</span><span class="valor">${fmtMoeda(r.atual)}</span></div>
      <div class="vg-renda-linha"><span class="rotulo">Potencial máx 52s</span><span class="valor verde">+ ${fmtMoeda(Math.abs(r.potencial))}</span></div>
      <div class="vg-renda-linha"><span class="rotulo">Risco mín 52s</span><span class="valor vermelho">− ${fmtMoeda(Math.abs(r.risco))}</span></div>
    </div>
  `;

  wrap.innerHTML = `
    <h2 class="vg-titulo">Renda mensal estimada</h2>
    <div class="vg-renda-grid">
      ${card('Total', total)}
      ${card('Ações', acoes)}
      ${card('FIIs', fiis)}
    </div>
  `;
}
