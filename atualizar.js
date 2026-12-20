// ============================================================
// atualizar.js
// ============================================================
// Responsabilidade:
// 1. Ler patrimonio_consolidado.csv
// 2. Fazer scraping de cada ativo (via scraping.js)
// 3. Atualizar as colunas mapeadas
// 4. Gravar o CSV atualizado no GitHub (via Worker de CSV)
// 5. Gravar o histórico do dia no historico.csv (via Worker de Fundamentos)
// ============================================================

import { buscarIndicadoresStatusInvest } from './scraping.js';
import { calcularColunasPatrimonio } from './calculos.js';
import { estadoDY, salvarEstadoDY } from './estado.js';

const ARQUIVO_CSV =
   "https://raw.githubusercontent.com/mec4tronico/painel-financeiro/main/patrimonio_consolidado.csv";

const ARQUIVO_HISTORICO =
  "https://raw.githubusercontent.com/mec4tronico/painel-financeiro/main/historico.csv";

const URL_WORKER_CSV =
  "https://financasonline-csv.augusto-gouveia2000.workers.dev/";

const URL_WORKER_FUNDAMENTOS =
  "https://painelfinanceiro-fundamento.augusto-gouveia2000.workers.dev/?arquivo=historico.csv";

// ============================================================
// MAPEAMENTO: chave do scraping.js → coluna do CSV
// ============================================================
const MAPEAMENTO = {
  "valorAtual":   "ValorAtual",
  "min52":        "Min52",
  "max52":        "Max52",
  "dy":           "DY",
  "valorizacao":  "Valorizacao"
};

// ============================================================
// UTILITÁRIOS CSV
// ============================================================
function separarLinhaCSV(linha) {
  const valores = [];
  let atual = "";
  let dentroAspas = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (c === '"') {
      if (dentroAspas && linha[i + 1] === '"') { atual += '"'; i++; }
      else dentroAspas = !dentroAspas;
    } else if (c === ',' && !dentroAspas) {
      valores.push(atual); atual = "";
    } else atual += c;
  }
  valores.push(atual);
  return valores;
}

function escaparCSV(valor) {
  if (valor === undefined || valor === null) return "";
  const s = String(valor);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function formatarDataAtualizacao() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function formatarDataISO() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;
}

// ============================================================
// LER CSV
// ============================================================
async function carregarPatrimonio() {
  const resp = await fetch(`${ARQUIVO_CSV}?t=${Date.now()}`, { cache: 'no-store' });
  if (!resp.ok) throw new Error(`Não foi possível carregar CSV (HTTP ${resp.status}).`);
  const texto = await resp.text();
  const linhas = texto.trim().split(/\r?\n/);
  const cabecalho = separarLinhaCSV(linhas[0]).map(v => v.trim());
  const dados = [];
  for (let i = 1; i < linhas.length; i++) {
    if (!linhas[i].trim()) continue;
    const valores = separarLinhaCSV(linhas[i]);
    while (valores.length < cabecalho.length) valores.push("");
    const reg = {};
    cabecalho.forEach((c, idx) => reg[c] = valores[idx] || "");
    dados.push(reg);
  }
  return { cabecalho, dados };
}

async function carregarHistorico() {
  const resp = await fetch(`${ARQUIVO_HISTORICO}?t=${Date.now()}`, { cache: 'no-store' });
  if (resp.status === 404) return { cabecalho: [], dados: [] };
  if (!resp.ok) throw new Error(`Não foi possível carregar historico.csv (HTTP ${resp.status}).`);
  const texto = await resp.text();
  const linhas = texto.trim().split(/\r?\n/);
  const cabecalho = separarLinhaCSV(linhas[0]).map(v => v.trim());
  const dados = [];
  for (let i = 1; i < linhas.length; i++) {
    if (!linhas[i].trim()) continue;
    const valores = separarLinhaCSV(linhas[i]);
    while (valores.length < cabecalho.length) valores.push("");
    const reg = {};
    cabecalho.forEach((c, idx) => reg[c] = valores[idx] || "");
    dados.push(reg);
  }
  return { cabecalho, dados };
}

