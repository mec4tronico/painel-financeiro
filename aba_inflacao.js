// aba_inflacao.js — posição atual vs. investido corrigido por IPCA e CDI
// Fontes: ouro.csv (datas e valores), patrimonio_consolidado.csv e API do Banco Central

const BASE = 'https://raw.githubusercontent.com/mec4tronico/painel-financeiro/main/';
const SERIE_IPCA = 433;   // % ao mês
const SERIE_CDI = 4391;   // % acumulado no mês

function csvParaObjetos(texto) {
  const [cab, ...linhas] = texto.trim().split(/\r?\n/).map(l =>
    l.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(c => c.replace(/"/g, '').trim()));
  return linhas.map(l => Object.fromEntries(cab.map((h, i) => [h, l[i] ?? ''])));
}

function num(v) {
  let s = String(v ?? '').replace(/[%R$\s]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return parseFloat(s) || 0;
}

const fmtR = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtPct = v => (v >= 0 ? '+' : '') + v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';

async function buscar(url) {
  const resp = await fetch(url, { cache: 'no-store' });
  if (!resp.ok) throw new Error(`HTTP ${resp.status} em ${url.split('?')[0]}`);
  return resp;
}

async function buscarSerie(codigo, desde) {
  const [a, m] = desde.split('-');
  const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${codigo}/dados?formato=json&dataInicial=01/${m}/${a}`;
  const dados = await (await buscar(url)).json();
  return dados.map(d => ({
    mes: d.data.slice(6) + '-' + d.data.slice(3, 5),   // AAAA-MM
    taxa: Number(d.valor) / 100
  }));
}

// fator acumulado desde a compra; o mês da compra entra proporcional aos dias
function fator(serie, data) {
  const [a, m, d] = data.split('-').map(Number);
  const mesCompra = data.slice(0, 7);
  const diasMes = new Date(a, m, 0).getDate();
  return serie.reduce((f, { mes, taxa }) => {
    if (mes < mesCompra) return f;
    const parte = mes === mesCompra ? (diasMes - d) / diasMes : 1;
    return f * Math.pow(1 + taxa, parte);
  }, 1);
}

async function calcular() {
  const t = '?t=' + Date.now();
  const [compras, patrimonio] = await Promise.all(
    ['ouro.csv', 'patrimonio_consolidado.csv'].map(async n => csvParaObjetos(await (await buscar(BASE + n + t)).text())));

  const validas = compras.filter(c => c.Ativo && /^\d{4}-\d{2}-\d{2}$/.test(c.Data) && num(c.ValorInvestido) > 0);
  if (!validas.length) throw new Error('ouro.csv sem compras válidas (Data no formato AAAA-MM-DD)');
  const desde = validas.map(c => c.Data).sort()[0];
  const [ipca, cdi] = await Promise.all([buscarSerie(SERIE_IPCA, desde), buscarSerie(SERIE_CDI, desde)]);

  const patr = Object.fromEntries(patrimonio.map(p => [p.Ativo, p]));
  const ativos = {}, semPosicao = new Set();

  for (const c of validas) {
    const p = patr[c.Ativo];
    if (!p || num(p.ValorAtualPosicao) <= 0) { semPosicao.add(c.Ativo); continue; }
    const a = ativos[c.Ativo] ??= {
      ativo: c.Ativo, investido: 0, ipca: 0, cdi: 0,
      atual: num(p.ValorAtualPosicao),
      min: num(p.ValorPosicaoMin52), media: num(p.ValorPosicaoMedia52), max: num(p.ValorPosicaoMax52)
    };
    const v = num(c.ValorInvestido);
    a.investido += v;
    a.ipca += v * fator(ipca, c.Data);
    a.cdi += v * fator(cdi, c.Data);
  }
  return { linhas: Object.values(ativos), semPosicao: [...semPosicao], ultimoIpca: ipca.at(-1)?.mes };
}

const cor = v => v >= 0 ? 'verde' : 'vermelho';

function celula(atual, base) {
  const pct = (atual / base - 1) * 100;
  return `<td class="${cor(pct)}">${fmtR(atual - base)} (${fmtPct(pct)})</td>`;
}

function faixa(l) {
  const pontos = [l.min || l.atual, l.max || l.atual, l.atual, l.ipca];
  const lo = Math.min(...pontos), span = (Math.max(...pontos) - lo) || 1;
  const pos = v => ((v - lo) / span) * 100;
  const real = (l.atual / l.ipca - 1) * 100;
  return `
    <div class="inf-linha">
      <strong>${l.ativo}</strong>
      <div class="inf-trilha">
        <i class="inf-barra" style="left:${pos(pontos[0])}%;width:${pos(pontos[1]) - pos(pontos[0])}%"></i>
        <i class="inf-atual" style="left:${pos(l.atual)}%" title="Valor atual: ${fmtR(l.atual)}"></i>
        <i class="inf-meta" style="left:${pos(l.ipca)}%" title="Corrigido pelo IPCA: ${fmtR(l.ipca)}"></i>
      </div>
      <span class="${cor(real)}">${fmtPct(real)}</span>
    </div>`;
}

function montar({ linhas, semPosicao, ultimoIpca }) {
  const ordenadas = [...linhas].sort((a, b) => a.atual / a.ipca - b.atual / b.ipca);
  const total = linhas.reduce((s, l) => {
    for (const k of ['investido', 'atual', 'media', 'ipca', 'cdi']) s[k] += l[k];
    return s;
  }, { investido: 0, atual: 0, media: 0, ipca: 0, cdi: 0 });

  const tr = (l, nome) => `<tr><td><strong>${nome}</strong></td><td>${fmtR(l.investido)}</td>
    <td>${fmtR(l.atual)}</td><td>${fmtR(l.ipca)}</td>${celula(l.atual, l.ipca)}${celula(l.atual, l.cdi)}${celula(l.media, l.ipca)}${celula(l.media, l.cdi)}</tr>`;

  return `
    <p class="inf-nota">IPCA disponível até ${ultimoIpca?.split('-').reverse().join('/') ?? '—'}. Sem dividendos; CDI bruto, sem IR.
      ${semPosicao.length ? `Fora da conta por falta de posição: ${semPosicao.join(', ')}.` : ''}</p>
    <p class="inf-nota">Barra: mínima a máxima de 52 semanas. Ponto azul: valor atual. Losango: investido corrigido pelo IPCA.</p>
    ${ordenadas.map(faixa).join('')}
    <div class="inf-rolagem"><table class="ouro-tabela">
      <thead><tr><th>Ativo</th><th>Investido</th><th>Valor atual</th><th>Corrigido IPCA</th><th>Ganho real (IPCA)</th><th>Dif. vs CDI</th><th>Méd. 52s vs IPCA</th><th>Méd. 52s vs CDI</th></tr></thead>
      <tbody>${[...ordenadas].reverse().map(l => tr(l, l.ativo)).join('')}</tbody>
      <tfoot>${tr(total, 'Total')}</tfoot>
    </table></div>`;
}

export function renderizarAbaInflacao() {
  const secao = document.getElementById('inflacao');
  if (!secao) return;
  secao.innerHTML = `
    <style>
      #inflacao .verde{color:#1a7f37} #inflacao .vermelho{color:#c0392b}
      .inf-nota{font-size:12px;color:#777}
      .inf-linha{display:grid;grid-template-columns:72px 1fr 70px;gap:10px;align-items:center;font-size:13px;padding:5px 0}
      .inf-linha span{text-align:right;font-weight:600}
      .inf-trilha{position:relative;height:22px;margin:0 7px}
      .inf-trilha i{position:absolute}
      .inf-barra{top:7px;height:8px;border-radius:4px;background:linear-gradient(to right,#d73027,#fee08b,#1a9850)}
      .inf-atual,.inf-meta{top:5px;width:12px;height:12px;margin-left:-6px}
      .inf-atual{background:#2563eb;border-radius:50%}
      .inf-meta{background:#333;transform:rotate(45deg) scale(.85)}
      .inf-rolagem{overflow-x:auto}
    </style>
    <div class="barra-acoes">
      <button class="btn-atualizar">🔄 Atualizar Inflação</button>
      <span class="status-inline"></span>
    </div>
    <div></div>`;

  const btn = secao.querySelector('button');
  const status = secao.querySelector('.status-inline');
  const corpo = secao.lastElementChild;

  btn.addEventListener('click', async () => {
    btn.disabled = true;
    status.textContent = 'Buscando dados...';
    try {
      corpo.innerHTML = montar(await calcular());
      status.textContent = 'Dados atualizados.';
    } catch (e) {
      console.error('[Inflação]', e);
      corpo.innerHTML = '';
      status.textContent = 'Erro: ' + e.message;
    } finally {
      btn.disabled = false;
    }
  });
}
