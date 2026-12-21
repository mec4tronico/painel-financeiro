// scraping_fiis.js — extrai fundamentos de FIIs do StatusInvest via Worker de proxy
// Escopo: P/VP, Vacância, Liquidez, Segmento, Patrimônio Líquido.
// DY não é extraído aqui (vem do patrimonio_consolidado.csv).
// Identificadores com sufixo FIIs para evitar colisão com scraping_acoes.js
// (PROXY_URL, normalizar, limparNumero, obterValorPorTitulo são compartilhados
// no escopo global porque ambos os arquivos são carregados como scripts clássicos).

const PROXY_URL_FIIS = 'https://financasonline.augusto-gouveia2000.workers.dev/?url=';

function normalizarFIIs(txt) {
  return (txt || '')
    .toString()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function limparNumeroFIIs(txt) {
  if (!txt) return '0.0';
  const limpo = String(txt).replace(/[%R$\s]/g, '').replace(/\./g, '').replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(limpo)) return '0.0';
  return limpo;
}

// --- busca valor por h3.title (P/VP, Dividend Yield etc.) ---
function obterValorPorTituloFIIs(doc, variacoes) {
  const alvos = variacoes.map(normalizarFIIs);
  const h3s = Array.from(doc.querySelectorAll('h3.title'));
  for (const h of h3s) {
    const t = normalizarFIIs(h.textContent);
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
function obterValorPorLabelFIIs(doc, variacoes) {
  const alvos = variacoes.map(normalizarFIIs);
  const labels = Array.from(doc.querySelectorAll('small.label'));
  for (const l of labels) {
    if (alvos.includes(normalizarFIIs(l.textContent))) {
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
function obterValorPorSubValueFIIs(doc, variacoes) {
  const alvos = variacoes.map(normalizarFIIs);
  const spans = Array.from(doc.querySelectorAll('span.sub-value'));
  for (const s of spans) {
    if (alvos.includes(normalizarFIIs(s.textContent))) {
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
function extrairPatrimonioLiquidoFIIs(doc) {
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

const VARIACOES_PVP_FIIS = ['P/VP'];
const VARIACOES_VACANCIA_FIIS = ['VACÂNCIA', 'Vacância'];
const VARIACOES_LIQUIDEZ_FIIS = ['Liquidez média diária', 'Liq. méd. diária'];
const VARIACOES_SEGMENTO_FIIS = ['Segmento'];

async function buscarFundamentosFii(ticker) {
  const urlStatus = `https://statusinvest.com.br/fundos-imobiliarios/${ticker.toLowerCase()}`;
  const resp = await fetch(PROXY_URL_FIIS + encodeURIComponent(urlStatus));
  if (!resp.ok) throw new Error(`HTTP ${resp.status} para ${ticker}`);
  const html = await resp.text();
  const doc = new DOMParser().parseFromString(html, 'text/html');

  const pvp = limparNumeroFIIs(obterValorPorTituloFIIs(doc, VARIACOES_PVP_FIIS));
  const vacancia = limparNumeroFIIs(obterValorPorLabelFIIs(doc, VARIACOES_VACANCIA_FIIS));
  const liquidez = limparNumeroFIIs(obterValorPorSubValueFIIs(doc, VARIACOES_LIQUIDEZ_FIIS));
  const segmento = obterValorPorSubValueFIIs(doc, VARIACOES_SEGMENTO_FIIS);
  const patrimonioLiquido = extrairPatrimonioLiquidoFIIs(doc);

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