// ============================================================
// GRAVAR CSV
// ============================================================
function gerarCSV(dados, cabecalho) {
  const linhas = [cabecalho.map(escaparCSV).join(',')];
  for (const reg of dados) {
    linhas.push(cabecalho.map(c => escaparCSV(reg[c] || "")).join(','));
  }
  return linhas.join('\n');
}

async function gravarNoWorker(dados, cabecalho) {
  const resp = await fetch(URL_WORKER_CSV, {
    method: "POST",
    headers: { "Content-Type": "text/csv; charset=UTF-8" },
    body: gerarCSV(dados, cabecalho)
  });
  let json;
  try { json = await resp.json(); } catch { throw new Error(`Worker de CSV: resposta inválida (HTTP ${resp.status})`); }
  if (!resp.ok || !json.sucesso) throw new Error(json.erro || `Worker de CSV: HTTP ${resp.status}`);
  return json;
}

async function gravarHistoricoNoWorker(dados, cabecalho) {
  const resp = await fetch(URL_WORKER_FUNDAMENTOS, {
    method: "POST",
    headers: { "Content-Type": "text/csv; charset=UTF-8" },
    body: gerarCSV(dados, cabecalho)
  });
  let json;
  try { json = await resp.json(); } catch { throw new Error(`Worker de Fundamentos: resposta inválida (HTTP ${resp.status})`); }
  if (!resp.ok || !json.sucesso) throw new Error(json.erro || `Worker de Fundamentos: HTTP ${resp.status}`);
  return json;
}

// ============================================================
// VALIDAR RESULTADO DO SCRAPING
// ============================================================
function dadosValidos(dados) {
  if (!dados) return false;
  const campos = ["valorAtual", "min52", "max52", "dy", "valorizacao"];
  for (const c of campos) {
    const v = dados[c];
    if (v !== undefined && v !== null && !(typeof v === "string" && (v.trim() === "" || v.trim().toUpperCase() === "ERRO"))) {
      return true;
    }
  }
  return false;
}

// ============================================================
// HISTÓRICO — grava uma linha por dia, lendo pelo nome das colunas
// ============================================================
async function gravarHistorico({ dadosPatrimonio, onProgress = () => {} } = {}) {
  try {
    onProgress("Verificando histórico...");
    const { cabecalho, dados } = await carregarHistorico();

    // Se o arquivo não existe ou está vazio, não dá pra gravar (precisa do header)
    if (!cabecalho.length) {
      onProgress("⚠️ historico.csv não encontrado ou vazio. Pulando gravação do histórico.", "erro");
      return;
    }

    const dataHoje = formatarDataISO();

    // Já existe linha com a data de hoje? → ignora (1 gravação por dia)
    if (dados.some(reg => (reg.Data || '').trim() === dataHoje)) {
      onProgress(`Histórico de ${dataHoje} já registrado. Ignorando.`, "ok");
      return;
    }

    // Mapa ativo → ValorAtual (do patrimonio atualizado)
    const mapaValores = {};
    for (const reg of (dadosPatrimonio || [])) {
      mapaValores[reg.Ativo] = reg.ValorAtual;
    }

    // Monta linha nova usando o header do historico.csv como referência
    // (lê pelo nome da coluna, não por posição)
    const novaLinha = {};
    for (const col of cabecalho) {
      if (col === 'Data') {
        novaLinha[col] = dataHoje;
      } else {
        novaLinha[col] = mapaValores[col] !== undefined ? mapaValores[col] : '';
      }
    }

    const dadosAtualizados = [...dados, novaLinha];
    onProgress(`Gravando histórico de ${dataHoje} (${dadosAtualizados.length} linhas)...`);

    const resp = await gravarHistoricoNoWorker(dadosAtualizados, cabecalho);
    onProgress(`Histórico gravado. Commit: ${resp.commit || '(sem commit)'}`, "ok");
  } catch (e) {
    onProgress(`⚠️ Falha ao gravar histórico: ${e.message}`, "erro");
  }
}

