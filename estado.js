// ============================================================
// estado.js — estado do alerta de DY, persistido no localStorage
// ============================================================

const CHAVE = 'dyAlerta';

function carregarEstadoDY() {
  try {
    const raw = localStorage.getItem(CHAVE);
    const obj = raw ? JSON.parse(raw) : {};
    return new Map(Object.entries(obj));
  } catch {
    return new Map();
  }
}

export function salvarEstadoDY(map) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(Object.fromEntries(map)));
  } catch {
    // se localStorage não estiver disponível, ignora
  }
}

// mapa carregado uma vez, ao importar o módulo
export const estadoDY = carregarEstadoDY();
