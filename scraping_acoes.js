// scraping_acoes.js — extrai fundamentos do StatusInvest via Worker de proxy
// Escopo: ROE, DivLiqEBITDA, LiquidezCorrente, ROA, DivLiqPL, Setor.

const PROXY_URL = 'https://financasonline.augusto-gouveia2000.workers.dev/?url=';

function normalizar(txt) {
  return (txt || '')
    .toString()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function limparNumero(txt) {
  if (!txt) return '0.0';
  const limpo = txt.replace(/[%R$\s]/g, '').replace(/\./g, '').replace(',', '.');
  // se não for um número válido (ex.: "-", "N/A"), retorna 0.0
  if (!/^-?\d+(\.\d+)?$/.test(limpo)) return '0.0';
  return limpo;
}

// --- Fonte principal: input hidden #indicator-current (JSON com todos os indicadores) ---
function extrairIndicadoresJSON(doc) {
  const input = doc.querySelector('#indicator-current');
  if (!input) return null;
  try {
    const arr = JSON.parse(input.value);
    const mapa = {};
    for (const item of arr) {
      if (item && item.Key) {
        mapa[item.Key] = item.Value_F != null ? item.Value_F : String(item.Value ?? '');
      }
    }
    return mapa;
  } catch (e) {
    return null;
  }
}

// --- Fallback: busca h3.title com texto normalizado (caso o input não exista) ---
function obterValorPorTitulo(doc, variacoes) {
  const alvos = variacoes.map(normalizar);
  const h3s = Array.from(doc.querySelectorAll('h3.title'));
  for (const h of h3s) {
    const t = normalizar(h.textContent);
    if (alvos.includes(t)) {
      let container = h.parentElement;
      for (let i = 0; i < 3 && container; i++) {
        const strong = container.querySelector('strong.value');
        if (strong) return (strong.textContent || '').trim();
        container = container.parentElement;
      }
    }
  }
  return '';
}

// --- Setor: rótulo SETOR + texto irmão (confirmado no HTML: div.fw-700 "SETOR" + small) ---
function extrairSetor(doc) {
  const divs = Array.from(doc.querySelectorAll('div.fw-700'));
  for (const d of divs) {
    if ((d.textContent || '').trim().toUpperCase() === 'SETOR') {
      const small = d.parentElement && d.parentElement.querySelector('small');
      if (small && small.textContent.trim()) return small.textContent.trim();
    }
  }
  const todos = Array.from(doc.querySelectorAll('*')).filter(el => {
    return (el.textContent || '').trim().toUpperCase() === 'SETOR' && el.children.length === 0;
  });
  for (const rotulo of todos) {
    let container = rotulo.parentElement;
    for (let i = 0; i < 3 && container; i++) {
      const cand = Array.from(container.querySelectorAll('*')).filter(el => {
        if (el === rotulo || el.contains(rotulo)) return false;
        const t = (el.textContent || '').trim();
        return t && t.toUpperCase() !== 'SETOR' && el.children.length === 0;
      });
      if (cand.length) return cand[0].textContent.trim();
      container = container.parentElement;
    }
  }
  return '';
}

const VARIACOES_EBITDA = [
  'Dív. líquida/EBITDA',
  'Dívida líquida / EBITDA',
  'Dívida Líquida / EBITDA',
  'Dív. Líquida/EBITDA'
];

const VARIACOES_LIQUIDEZ = [
  'Liq. corrente',
  'Liquidez corrente'
];

const VARIACOES_ROA = ['ROA'];
const VARIACOES_DIVLIQPL = ['Dív. líquida/PL', 'Dívida líquida/PL', 'Dívida Líquida/PL'];

async function buscarFundamentosAcao(ticker) {
  const urlStatus = `https://statusinvest.com.br/acoes/${ticker.toLowerCase()}`;
  const resp = await fetch(PROXY_URL + encodeURIComponent(urlStatus));
  if (!resp.ok) throw new Error(`HTTP ${resp.status} para ${ticker}`);
  const html = await resp.text();
  const doc = new DOMParser().parseFromString(html, 'text/html');

  const mapa = extrairIndicadoresJSON(doc);

  let roe = '0.0';
  let divLiqEbitda = '0.0';
  let liquidezCorrente = '0.0';
  let roa = '0.0';
  let divLiqPl = '0.0';

  if (mapa) {
    roe = limparNumero(mapa['roe'] || '');
    divLiqEbitda = limparNumero(mapa['dividaliquida_ebitda'] || '');
    liquidezCorrente = limparNumero(mapa['liquidezcorrente'] || '');
    roa = limparNumero(mapa['roa'] || '');
    divLiqPl = limparNumero(mapa['dividaliquida_patrimonioliquido'] || '');
  } else {
    roe = limparNumero(obterValorPorTitulo(doc, ['ROE']));
    divLiqEbitda = limparNumero(obterValorPorTitulo(doc, VARIACOES_EBITDA));
    liquidezCorrente = limparNumero(obterValorPorTitulo(doc, VARIACOES_LIQUIDEZ));
    roa = limparNumero(obterValorPorTitulo(doc, VARIACOES_ROA));
    divLiqPl = limparNumero(obterValorPorTitulo(doc, VARIACOES_DIVLIQPL));
  }

  const setor = extrairSetor(doc);

  return {
    ativo: ticker,
    roe,
    divLiqEbitda,
    liquidezCorrente,
    roa,
    divLiqPl,
    setor,
    dataAtualizacao: new Date().toISOString().slice(0, 10)
  };
}

window.buscarFundamentosAcao = buscarFundamentosAcao;