// ============================================================
// FUNÇÃO PRINCIPAL
// ============================================================
async function atualizarScraping({ onProgress = () => {} } = {}) {
  onProgress("Carregando patrimonio_consolidado.csv...");
  const { cabecalho, dados } = await carregarPatrimonio();

  if (dados.length === 0) throw new Error("CSV vazio.");

  const total = dados.length;
  let atualizados = 0, erros = 0;

  onProgress(`Total de ativos: ${total}`);
  onProgress(`Colunas: ${cabecalho.join(', ')}`);

  const colunasViaveis = {};
  for (const [titulo, coluna] of Object.entries(MAPEAMENTO)) {
    if (cabecalho.includes(coluna)) colunasViaveis[coluna] = titulo;
  }
  onProgress(`Colunas que serão atualizadas: ${Object.keys(colunasViaveis).join(', ') || '(nenhuma)'}`);

  for (let i = 0; i < total; i++) {
    const reg = dados[i];
    const ticker = reg.Ativo;
    onProgress(`\nProcessando ${i+1}/${total}: ${ticker} (${reg.Tipo})`);

    try {
      const res = await buscarIndicadoresStatusInvest(reg.Ativo, reg.Tipo);
      if (!dadosValidos(res)) {
        erros++;
        onProgress(`  ⚠️ Nenhum indicador encontrado. Mantendo dados anteriores.`, "erro");
        continue;
      }
      reg.DataAtualizacao = formatarDataAtualizacao();

      let encontrados = 0;
      for (const [titulo, valor] of Object.entries(res)) {
        if (["ticker", "diagnostico", "erroDiagnostico", "etapaFalha"].includes(titulo)) continue;
        const col = MAPEAMENTO[titulo];
        if (!col || !cabecalho.includes(col)) continue;

        if (col === 'DY') {
          const dyNovo = parseFloat(String(valor).replace(',', '.'));
          if (!isFinite(dyNovo) || dyNovo <= 0) {
            estadoDY.set(reg.Ativo, 'alerta');
            continue;
          }
          reg.DY = valor;
          estadoDY.set(reg.Ativo, 'ok');
          encontrados++;
          continue;
        }

        if (valor && valor !== "ERRO" && valor !== "VAZIO") {
          reg[col] = valor;
          encontrados++;
        }
      }

      atualizados++;
      onProgress(`  ✅ OK (${encontrados} indicadores atualizados)`, "ok");
    } catch (e) {
      erros++;
      onProgress(`  ❌ ERRO: ${e.message}`, "erro");
    }
  }

  onProgress(`\nScraping concluído: ${atualizados} OK, ${erros} erros`, erros ? "erro" : "ok");

  salvarEstadoDY(estadoDY);

  let dadosParaGravar = dados;
  try {
    onProgress("Calculando indicadores...");
    dadosParaGravar = calcularColunasPatrimonio(dados);
  } catch (e) {
    onProgress(`⚠️ Falha no cálculo (${e.message}). Gravando CSV sem cálculos.`, "erro");
  }

  onProgress("Gravando CSV no GitHub...");
  const respGrav = await gravarNoWorker(dadosParaGravar, cabecalho);
  onProgress(`CSV gravado. Commit: ${respGrav.commit || '(sem commit)'}`, "ok");

  // Histórico: grava depois do CSV principal (1x por dia)
  await gravarHistorico({ dadosPatrimonio: dadosParaGravar, onProgress });

  return { total, atualizados, erros, commit: respGrav.commit || null };
}

export { atualizarScraping };
