// scraping_acoes.js — extrai fundamentos do StatusInvest via Worker de proxy
// Escopo: ROE, DivLiqEBITDA, Setor. Payout fora do escopo (depende de JS).

const PROXY_URL = 'https://financasonline.augusto-gouveia2000.workers.dev/?url=';

// ⚠️ AJUSTAR QUANDO COLAR O HTML DA CAIXA "VISÃO GERAL"
// Estratégia: procura o rótulo "SETOR" e pega o texto do elemento irmão/seguinte.
// Se o HTML confirmar outra estrutura, trocar apenas esta função.
function extrairSetor(doc) {
  // Tenta 1: rótulo com texto SETOR, pega o próximo elemento com texto
  const rotulos = Array.from(doc.querySelectorAll('*')).filter(el => {
    const t = (el.textContent || '').trim().toUpperCase();
    return t === 'SETOR' && el.children.length === 0;
  });
  for (const rotulo of rotulos) {
    // sobe até o container e procura um valor textual não vazio diferente do rótulo
    let container = rotulo.parentElement;
    for (let i = 0; i < 3 && container; i++) {
      const candidatos = Array.from(container.querySelectorAll('*')).filter(el => {
        if (el === rotulo || el.contains(rotulo)) return false;
        const t = (el.textContent || '').trim();
        return t && t.toUpperCase() !== 'SETOR' && el.children.length === 0;
      });
      if (candidatos.length) return candidatos[0].textContent.trim();
      container = container.parentElement;
    }
  }
  return '';
}

// Reaproveita a lógica do obterValorPorTitulo do scraping.js:
// h3.title com texto exato + strong.value próximo.
function obterValorPorTitulo(doc, titulo) {
  const h3s = Array.from(doc.querySelectorAll('h3.title'));
  const alvo = h3s.find(h => (h.textContent || '').trim().toUpperCase() === titulo.toUpperCase());
  if (!alvo) return '';
  // procura strong.value no mesmo container (pai ou avô)
  let container = alvo.parentElement;
  for (let i = 0; i < 3 && container; i++) {
    const strong = container.querySelector('strong.value');
    if (strong) return (strong.textContent || '').trim();
    container = container.parentElement;
  }
  return '';
}

function limparNumero(txt) {
  if (!txt) return '';
  // remove %, R$, pontos de milhar, troca vírgula por ponto
  return txt.replace(/[%R$\s]/g, '').replace(/\./g, '').replace(',', '.');
}

async function buscarFundamentosAcao(ticker) {
  const urlStatus = `https://statusinvest.com.br/acoes/${ticker.toLowerCase()}`;
  const resp = await fetch(PROXY_URL + encodeURIComponent(urlStatus));
  if (!resp.ok) throw new Error(`HTTP ${resp.status} para ${ticker}`);
  const html = await resp.text();
  const doc = new DOMParser().parseFromString(html, 'text/html');

  const roe = limparNumero(obterValorPorTitulo(doc, 'ROE'));
  const divLiqEbitda = limparNumero(obterValorPorTitulo(doc, 'Dívida Líquida / EBITDA'));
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