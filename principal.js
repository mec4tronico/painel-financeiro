// ============================================================
// principal.js — maestro: carrega dados e chama cada aba
// ============================================================

import { carregarDados } from './dados.js';

let estado = { cabecalho: [], dados: [] };

// ---------- Navegação entre abas ----------
document.querySelectorAll('#abas button').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#abas button').forEach(b => b.classList.remove('ativo'));
    btn.classList.add('ativo');
    document.querySelectorAll('.aba-conteudo').forEach(sec => sec.classList.remove('ativa'));
    const alvo = document.getElementById(btn.dataset.aba);
    if (alvo) alvo.classList.add('ativa');

    // Ouro e Inflação: busca os dados ao abrir a aba, se ainda não houver tabela
    if (['ouro', 'inflacao'].includes(btn.dataset.aba) && !alvo?.querySelector('.ouro-tabela')) {
      alvo?.querySelector('.btn-atualizar')?.click();
    }
  });
});

// ---------- Log ----------
const logBox = document.getElementById('logBox');
function log(msg, tipo = 'info') {
  if (!logBox) return;
  const span = document.createElement('div');
  span.className = tipo;
  span.textContent = msg;
  logBox.appendChild(span);
  logBox.scrollTop = logBox.scrollHeight;
}
function limparLog() { if (logBox) logBox.innerHTML = ''; }

// ---------- Carrega uma aba com proteção ----------
async function carregarAba(caminho) {
  try {
    return await import(caminho);
  } catch (e) {
    console.error(`Falha ao carregar módulo ${caminho}:`, e);
    return null;
  }
}

async function renderizarAbas() {
  const { cabecalho, dados } = estado;

  // Visão Geral
  const visao = await carregarAba('./aba_visao.js');
  if (visao?.renderizarVisaoGeral) {
    try { visao.renderizarVisaoGeral(dados); }
    catch (e) { console.error('[Visão Geral] erro:', e); }
  } else {
    const sec = document.getElementById('visao-geral');
    if (sec) sec.innerHTML = '<div class="erro-aba">Aba Visão Geral não pôde ser carregada.</div>';
  }

  // Ações
  const acoes = await carregarAba('./aba_acoes.js');
  if (acoes?.renderizarAbaAcoes) {
    try { await acoes.renderizarAbaAcoes(dados); }
    catch (e) { console.error('[Ações] erro:', e); }
  } else {
    const sec = document.getElementById('acoes');
    if (sec) sec.innerHTML = '<div class="erro-aba">Aba Ações não pôde ser carregada.</div>';
  }

  // FIIs
  const fiis = await carregarAba('./aba_fiis.js');
  if (fiis?.renderizarAbaFiis) {
    try { await fiis.renderizarAbaFiis(dados); }
    catch (e) { console.error('[FIIs] erro:', e); }
  } else {
    const sec = document.getElementById('fiis');
    if (sec) sec.innerHTML = '<div class="erro-aba">Aba FIIs não pôde ser carregada.</div>';
  }
  
  // Ouro
  const ouro = await carregarAba('./aba_ouro.js');
  if (ouro?.renderizarAbaOuro) {
    try { await ouro.renderizarAbaOuro(); }
    catch (e) { console.error('[Ouro] erro:', e); }
  } else {
    const sec = document.getElementById('ouro');
    if (sec) sec.innerHTML = '<div class="erro-aba">Aba Ouro não pôde ser carregada.</div>';
  }
  
  // Inflação
  const inflacao = await carregarAba('./aba_inflacao.js');
  if (inflacao?.renderizarAbaInflacao) {
    try { inflacao.renderizarAbaInflacao(); }
    catch (e) { console.error('[Inflação] erro:', e); }
  } else {
    const sec = document.getElementById('inflacao');
    if (sec) sec.innerHTML = '<div class="erro-aba">Aba Inflação não pôde ser carregada.</div>';
  }

  // Tabela de Patrimônio
  const tabela = await carregarAba('./aba_tabela.js');
  if (tabela?.renderizarTabelaPatrimonio) {
    try { tabela.renderizarTabelaPatrimonio(cabecalho, dados); }
    catch (e) { console.error('[Tabela] erro:', e); }
  } else {
    const wrap = document.getElementById('tabela-wrap');
    if (wrap) wrap.innerHTML = '<div class="erro-aba">Aba Tabela não pôde ser carregada.</div>';
  }
}

async function carregarERenderizar() {
  estado = await carregarDados();
  await renderizarAbas();
}

// ---------- Botão atualizar ----------
document.getElementById('btnAtualizar')?.addEventListener('click', async () => {
  const btn = document.getElementById('btnAtualizar');
  const status = document.getElementById('statusInline');
  btn.disabled = true;
  if (status) status.textContent = 'Atualizando...';
  limparLog();
  log('🔄 Iniciando atualização...', 'info');

  try {
    const mod = await import('./atualizar.js');
    await mod.atualizarScraping({ onProgress: (msg, tipo) => log(msg, tipo || 'info') });
    log('✅ Atualização concluída. Recarregando...', 'ok');
    await carregarERenderizar();
    if (status) status.textContent = 'Dados atualizados.';
    log('✅ Tabelas recarregadas.', 'ok');
  } catch (e) {
    console.error(e);
    if (status) status.textContent = 'Erro na atualização.';
    log('❌ Erro: ' + (e.message || e), 'erro');
  } finally {
    btn.disabled = false;
  }
});

// ---------- Inicialização ----------
carregarERenderizar().catch(e => {
  console.error('Erro ao carregar dados iniciais:', e);
  const sec = document.getElementById('visao-geral');
  if (sec) sec.innerHTML = `<div class="erro-aba">Erro ao carregar os dados: ${e.message}</div>`;
});
