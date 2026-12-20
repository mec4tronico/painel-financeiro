// ============================================================
// aba_ouro.js — aba Ouro: cotação do ouro + rentabilidade vs ouro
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

function formatarDataHora(iso) {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  } catch { return iso; }
}

// ---------- busca cotação do ouro hoje (Worker) ----------
async function buscarCotacaoOuro() {
  const resp = await fetch(API_OURO, { cache: 'no-store' });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const data = await resp.json();

  if (data.erro) throw new Error(data.erro);
  if (data.ouroBRLg == null || !Number.isFinite(Number(data.ouroBRLg))) {
    throw new Error('Resposta sem ouroBRLg: ' + JSON.stringify(data).slice(0, 200));
  }

  return {
    precoBRLg: Number(data.ouroBRLg),
    atualizado: data.atualizado || new Date().toISOString()
  };
}

// ---------- cálculo por ativo ----------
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
        ativo,
        valorInvestidoTotal: 0,
        mgTotal: 0,
        valorAtual: 0
      };
    }
    porAtivo[ativo].valorInvestidoTotal += valorInvestido;
    porAtivo[ativo].mgTotal += mg;

    const p = mapaPatr[ativo];
    if (p) {
      porAtivo[ativo].valorAtual = num(p.ValorAtualPosicao);
    }
  }

  return Object.values(porAtivo);
}

// ---------- render ----------
export async function renderizarAbaOuro() {
  const secao = document.getElementById('ouro');
  if (!secao) return;

  secao.innerHTML = `
    <div class="barra-acoes">
      <button id="btnAtualizarOuro" class="btn-atualizar">🔄 Atualizar Ouro</button>
      <span id="statusOuro" class="status-inline"></span>
    </div>

    <div class="ouro-card-grande" id="ouroCard">
      <div class="rotulo">Cotação do Ouro (BRL/g)</div>
      <div class="valor" id="ouroValor">—</div>
      <div class="detalhe" id="ouroDetalhe">Buscando cotação...</div>
    </div>

    <div class="ouro-tabela-wrap" id="ouroTabelaWrap"></div>`;

  const btn = document.getElementById('btnAtualizarOuro');
  const status = document.getElementById('statusOuro');
  const valorEl = document.getElementById('ouroValor');
  const detalheEl = document.getElementById('ouroDetalhe');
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

      // Calcula valor do ouro hoje e rentabilidade por ativo
      let mgTotal = 0;
      let valorOuroTotal = 0;
      let valorAtualTotal = 0;
      let valorInvestidoTotal = 0;

      const linhas = ativos.map(a => {
        const valorOuroHoje = (a.mgTotal / 1000) * precoBRLg;
        const rentVsOuro = valorOuroHoje > 0 ? (a.valorAtual / valorOuroHoje - 1) * 100 : 0;
        mgTotal += a.mgTotal;
        valorOuroTotal += valorOuroHoje;
        valorAtualTotal += a.valorAtual;
        valorInvestidoTotal += a.valorInvestidoTotal;
        return { ...a, valorOuroHoje, rentVsOuro };
      });

      // Ordena por rentabilidade vs ouro (maior → menor)
      linhas.sort((a, b) => b.rentVsOuro - a.rentVsOuro);

      const rentTotal = valorOuroTotal > 0 ? (valorAtualTotal / valorOuroTotal - 1) * 100 : 0;

      const linhasHtml = linhas.map(l => {
        const cor = l.rentVsOuro >= 0 ? 'verde' : 'vermelho';
        return `
          <tr>
            <td class="ouro-ativo">${l.ativo}</td>
            <td>${fmtR(l.valorInvestidoTotal)}</td>
            <td>${l.mgTotal.toFixed(0)} mg</td>
            <td>${fmtR(l.valorOuroHoje)}</td>
            <td>${fmtR(l.valorAtual)}</td>
            <td class="ouro-rent ${cor}">${fmtPct(l.rentVsOuro)}</td>
          </tr>`;
      }).join('');

      const corTotal = rentTotal >= 0 ? 'verde' : 'vermelho';

      const tabelaHtml = `
        <table class="ouro-tabela">
          <thead>
            <tr>
              <th>Ativo</th>
              <th>Investido</th>
              <th>Ouro (mg)</th>
              <th>Valor do Ouro Hoje</th>
              <th>Valor Atual</th>
              <th>Rentab. vs Ouro</th>
            </tr>
          </thead>
          <tbody>
            ${linhasHtml}
          </tbody>
          <tfoot>
            <tr>
              <td><strong>Total</strong></td>
              <td><strong>${fmtR(valorInvestidoTotal)}</strong></td>
              <td><strong>${mgTotal.toFixed(0)} mg</strong></td>
              <td><strong>${fmtR(valorOuroTotal)}</strong></td>
              <td><strong>${fmtR(valorAtualTotal)}</strong></td>
              <td class="ouro-rent ${corTotal}"><strong>${fmtPct(rentTotal)}</strong></td>
            </tr>
          </tfoot>
        </table>`;

      if (tabelaWrap) tabelaWrap.innerHTML = tabelaHtml;
      if (status) status.textContent = 'Dados atualizados.';
    } catch (e) {
      console.error('[Ouro] erro:', e);
      if (status) status.textContent = 'Erro: ' + e.message;
      if (detalheEl) detalheEl.textContent = 'Não foi possível obter a cotação.';
      if (tabelaWrap) tabelaWrap.innerHTML = `<div class="erro-aba">Erro ao carregar: ${e.message}</div>`;
    } finally {
      btn.disabled = false;
    }
  }

  btn?.addEventListener('click', atualizar);
  await atualizar();
}
