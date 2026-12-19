// ============================================================
// dados.js — carrega e faz o parse do CSV de patrimônio
// ============================================================

const CSV_URL = './patrimonio_consolidado.csv';

export async function carregarDados() {
  const resp = await fetch(CSV_URL + '?t=' + Date.now(), { cache: 'no-store' });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const texto = await resp.text();
  return parseCSV(texto);
}

export function parseCSV(texto) {
  const linhas = texto.trim().split(/\r?\n/);
  const cabecalho = linhas[0].split(',').map(c => c.trim());
  const dados = linhas.slice(1).map(l => {
    const valores = [];
    let atual = '', dentroAspas = false;
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (ch === '"') { dentroAspas = !dentroAspas; continue; }
      if (ch === ',' && !dentroAspas) { valores.push(atual); atual = ''; continue; }
      atual += ch;
    }
    valores.push(atual);
    const obj = {};
    cabecalho.forEach((c, i) => obj[c] = (valores[i] ?? '').trim());
    return obj;
  });
  return { cabecalho, dados };
}
