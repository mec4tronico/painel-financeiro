// ============================================================
// aba_ouro.js — aba Ouro: cotação do ouro hoje (BRL/g)
// Fonte: Worker de cotação (gold.augusto-gouveia2000.workers.dev)
// ============================================================

const API_OURO = 'https://gold.augusto-gouveia2000.workers.dev/';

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
