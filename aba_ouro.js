// ============================================================
// aba_ouro.js — aba Ouro: cotação + rentabilidade vs ouro
// Fontes: Worker de cotação + ouro.csv + patrimonio_consolidado.csv
// ============================================================

const API_OURO = 'https://gold.augusto-gouveia2000.workers.dev/';
const CSV_OURO = 'https://raw.githubusercontent.com/mec4tronico/painel-financeiro/main/ouro.csv';
const CSV_PATRIMONIO = 'https://raw.githubusercontent.com/mec4tronico/painel-financeiro/main/patrimonio_consolidado.csv';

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

function num(v) {
  if (v == null) return 0;
  let s = String(v).replace(/[%R$\s]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}

function fmtR(v) {
  return 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtPct(v, casas = 1) {
  return v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }) + '%';
}

// "R$ 1.600,00 - (+8,55%)" — diferença em R$ e, entre parênteses, a mesma
// diferença em % relativa ao valor do ouro
function celulaDiferenca(valorBase, valorOuro) {
  const diff = valorBase - valorOuro;
  const pct = valorOuro > 0 ? ((valorBase / valorOuro - 1) * 100) : 0;
  const sinalDiff = diff < 0 ? '-' : '';
  const sinalPct = pct >= 0 ? '+' : '';
  return `${sinalDiff}${fmtR(Math.abs(diff))} - (${sinalPct}${fmtPct(pct)})`;
}

// quanto o valor representa do breakeven, em %: 80% = 20% abaixo, 140% = 40% acima
function celulaPercentualBreakeven(valorBase, valorOuro) {
  const pct = valorOuro > 0 ? (valorBase / valorOuro) * 100 : 0;
  return `${pct.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}%`;
}

function formatarDataHora(iso) {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  } catch { return iso; }
}

// ---------- cotação do ouro hoje (Worker) ----------
async function buscarCotacaoOuro() {
  const resp = await fetch(API_OURO, { cache: 'no-store' });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || data.erro) throw new Error(data.erro || `HTTP ${resp.status}`);
  if (!(Number(data.ouroBRLg) > 0)) throw new Error('Resposta sem ouroBRLg válido');
  return {
    precoBRLg: Number(data.ouroBRLg),
    atualizado: data.atualizado || new Date().toISOString()
  };
}

// ---------- cálculo vs ouro ----------
async function calcularVsOuro() {
  const [respOuro, respPatr] = await Promise.all([
    fetch(CSV_OURO + '?t=' + Date.now(), { cache: 'no-store' }),
    fetch(CSV_PATRIMONIO + '?t=' + Date.now(), { cache: 'no-store' })
  ]);
  if (!respOuro.ok) throw new Error(`ouro.csv HTTP ${respOuro.status}`);
  if (!respPatr.ok) throw new Error(`patrimonio HTTP ${respPatr.status}`);

  const ouro = csvParaObjetos(await respOuro.text());
  const patrimonio = csvParaObjetos(await respPatr.text());

  const mapaPatr = {};
  patrimonio.forEach(p => { mapaPatr[p.Ativo] = p; });

  const porAtivo = {};

  for (const linha of ouro) {
    const ativo = linha.Ativo;
    const valorInvestido = num(linha.ValorInvestido);
    const cotacaoData = num(linha.CotacaoOuroData);

    if (!ativo || valorInvestido <= 0 || cotacaoData <= 0) continue;

    const mg = (valorInvestido / cotacaoData) * 1000;

    if (!porAtivo[ativo]) {
      porAtivo[ativo] = {
        ativo, valorInvestidoTotal: 0, mgTotal: 0,
        valorAtual: 0, min52: 0, media52: 0, max52: 0
      };
    }
    porAtivo[ativo].valorInvestidoTotal += valorInvestido;
    porAtivo[ativo].mgTotal += mg;

    const p = mapaPatr[ativo];
    if (p) {
      porAtivo[ativo].valorAtual = num(p.ValorAtualPosicao);
      porAtivo[ativo].min52 = num(p.ValorPosicaoMin52);
      porAtivo[ativo].media52 = num(p.ValorPosicaoMedia52);
      porAtivo[ativo].max52 = num(p.ValorPosicaoMax52);
    }
  }

  return Object.values(porAtivo);
}

