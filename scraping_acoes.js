// scraping_acoes.js — extrai fundamentos do StatusInvest via Worker de proxy
// Escopo: ROE, DivLiqEBITDA, Setor. Payout fora do escopo (não vem no HTML inicial).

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
  if (!txt) return '';
  return txt.replace(/[%R$\s]/g, '').replace(/\./g, '').replace(',', '.');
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
  // tenta o padrão confirmado: botão com div.fw-700 = SETOR e small irmão
  const divs = Array.from(doc.querySelectorAll('div.fw-700'));
  for (const d of divs) {
    if ((d.textContent || '').trim().toUpperCase() === 'SETOR') {
      const small = d.parentElement && d.parentElement.querySelector('small');
      if (small && small.textContent.trim()) return small.textContent.trim();
    }
  }
  // fallback: procura qualquer elemento com texto SETOR e pega o próximo texto não vazio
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

async function buscarFundamentosAcao(ticker) {
  const urlStatus = `https://statusinvest.com.br/acoes/${ticker.toLowerCase()}`;
  const resp = await fetch(PROXY_URL + encodeURIComponent(urlStatus));
  if (!resp.ok) throw new Error(`HTTP ${resp.status} para ${ticker}`);
  const html = await resp.text();
  const doc = new DOMParser().parseFromString(html, 'text/html');

  const mapa = extrairIndicadoresJSON(doc);

  let roe = '';
  let divLiqEbitda = '';
  if (mapa) {
    roe = limparNumero(mapa['roe'] || '');
    divLiqEbitda = limparNumero(mapa['dividaliquida_ebitda'] || '');
  } else {
    // fallback se o input hidden não vier
    roe = limparNumero(obterValorPorTitulo(doc, ['ROE']));
    divLiqEbitda = limparNumero(obterValorPorTitulo(doc, VARIACOES_EBITDA));
  }

  const setor = extrairSetor(doc);

  return {
    ativo: ticker,
    roe,
    divLiqEbitda,
    setor,
    dataAtualizacao: new Date().toISOString().slice(0, 10)
  };
}

window.buscarFundamentosAcao = buscarFundamentosAcao;
