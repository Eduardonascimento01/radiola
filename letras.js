// letras.js: busca a letra da música no LRCLib (grátis, sem chave) e acompanha o verso que está tocando.
// Letra "sincronizada" = cada verso vem com o tempo em que é cantado: [01:23.45] verso
(function (raiz) {
  'use strict';

  const BASE = 'https://lrclib.net/api/search';
  const guardadas = new Map();   // mesma música não busca duas vezes

  // Tira do título o que atrapalha a busca: "(Official Video)", "[Ao Vivo]", "feat. X", "01 - ", ".mp3"...
  function limparTitulo(t) {
    return String(t || '')
      .replace(/\.(mp3|m4a|ogg|opus|wav|flac)$/i, '')
      .replace(/^\s*\d{1,3}\s*[-._)]\s*/, '')
      .replace(/_/g, ' ')
      .replace(/\s*\[[^\]]*\]/g, '')
      .replace(/\s*\([^)]*\)/g, '')
      .replace(/\s+(feat\.?|ft\.?|featuring)\s.*$/i, '')
      .replace(/\s*-\s*topic\s*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // "[01:23.45] verso" -> [{ t: 83.45, texto: 'verso' }], em ordem de tempo
  function lerLrc(texto) {
    const linhas = [];
    for (const linha of String(texto || '').split(/\r?\n/)) {
      const marcas = [...linha.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
      if (!marcas.length) continue;
      const verso = linha.replace(/\[[^\]]*\]/g, '').trim();
      for (const m of marcas) {
        const fracao = m[3] ? Number('0.' + m[3]) : 0;
        linhas.push({ t: Number(m[1]) * 60 + Number(m[2]) + fracao, texto: verso });
      }
    }
    return linhas.sort((a, b) => a.t - b.t);
  }

  // Qual verso está tocando agora (-1 = antes do primeiro)
  function linhaAtual(linhas, segundos) {
    let achou = -1;
    for (let i = 0; i < linhas.length; i++) {
      if (linhas[i].t <= segundos) achou = i; else break;
    }
    return achou;
  }

  // Escolhe o melhor resultado: com sincronia e com a duração mais perto da música
  function escolher(resultados, duracao) {
    const lista = (Array.isArray(resultados) ? resultados : []).filter(r => r && !r.instrumental);
    const perto = (a, b) => duracao > 0 ? Math.abs((a.duration || 0) - duracao) - Math.abs((b.duration || 0) - duracao) : 0;
    const sinc = lista.filter(r => typeof r.syncedLyrics === 'string' && r.syncedLyrics.trim()).sort(perto);
    if (sinc.length) return sinc[0];
    return lista.find(r => typeof r.plainLyrics === 'string' && r.plainLyrics.trim()) || null;
  }

  // Busca na internet: { sincronizada: [linhas] } ou { simples: 'texto' } ou null (não achou)
  async function buscar(titulo, artista, duracao) {
    const nome = limparTitulo(titulo);
    if (!nome) return null;
    const chave = (nome + '|' + (artista || '')).toLowerCase();
    if (guardadas.has(chave)) return guardadas.get(chave);
    const params = new URLSearchParams({ track_name: nome });
    if (artista && !/desconhecid|^@/i.test(artista)) params.set('artist_name', artista);
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 10000);
    let r;
    try {
      r = await fetch(BASE + '?' + params.toString(), { signal: ctrl.signal });
    } finally { clearTimeout(t); }
    if (!r.ok) throw new Error('A busca de letras não respondeu agora.');
    const melhor = escolher(await r.json(), duracao);
    let res = null;
    if (melhor && melhor.syncedLyrics) {
      const linhas = lerLrc(melhor.syncedLyrics);
      if (linhas.length) res = { sincronizada: linhas };
    }
    if (!res && melhor && melhor.plainLyrics) res = { simples: melhor.plainLyrics.trim() };
    guardadas.set(chave, res);
    return res;
  }

  const api = { limparTitulo, lerLrc, linhaAtual, escolher, buscar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.Letras = api;
})(this);