// ---------- gráfico de faixa (min/média/max 52s + atual + breakeven) ----------
function renderizarFaixaOuro(linhas) {
  if (!linhas.length) return '';

  // mais distantes do breakeven (abaixo) em cima, mais acima do breakeven embaixo
  const linhasOrdenadas = [...linhas].sort((a, b) => a.rentVsOuro - b.rentVsOuro);

  const itensHtml = linhasOrdenadas.map(l => {
    const lo = Math.min(l.min52, l.valorAtual, l.breakevenValorOuro);
    const hi = Math.max(l.max52, l.valorAtual, l.breakevenValorOuro);
    const span = (hi - lo) || 1;
    const pos = v => (((v - lo) / span) * 100).toFixed(1);
    const diffPct = l.rentVsOuro;
    const corDiff = diffPct >= 0 ? 'verde' : 'vermelho';

    return `
      <div class="ouro-faixa-linha">
        <div class="ouro-faixa-ativo">${l.ativo}</div>
        <div class="ouro-faixa-trilha-wrap">
          <div class="ouro-faixa-trilha" style="left:${pos(l.min52)}%; right:${(100 - pos(l.max52)).toFixed(1)}%;"></div>
          <div class="ouro-faixa-ponto ouro-faixa-atual"
               style="left:${pos(l.valorAtual)}%;"
               title="Valor atual: ${fmtR(l.valorAtual)}"></div>
          <div class="ouro-faixa-ponto ouro-faixa-breakeven"
               style="left:${pos(l.breakevenValorOuro)}%;"
               title="Equilíbrio com o ouro: ${fmtR(l.breakevenValorOuro)}"></div>
        </div>
        <div class="ouro-faixa-diff ${corDiff}">${diffPct >= 0 ? '+' : ''}${fmtPct(diffPct)}</div>
      </div>`;
  }).join('');

  return `
    <div class="ouro-faixa-legenda">
      <span><span class="ouro-legenda-cor ouro-legenda-atual"></span>Valor atual</span>
      <span><span class="ouro-legenda-cor ouro-legenda-breakeven"></span>Equilíbrio com o ouro</span>
      <span><span class="ouro-legenda-cor ouro-legenda-faixa"></span>Min 52s → Max 52s</span>
    </div>
    <div class="ouro-faixa-corpo">${itensHtml}</div>`;
}

