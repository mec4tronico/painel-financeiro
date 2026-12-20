// ============================================================
// aba_ouro.js — aba Ouro: cotação do ouro hoje (BRL/g)
// Fonte: gold-api.com (CORS aberto, sem chave) + câmbio USD/BRL
// ============================================================

const API_OURO_USD = 'https://api.gold-api.com/price/XAU';
const API_CAMBIO = 'https://open.er-api.com/v6/latest/USD';

function fmtR(v) {
  return 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatarDataHora(iso) {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  } catch { return iso; }
}

async function buscarCotacaoOuro() {
  // 1. Ouro em USD/onça (gold-api.com — CORS aberto)
  const respOuro = await fetch(API_OURO_USD, { cache: 'no-store' });
  if (!respOuro.ok) throw new Error(`Ouro HTTP ${respOuro.status}`);
  const dataOuro = await respOuro.json();

  if (!dataOuro || dataOuro.price == null) {
    throw new Error('Resposta do ouro sem preço: ' + JSON.stringify(dataOuro).slice(0, 200));
  }

  // 2. Câmbio USD/BRL (open.er-api.com — CORS aberto)
  const respCambio = await fetch(API_CAMBIO, { cache: 'no-store' });
  if (!respCambio.ok) throw new Error(`Câmbio HTTP ${respCambio.status}`);
  const dataCambio = await respCambio.json();

  const brl = dataCambio?.rates?.BRL;
  if (!brl || !Number.isFinite(Number(brl))) {
    throw new Error('Câmbio USD/BRL indisponível');
  }

  // 3. Converter: USD/onça → BRL/grama
  const ouroBRLg = (Number(dataOuro.price) / 31.1035) * Number(brl);

  return {
    precoBRLg: ouroBRLg,
    ouroUSDoz: Number(dataOuro.price),
    cambioUSD: Number(brl),
    atualizado: dataOuro.updatedAt || new Date().toISOString()
  };
}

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
      <div class="detalhe" id="ouroDetalhe">Clique em "Atualizar Ouro" para buscar a cotação.</div>
    </div>`;

  const btn = document.getElementById('btnAtualizarOuro');
  const status = document.getElementById('statusOuro');
  const valorEl = document.getElementById('ouroValor');
  const detalheEl = document.getElementById('ouroDetalhe');

  async function atualizar() {
    btn.disabled = true;
    if (status) status.textContent = 'Buscando cotação...';
    try {
      const { precoBRLg, atualizado } = await buscarCotacaoOuro();
      if (valorEl) valorEl.textContent = fmtR(precoBRLg);
      if (detalheEl) detalheEl.textContent = `Atualizado em ${formatarDataHora(atualizado)}`;
      if (status) status.textContent = 'Cotação atualizada.';
    } catch (e) {
      console.error('[Ouro] erro:', e);
      if (status) status.textContent = 'Erro: ' + e.message;
      if (detalheEl) detalheEl.textContent = 'Não foi possível obter a cotação.';
    } finally {
      btn.disabled = false;
    }
  }

  btn?.addEventListener('click', atualizar);
  await atualizar();
}
