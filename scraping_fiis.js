// scraping_fiis.js — extrai fundamentos de FIIs do StatusInvest via Worker de proxy
// Escopo: P/VP, Vacância, Liquidez, Segmento, Patrimônio Líquido.
// DY não é extraído aqui (vem do patrimonio_consolidado.csv).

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
  const limpo = String(txt).replace(/[%R$\s]/g, '').replace(/\./g, '').replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(limpo)) return '0.0';
  return limpo;
}

// --- busca valor por h3.title (P/VP, Dividend Yield etc.) ---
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

// --- busca valor por rótulo small.label (VACÂNCIA) ---
function obterValorPorLabel(doc, variacoes) {
  const alvos = variacoes.map(normalizar);
  const labels = Array.from(doc.querySelectorAll('small.label'));
  for (const l of labels) {
    if (alvos.includes(normalizar(l.textContent))) {
      let container = l.parentElement;
      for (let i = 0; i < 2 && container; i++) {
        const strong = container.querySelector('strong.value');
        if (strong) return (strong.textContent || '').trim();
        container = container.parentElement;
      }
    }
  }
  return '';
}

// --- busca valor por span.sub-value (Segmento, Liquidez média diária) ---
function obterValorPorSubValue(doc, variacoes) {
  const alvos = variacoes.map(normalizar);
  const spans = Array.from(doc.querySelectorAll('span.sub-value'));
  for (const s of spans) {
    if (alvos.includes(normalizar(s.textContent))) {
      // procura strong.value no mesmo container (pai ou avô)
      let container = s.parentElement;
      for (let i = 0; i < 3 && container; i++) {
        const strong = container.querySelector('strong.value');
        if (strong) return (strong.textContent || '').trim();
        container = container.parentElement;
      }
    }
  }
  return '';
}

// --- Patrimônio líquido via JSON-LD InvestmentFund ---
function extrairPatrimonioLiquido(doc) {
  const scripts = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'));
  for (const s of scripts) {
    try {
      const obj = JSON.parse(s.textContent);
      if (obj && obj['@type'] === 'InvestmentFund' && obj.amount && obj.amount.value != null) {
        return String(obj.amount.value);
      }
    } catch (e) { /* ignora JSON inválido */ }
  }
  return '';
}

const VARIACOES_PVP = ['P/VP'];
const VARIACOES_VACANCIA = ['VACÂNCIA', 'Vacância'];
const VARIACOES_LIQUIDEZ = ['Liquidez média diária', 'Liq. méd. diária'];
const VARIACOES_SEGMENTO = ['Segmento'];

async function buscarFundamentosFii(ticker) {
  const urlStatus = `https://statusinvest.com.br/fundos-imobiliarios/${ticker.toLowerCase()}`;
  const resp = await fetch(PROXY_URL + encodeURIComponent(urlStatus));
  if (!resp.ok) throw new Error(`HTTP ${resp.status} para ${ticker}`);
  const html = await resp.text();
  const doc = new DOMParser().parseFromString(html, 'text/html');

  const pvp = limparNumero(obterValorPorTitulo(doc, VARIACOES_PVP));
  const vacancia = limparNumero(obterValorPorLabel(doc, VARIACOES_VACANCIA));
  const liquidez = limparNumero(obterValorPorSubValue(doc, VARIACOES_LIQUIDEZ));
  const segmento = obterValorPorSubValue(doc, VARIACOES_SEGMENTO);
  const patrimonioLiquido = extrairPatrimonioLiquido(doc);

  return {
    ativo: ticker,
    pVp: pvp,
    vacancia: vacancia,
    liquidez: liquidez,
    segmento: segmento || '0.0',
    patrimonioLiquido: patrimonioLiquido || '0.0',
    dataAtualizacao: new Date().toISOString().slice(0, 10)
  };
}

window.buscarFundamentosFii = buscarFundamentosFii;