// ---------- render ----------
export async function renderizarAbaOuro() {
  const secao = document.getElementById('ouro');
  if (!secao) return;

  secao.innerHTML = `
    <style>
      .ouro-faixa-legenda{display:flex;gap:16px;flex-wrap:wrap;font-size:12px;color:#777;margin:4px 0 14px;}
      .ouro-legenda-cor{display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:4px;vertical-align:-2px;}
      .ouro-legenda-atual{background:#2563eb;}
      .ouro-legenda-breakeven{background:#333;border-radius:2px;transform:rotate(45deg);width:10px;height:10px;}
      .ouro-legenda-faixa{background:linear-gradient(to right,#fff3cd,#e8a317);border-radius:2px;width:18px;height:8px;}
      .ouro-faixa-linha{display:grid;grid-template-columns:72px 1fr 70px;align-items:center;gap:10px;padding:5px 0;}
      .ouro-faixa-ativo{font-size:13px;font-weight:600;}
      .ouro-faixa-trilha-wrap{position:relative;height:22px;}
      .ouro-faixa-trilha{position:absolute;top:7px;height:8px;border-radius:4px;background:linear-gradient(to right,#fff3cd,#e8a317);}
      .ouro-faixa-ponto{position:absolute;top:2px;width:13px;height:13px;margin-left:-6.5px;}
      .ouro-faixa-atual{border-radius:50%;background:#2563eb;border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.15);}
      .ouro-faixa-breakeven{background:#333;transform:rotate(45deg);width:11px;height:11px;margin-left:-5.5px;top:3.5px;}
      .ouro-faixa-diff{font-size:12px;font-weight:600;text-align:right;}
      .ouro-faixa-diff.verde{color:#1a7f37;}
      .ouro-faixa-diff.vermelho{color:#c0392b;}
    </style>

    <div class="barra-acoes">
      <button id="btnAtualizarOuro" class="btn-atualizar">🔄 Atualizar Ouro</button>
      <span id="statusOuro" class="status-inline"></span>
    </div>

    <div class="ouro-card-grande" id="ouroCard">
      <div class="rotulo">Cotação do Ouro (BRL/g)</div>
      <div class="valor" id="ouroValor">R$ 0,00</div>
      <div class="detalhe" id="ouroDetalhe">Clique em "Atualizar Ouro" para buscar a cotação.</div>
    </div>

    <div class="ouro-faixa-wrap" id="ouroFaixaWrap"></div>

    <div class="ouro-tabela-wrap" id="ouroTabelaWrap"></div>`;

  const btn = document.getElementById('btnAtualizarOuro');
  const status = document.getElementById('statusOuro');
  const valorEl = document.getElementById('ouroValor');
  const detalheEl = document.getElementById('ouroDetalhe');
  const faixaWrap = document.getElementById('ouroFaixaWrap');
  const tabelaWrap = document.getElementById('ouroTabelaWrap');

  async function atualizar() {
    btn.disabled = true;
    if (status) status.textContent = 'Buscando dados...';

    try {
      const [{ precoBRLg, atualizado }, ativos] = await Promise.all([
        buscarCotacaoOuro(),
        calcularVsOuro()
      ]);

      if (valorEl) valorEl.textContent = fmtR(precoBRLg);
      if (detalheEl) detalheEl.textContent = `Atualizado em ${formatarDataHora(atualizado)}`;

      let mgTotal = 0, valorOuroTotal = 0, valorAtualTotal = 0, media52Total = 0;

      const linhas = ativos.map(a => {
        const valorOuroHoje = (a.mgTotal / 1000) * precoBRLg;
        const rentVsOuro = valorOuroHoje > 0 ? (a.valorAtual / valorOuroHoje - 1) * 100 : 0;
        mgTotal += a.mgTotal;
        valorOuroTotal += valorOuroHoje;
        valorAtualTotal += a.valorAtual;
        media52Total += a.media52;
        return {
          ...a,
          valorOuroHoje,
          rentVsOuro,
          breakevenValorOuro: valorOuroHoje    // R$ — mesmo valor usado no gráfico de faixa
        };
      });

      linhas.sort((a, b) => b.rentVsOuro - a.rentVsOuro);

      const rentTotal = valorOuroTotal > 0 ? (valorAtualTotal / valorOuroTotal - 1) * 100 : 0;

      // gráfico de faixa, acima da tabela
      if (faixaWrap) faixaWrap.innerHTML = renderizarFaixaOuro(linhas);

      const linhasHtml = linhas.map(l => {
        const corAtual = l.rentVsOuro >= 0 ? 'verde' : 'vermelho';
        const pctMedia52 = l.valorOuroHoje > 0 ? (l.media52 / l.valorOuroHoje - 1) * 100 : 0;
        const corMedia52 = pctMedia52 >= 0 ? 'verde' : 'vermelho';
        const pctAtualBreak = l.valorOuroHoje > 0 ? (l.valorAtual / l.valorOuroHoje) * 100 : 0;
        const pctMedia52Break = l.valorOuroHoje > 0 ? (l.media52 / l.valorOuroHoje) * 100 : 0;
        return `
          <tr>
            <td class="ouro-ativo">${l.ativo}</td>
            <td>${l.mgTotal.toFixed(0)} mg</td>
            <td>${fmtR(l.valorOuroHoje)}</td>
            <td class="ouro-rent ${corAtual}">${celulaDiferenca(l.valorAtual, l.valorOuroHoje)}</td>
            <td class="ouro-rent ${corMedia52}">${celulaDiferenca(l.media52, l.valorOuroHoje)}</td>
            <td class="ouro-rent ${pctAtualBreak >= 100 ? 'verde' : 'vermelho'}">${celulaPercentualBreakeven(l.valorAtual, l.valorOuroHoje)}</td>
            <td class="ouro-rent ${pctMedia52Break >= 100 ? 'verde' : 'vermelho'}">${celulaPercentualBreakeven(l.media52, l.valorOuroHoje)}</td>
          </tr>`;
      }).join('');

      const corTotal = rentTotal >= 0 ? 'verde' : 'vermelho';
      const pctMedia52Total = valorOuroTotal > 0 ? (media52Total / valorOuroTotal - 1) * 100 : 0;
      const corMedia52Total = pctMedia52Total >= 0 ? 'verde' : 'vermelho';
      const pctAtualBreakTotal = valorOuroTotal > 0 ? (valorAtualTotal / valorOuroTotal) * 100 : 0;
      const pctMedia52BreakTotal = valorOuroTotal > 0 ? (media52Total / valorOuroTotal) * 100 : 0;

      const tabelaHtml = `
        <table class="ouro-tabela">
          <thead>
            <tr>
              <th>Ativo</th>
              <th>Ouro Investido (mg)</th>
              <th>Valor Ouro (R$)</th>
              <th>Dif. Atual vs Ouro</th>
              <th>Dif. Méd. 52s vs Ouro</th>
              <th>% Atual do Breakeven</th>
              <th>% Méd. 52s do Breakeven</th>
            </tr>
          </thead>
          <tbody>${linhasHtml}</tbody>
          <tfoot>
            <tr>
              <td><strong>Total</strong></td>
              <td><strong>${mgTotal.toFixed(0)} mg</strong></td>
              <td><strong>${fmtR(valorOuroTotal)}</strong></td>
              <td class="ouro-rent ${corTotal}"><strong>${celulaDiferenca(valorAtualTotal, valorOuroTotal)}</strong></td>
              <td class="ouro-rent ${corMedia52Total}"><strong>${celulaDiferenca(media52Total, valorOuroTotal)}</strong></td>
              <td class="ouro-rent ${pctAtualBreakTotal >= 100 ? 'verde' : 'vermelho'}"><strong>${celulaPercentualBreakeven(valorAtualTotal, valorOuroTotal)}</strong></td>
              <td class="ouro-rent ${pctMedia52BreakTotal >= 100 ? 'verde' : 'vermelho'}"><strong>${celulaPercentualBreakeven(media52Total, valorOuroTotal)}</strong></td>
            </tr>
          </tfoot>
        </table>`;

      if (tabelaWrap) tabelaWrap.innerHTML = tabelaHtml;
      if (status) status.textContent = 'Dados atualizados.';
    } catch (e) {
      console.error('[Ouro] erro:', e);
      if (status) status.textContent = 'Erro: ' + e.message;
      if (detalheEl) detalheEl.textContent = 'Não foi possível obter a cotação.';
      if (faixaWrap) faixaWrap.innerHTML = '';
      if (tabelaWrap) tabelaWrap.innerHTML = `<div class="erro-aba">Erro ao carregar: ${e.message}</div>`;
    } finally {
      btn.disabled = false;
    }
  }

  btn?.addEventListener('click', atualizar);
  // NÃO chama atualizar() aqui — só no clique
}
