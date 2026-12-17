// app.js: a tela do Radiola (etapa 1, 2, 3 e 4).
// As contas ficam no nucleo.js e a gaveta das músicas no banco.js.
(function () {
  'use strict';

  const N = window.Nucleo, B = window.Banco, X = window.Extras;
  const $ = id => document.getElementById(id);
  const ler = (k, padrao) => { try { const v = localStorage.getItem('radiola:' + k); return v === null ? padrao : JSON.parse(v); } catch { return padrao; } };
  const gravar = (k, v) => { try { localStorage.setItem('radiola:' + k, JSON.stringify(v)); } catch { } };

  // ---------- estado ----------
  let timerSegundos = 0;
  let timerInterval = null;
  let timerFimMusica = false;
  let volumeAntesDoTimer = 1;
  let timerDiminuindo = false;
  let volumeAntesDoMudo = 1;
  let mudo = false;
  // etapa 10: letras, velocidade e transição suave
  let letraLigada = ler('letra', false) === true;
  let velocidade = [0.75, 1, 1.25, 1.5].includes(ler('velocidade', 1)) ? ler('velocidade', 1) : 1;
  let transicaoLigada = ler('transicao', true) !== false;
  let vindoDoFim = false;        // a música anterior acabou sozinha (a próxima entra subindo o volume)
  const baixando = new Set();   // ids sendo baixados agora (não baixa a mesma duas vezes)
  let subidaVolume = 0;          // número do relógio (setInterval) da subida do volume (0 = nenhuma)
  let inicioSubida = 0;
  // musicas = a fila na ordem que aparece na tela
  // ordem   = a ordem de tocar (igual à da tela, ou embaralhada no aleatório)
  // pos     = em que lugar da "ordem" estamos
  let musicas = [];
  let ordem = [];
  let pos = -1;
  let repetir = ler('repetir', 'nao');     // 'nao' | 'todas' | 'uma'
  let aleatorio = ler('aleatorio', false);
  let estacao = ler('estacao', 'arquivos');   // 'arquivos' | 'audius' | 'archive' | 'radio' | 'links'
  if (estacao === 'youtube' || estacao === 'spotify') estacao = 'links';
  let aba = ler('aba', 'fila');         // 'fila' | 'estacao' | 'colecao'
  let radio = null;
  let urlTocando = null;
  const capas = new Map();                  // id -> endereço temporário da imagem da capa

  const audio = new Audio();
  audio.preload = 'metadata';
  audio.volume = ler('volume', 1);

  const atual = () => (pos >= 0 && pos < ordem.length ? musicas[ordem[pos]] : null);
  const aviso = texto => { $('aviso').textContent = texto || ''; };

  // As abas grudam logo ABAIXO do player compacto (celular). Em vez de chutar a altura do player
  // (muda com o tamanho da letra e do aparelho), medimos a altura de verdade sempre que ela mudar.
  if ('ResizeObserver' in window) {
    new ResizeObserver(([e]) => {
      const alt = Math.ceil(e.target.getBoundingClientRect().height);
      document.documentElement.style.setProperty('--altura-player', alt + 'px');
    }).observe(document.querySelector('.toca'));
  }

  function mostrarAba(nome) {
    aba = nome === 'estacao' ? 'estacao' : nome === 'colecao' ? 'colecao' : 'fila';
    gravar('aba', aba);
    ['fila', 'estacao', 'colecao'].forEach(k => {
      const ativo = k === aba;
      const btn = $(`abaBotao${k.charAt(0).toUpperCase() + k.slice(1)}`);
      const cnt = $(`aba${k.charAt(0).toUpperCase() + k.slice(1)}`);
      if (btn) {
        btn.classList.toggle('ativa', ativo);
        btn.setAttribute('aria-selected', String(ativo));
      }
      if (cnt) cnt.hidden = !ativo;
    });
    const abasEl = document.querySelector('.abas');
    if (abasEl) abasEl.scrollIntoView({ block: 'nearest' });
  }
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.aba[data-aba]').forEach(b => {
      b.onclick = () => mostrarAba(b.dataset.aba);
    });
  });

  // A capinha quadrada da lista: a imagem da capa, ou a 1ª letra do título
  function preencherCapa(el, m) {
    const url = urlDaCapa(m, true);
    if (url) {
      const img = document.createElement('img');
      img.src = url; img.alt = ''; img.loading = 'lazy';
      img.onerror = () => { img.remove(); el.textContent = (m.titulo || '?').trim().charAt(0).toUpperCase(); };
      el.append(img);
    } else el.textContent = (m.titulo || '?').trim().charAt(0).toUpperCase();
  }

  function urlDaCapa(m, pequena) {
    if (m && m.capaUrl) return (pequena && m.capaPequena) || m.capaUrl;   // Audius / Rádio: a capa vem da internet
    if (!m || !m.capa) return null;
    if (!capas.has(m.id)) capas.set(m.id, URL.createObjectURL(m.capa));
    return capas.get(m.id);
  }

  // ---------- desenhar ----------
  function desenharFila() {
    const lista = $('lista');
    lista.textContent = '';
    const tocandoId = atual() && atual().id;
    musicas.forEach((m, i) => {
      const li = document.createElement('li');
      li.className = 'faixa' + (m.id === tocandoId ? ' atual' : '');

      const capa = document.createElement('button');
      capa.type = 'button';
      capa.className = 'faixa-capa';
      capa.setAttribute('aria-label', 'Tocar ' + m.titulo);
      preencherCapa(capa, m);
      capa.onclick = () => tocarDaTela(i);

      // textContent (e não innerHTML): o nome do arquivo nunca vira código na página
      const texto = document.createElement('button');
      texto.type = 'button';
      texto.className = 'faixa-texto';
      const t = document.createElement('strong'); t.textContent = m.titulo;
      const a = document.createElement('span');
      a.textContent = (m.artista || 'Artista desconhecido') + (m.fonte === 'audius' ? ' · Audius' : m.fonte === 'archive' ? ' · Archive' : '') + (m.blob && (m.fonte === 'audius' || m.fonte === 'archive') ? ' · baixada' : '');
      texto.append(t, a);
      texto.onclick = () => tocarDaTela(i);

      const tempo = document.createElement('span');
      tempo.className = 'faixa-tempo';
      tempo.textContent = m.duracao ? N.formatarTempo(m.duracao) : '';

      const tirar = document.createElement('button');
      tirar.type = 'button';
      tirar.className = 'botao-icone faixa-tirar';
      tirar.title = 'Tirar da fila';
      tirar.setAttribute('aria-label', 'Tirar ' + m.titulo + ' da fila');
      tirar.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
      tirar.onclick = () => tirarDaFila(i);

      li.append(capa, texto, tempo, tirar);
      lista.append(li);
    });
    $('vazio').hidden = musicas.length > 0;
    $('contagem').textContent = musicas.length ? `(${musicas.length})` : '';
  }

  // a capa do disco fica SEM crossOrigin: imagem de site sem permissão (CORS), como logo de rádio,
  // deixaria de aparecer. Para ler a cor, usamos uma CÓPIA da imagem (atualizarCorCapa).
  const capaEl = $('capa');
  capaEl.onload = atualizarCorCapa;

  function desenharTocando() {
    if (radio) {
      $('titulo').textContent = radio.nome;
      $('artista').textContent = 'Rádio ao vivo' + (radio.generos.length ? ' · ' + radio.generos.join(', ') : '');
      const url = radio.capaUrl;
      $('capa').hidden = !url;
      $('capa').onerror = () => { $('capa').hidden = true; atualizarCorCapa(); };
      if (url) $('capa').src = url; else $('capa').removeAttribute('src');
      document.title = `${radio.nome} · Radiola`;
      marcarAtual();
      contarAoCelularRadio(radio);
      if (typeof desenharAcoes === 'function') desenharAcoes();
      desenharBotoes();
      atualizarCorCapa();
      return;
    }
    const m = atual();
    $('titulo').textContent = m ? m.titulo : 'Nenhuma música tocando';
    $('artista').textContent = m ? (m.artista || 'Artista desconhecido') + (m.album ? ' · ' + m.album : '')
      : 'Adicione músicas do aparelho ou busque no Audius e no Archive';
    const url = urlDaCapa(m);
    $('capa').hidden = !url;
    // capa da internet que não carregou (sem rede, imagem apagada): esconde em vez de mostrar "imagem quebrada"
    $('capa').onerror = () => { $('capa').hidden = true; atualizarCorCapa(); };
    if (url) $('capa').src = url; else $('capa').removeAttribute('src');
    document.title = m ? `${m.titulo} · Radiola` : 'Radiola';
    marcarAtual();
    contarAoCelular(m, url);
    if (typeof desenharAcoes === 'function') desenharAcoes();
    desenharBotoes();
    atualizarCorCapa();
  }

  function marcarAtual() {
    const id = atual() && atual().id;
    [...$('lista').children].forEach((li, i) => li.classList.toggle('atual', musicas[i] && musicas[i].id === id));
  }

  function desenharBotoes() {
    $('aleatorio').disabled = !!radio;
    $('repetir').disabled = !!radio;
    $('aleatorio').setAttribute('aria-pressed', String(aleatorio));
    const r = $('repetir');
    r.dataset.modo = repetir;
    r.classList.toggle('ligado', repetir !== 'nao');
    const nomes = { nao: 'desligado', todas: 'a fila toda', uma: 'esta música' };
    r.setAttribute('aria-label', 'Repetir: ' + nomes[repetir]);
    r.title = 'Repetir: ' + nomes[repetir];
  }

  const encher = el => { const max = +el.max || 0; el.style.setProperty('--cheio', (max ? (el.value / max) * 100 : 0) + '%'); };

  function desenharTempo() {
    const p = $('progresso');
    if (radio) {
      p.max = 0; p.value = 0; p.disabled = true;
      encher(p);
      $('tempoAtual').innerHTML = '<span class="ao-vivo"><span class="bolinha-aovivo" aria-hidden="true"></span>AO VIVO</span>';
      $('tempoTotal').textContent = '';
      return;
    }
    p.disabled = false;
    // enquanto o navegador não sabe a duração (música da internet ainda carregando), usa a que já guardamos
    const dur = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : ((atual() && atual().duracao) || 0);
    if (!arrastando) { p.max = dur; p.value = audio.currentTime || 0; }
    encher(p);
    $('tempoAtual').textContent = N.formatarTempo(arrastando ? +p.value : audio.currentTime);
    $('tempoTotal').textContent = N.formatarTempo(dur);
  }

  // ---------- tela de bloqueio do celular e teclas de mídia (Media Session) ----------
  function contarAoCelular(m, urlCapa) {
    if (!('mediaSession' in navigator)) return;
    if (!m) { navigator.mediaSession.metadata = null; return; }
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: m.titulo, artist: m.artista || '', album: m.album || 'Radiola',
        artwork: urlCapa ? [{ src: urlCapa, sizes: m.capaUrl ? '480x480' : '512x512', type: (m.capa && m.capa.type) || 'image/jpeg' }]
          : [{ src: 'icone-512.png', sizes: '512x512', type: 'image/png' }],
      });
    } catch { }
  }

  function contarAoCelularRadio(r) {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: r.nome, artist: 'Rádio ao vivo', album: r.pais || 'Radiola',
        artwork: r.capaUrl ? [{ src: r.capaUrl, sizes: '480x480', type: 'image/jpeg' }]
          : [{ src: 'icone-512.png', sizes: '512x512', type: 'image/png' }],
      });
    } catch { }
  }

  // iPhone (Safari 16.4+): avisa que isto é um player de música, para o som seguir com a tela bloqueada
  // e não parar quando o botão do silencioso estiver ligado. Dica revisada do DeepSeek (2026-12-17).
  try { if ('audioSession' in navigator) navigator.audioSession.type = 'playback'; } catch { }
  if ('mediaSession' in navigator) {
    const acao = (nome, fn) => { try { navigator.mediaSession.setActionHandler(nome, fn); } catch { } };
    acao('play', () => tocarOuPausar(true));
    acao('pause', () => audio.pause());
    acao('previoustrack', anterior);
    acao('nexttrack', () => proxima(true));
    acao('seekto', e => { if (e.seekTime != null) audio.currentTime = e.seekTime; });
    acao('seekbackward', () => { audio.currentTime = Math.max(0, audio.currentTime - 10); });
    acao('seekforward', () => { audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 10); });
  }

  // ---------- tocar ----------
  // Põe a música do lugar "p" da ordem no aparelho. tocarJa=false só deixa pronta.
  function carregar(p, tocarJa = true, comecarEm = 0) {
    radio = null;
    if (p < 0 || p >= ordem.length) return;
    pos = p;
    const m = atual();
    if (urlTocando) URL.revokeObjectURL(urlTocando);   // devolve a memória da música anterior
    urlTocando = null;
    // MP3 do aparelho: um endereço temporário para o arquivo; Audius: o endereço da música na internet
    if (m.blob) { urlTocando = URL.createObjectURL(m.blob); audio.src = urlTocando; }
    else if (m.fonte === 'audius') audio.src = Audius.enderecoDoSom(m.trackId);
    else if (m.fonte === 'archive') audio.src = Archive.enderecoDoSom(m);
    else if (m.fonte === 'url' && /^https:\/\//.test(m.url)) audio.src = m.url;
    aplicarVelocidade();          // trocar o src volta a velocidade para 1
    entrarVolume(vindoDoFim);
    vindoDoFim = false;
    if (letraLigada) carregarLetra();
    if (comecarEm > 0) audio.addEventListener('loadedmetadata', () => { audio.currentTime = comecarEm; }, { once: true });
    gravar('atual', m.id);
    gravar('tempo', comecarEm);
    desenharTocando();
    if (tocarJa) audio.play().catch(() => { });
  }

  // Clicou numa música da lista (lugar i na tela)
  function tocarDaTela(i) {
    const p = ordem.indexOf(i);
    if (p === pos && audio.src && !radio) { tocarOuPausar(); return; }
    carregar(p);
  }

  function tocarOuPausar(forcarTocar) {
    if (radio) {
      if (audio.paused || forcarTocar) audio.play().catch(() => {});
      else audio.pause();
      return;
    }
    if (!musicas.length) {
      if (estacao === 'audius') $('buscaAudius').focus(); else if (estacao === 'archive') $('buscaArchive').focus(); else if (estacao === 'radio') $('buscaRadio').focus(); else $('arquivos').click();
      return;
    }
    if (!audio.src) { carregar(pos >= 0 ? pos : 0); return; }
    if (audio.paused || forcarTocar) audio.play().catch(() => { });
    else audio.pause();
  }

  function proxima(manual) {
    if (radio) return;
    const p = N.avancar(pos, ordem.length, repetir, manual);
    if (p < 0) {            // acabou a fila: volta para o começo, parado
      audio.pause();
      if (ordem.length) carregar(0, false);
      return;
    }
    if (p === pos && !manual) { audio.currentTime = 0; entrarVolume(true); audio.play().catch(() => { }); return; }
    carregar(p);
  }

  function anterior() {
    if (radio) return;
    // igual aos aparelhos de som: com mais de 3 s tocados, "anterior" volta ao começo da música
    if (audio.currentTime > 3) { audio.currentTime = 0; return; }
    carregar(N.voltar(pos, ordem.length, repetir), !audio.paused || !audio.src);
  }

  function montarOrdem() {
    const tocando = pos >= 0 ? ordem[pos] : -1;
    ordem = aleatorio ? N.embaralhar(musicas.length, tocando) : musicas.map((_, i) => i);
    pos = tocando >= 0 ? ordem.indexOf(tocando) : -1;
  }

  // ---------- fila: adicionar e tirar ----------
  const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  // Lê só o começo do arquivo (a etiqueta ID3), sem carregar a música inteira
  async function lerEtiqueta(arquivo) {
    try {
      const cab = new Uint8Array(await arquivo.slice(0, 10).arrayBuffer());
      const tam = N.tamanhoID3(cab);
      if (!tam) return null;
      return N.lerID3(new Uint8Array(await arquivo.slice(0, Math.min(tam, 8 * 1024 * 1024)).arrayBuffer()));
    } catch { return null; }
  }

  // Duração: o navegador abre o arquivo "de leve" (só os dados) e conta
  function lerDuracao(arquivo) {
    return new Promise(ok => {
      const a = new Audio();
      const url = URL.createObjectURL(arquivo);
      const fim = d => { URL.revokeObjectURL(url); a.removeAttribute('src'); ok(d); };
      const tempo = setTimeout(() => fim(0), 8000);
      a.preload = 'metadata';
      a.onloadedmetadata = () => { clearTimeout(tempo); fim(isFinite(a.duration) ? a.duration : 0); };
      a.onerror = () => { clearTimeout(tempo); fim(-1); };   // -1 = este navegador não toca esse formato
      a.src = url;
    });
  }

  async function adicionar(lista) {
    const arquivos = [...lista].filter(f => N.ehAudio(f.name, f.type));
    const pulados = lista.length - arquivos.length;
    if (!arquivos.length) { aviso(pulados ? 'Nenhum desses arquivos é de música.' : ''); return; }
    B.pedirParaGuardar();
    let feitos = 0, naoToca = 0;
    for (const f of arquivos) {
      aviso(`Adicionando ${feitos + 1} de ${arquivos.length}: ${f.name}`);
      const [tag, duracao] = await Promise.all([lerEtiqueta(f), lerDuracao(f)]);
      if (duracao < 0) { naoToca++; feitos++; continue; }
      const doNome = N.lerNome(f.name);
      const m = {
        id: novoId(),
        nome: f.name,
        titulo: (tag && tag.titulo) || doNome.titulo,
        artista: (tag && tag.artista) || doNome.artista,
        album: (tag && tag.album) || '',
        duracao,
        blob: f,
        capa: tag && tag.capa ? new Blob([tag.capa.dados], { type: tag.capa.tipo }) : null,
        criado: Date.now(),
      };
      try { await B.salvar(m); }
      catch (e) {
        aviso('O navegador não deixou guardar mais músicas (espaço cheio?). Parei em ' + f.name + '.');
        break;
      }
      musicas.push(m);
      biblioteca.set(m.id, m);
      ordem.push(musicas.length - 1);
      feitos++;
      desenharFila();
    }
    guardarFila();
    desenharColecao();
    const partes = [`Pronto: ${feitos - naoToca} música(s) na fila.`];
    if (naoToca) partes.push(`${naoToca} em formato que este navegador não toca.`);
    if (pulados) partes.push(`${pulados} arquivo(s) não eram de música.`);
    aviso(partes.join(' '));
    if (pos < 0 && musicas.length) carregar(0, false);
  }

  // Tirar da fila NÃO apaga a música do aparelho: ela continua em "Todas as músicas".
  // (quem apaga de verdade é o X da lista "Todas as músicas", na coleção)
  function tirarDaFila(i, calado) {
    const m = musicas[i];
    const eraAtual = atual() && atual().id === m.id;
    const tocava = eraAtual && !audio.paused;
    if (eraAtual) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
    const lugarNaOrdem = ordem.indexOf(i);
    musicas.splice(i, 1);
    ordem = ordem.filter(x => x !== i).map(x => (x > i ? x - 1 : x));
    if (lugarNaOrdem < pos) pos--;
    guardarFila();
    desenharFila();
    if (eraAtual) {
      if (!ordem.length) { pos = -1; desenharTocando(); desenharTempo(); }
      else carregar(Math.min(pos, ordem.length - 1), tocava);
    }
    if (!calado) aviso(`"${m.titulo}" saiu da fila (continua em "Todas as músicas").`);
  }

  const guardarFila = () => gravar('fila', musicas.map(m => m.id));

  // ---------- botões ----------
  $('tocar').onclick = () => tocarOuPausar();
  $('proxima').onclick = () => proxima(true);
  $('anterior').onclick = anterior;
  $('aleatorio').onclick = () => { aleatorio = !aleatorio; gravar('aleatorio', aleatorio); montarOrdem(); desenharBotoes(); };
  $('repetir').onclick = () => {
    repetir = { nao: 'todas', todas: 'uma', uma: 'nao' }[repetir];
    gravar('repetir', repetir); desenharBotoes();
  };
  $('arquivos').onchange = e => { adicionar(e.target.files); e.target.value = ''; };
  // Pasta inteira: o navegador entrega todos os arquivos (também das subpastas).
  // Ordem pelo caminho, para o álbum tocar na ordem das faixas (01, 02, 03...).
  $('pasta').onchange = e => {
    const lista = [...e.target.files].sort((a, b) =>
      (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name, 'pt-BR', { numeric: true }));
    adicionar(lista);
    e.target.value = '';
  };
  // Navegador que não sabe escolher pasta: esconde o botão
  if (!('webkitdirectory' in $('pasta'))) $('botaoPasta').hidden = true;

  // barra da música: enquanto arrasta, só mostra o tempo; ao soltar, pula
  let arrastando = false;
  const prog = $('progresso');
  prog.addEventListener('input', () => { if (radio) return; arrastando = true; desenharTempo(); });
  prog.addEventListener('change', () => { if (radio) return; audio.currentTime = +prog.value; arrastando = false; desenharTempo(); });

  const vol = $('volume');
  vol.value = audio.volume; encher(vol);
  vol.addEventListener('input', () => { pararSubida(); mudo = false; audio.volume = +vol.value; encher(vol); gravar('volume', audio.volume); });

  // tema: automático (segue o aparelho) -> claro -> escuro
  $('tema').onclick = () => {
    const raiz = document.documentElement;
    const prox = { '': 'claro', claro: 'escuro', escuro: '' }[raiz.dataset.tema || ''];
    if (prox) raiz.dataset.tema = prox; else delete raiz.dataset.tema;
    try { if (!prox) localStorage.removeItem('radiola:tema'); else localStorage.setItem('radiola:tema', prox); } catch { }
    atualizarCorCapa();
    aviso({ '': 'Tema automático (igual ao do aparelho).', claro: 'Tema claro.', escuro: 'Tema escuro.' }[prox]);
    atualizarCorCapa();   // a cor da capa precisa de outro contraste no tema novo
  };

  // ---------- Cores pela capa ----------
  // Cor de destaque tirada da capa. Lê os pixels de uma CÓPIA da imagem pedida com permissão (crossOrigin):
  // se o site da imagem não deixar, só a cor fica a âmbar de sempre (a capa continua aparecendo).
  let pedidoCor = 0;
  function atualizarCorCapa() {
    const img = $('capa');
    const raizEl = document.documentElement;
    const limpar = () => { raizEl.style.removeProperty('--ambar'); raizEl.style.removeProperty('--ambar-luz'); };
    if (radio || !img.getAttribute('src') || img.hidden) { limpar(); return; }
    const meu = ++pedidoCor;   // trocou de música antes da cópia carregar? a resposta velha é ignorada
    const copia = new Image();
    copia.crossOrigin = 'anonymous';
    copia.onerror = () => { if (meu === pedidoCor) limpar(); };
    copia.onload = () => {
      if (meu !== pedidoCor) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 24; canvas.height = 24;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(copia, 0, 0, 24, 24);
        const cor = X.corDaCapa(ctx.getImageData(0, 0, 24, 24).data);
        if (!cor) { limpar(); return; }
        const escuro = raizEl.dataset.tema === 'escuro' || (raizEl.dataset.tema !== 'claro' && window.matchMedia('(prefers-color-scheme: dark)').matches);
        const c = X.ajustarContraste(cor, escuro);
        raizEl.style.setProperty('--ambar', `rgb(${c.r}, ${c.g}, ${c.b})`);
        const luz = v => Math.min(255, Math.round(v + (255 - v) * 0.3));
        raizEl.style.setProperty('--ambar-luz', `rgb(${luz(c.r)}, ${luz(c.g)}, ${luz(c.b)})`);
      } catch { limpar(); }
    };
    copia.src = img.src;
  }

  // ---------- Timer para desligar ----------
  function atualizarBotaoTimer() {
    const btn = $('timer');
    const ativo = timerSegundos > 0 || timerFimMusica;
    btn.setAttribute('aria-pressed', String(ativo));
    btn.querySelector('span').textContent = timerFimMusica ? 'Timer (Fim)' : (timerSegundos > 0 ? 'Timer ' + X.formatarTimer(timerSegundos) : 'Timer');
  }

  function iniciarTimerInterval() {
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = setInterval(() => {
      if (timerSegundos > 0) {
        timerSegundos--;
        if (timerSegundos <= 10 && !timerDiminuindo) {
          timerDiminuindo = true;
          volumeAntesDoTimer = audio.volume;
        }
        if (timerDiminuindo) {
          audio.volume = Math.max(0, volumeAntesDoTimer * (timerSegundos / 10));
        }
        if (timerSegundos === 0) {
          audio.pause();
          audio.volume = volumeAntesDoTimer;
          timerDiminuindo = false;
          clearInterval(timerInterval);
          timerInterval = null;
        }
        atualizarBotaoTimer();
      }
    }, 1000);
  }

  $('timer').onclick = () => {
    $('timerFimMusica').disabled = !!radio;
    $('dialogoTimer').showModal();
  };
  $('fecharDialogoTimer').onclick = () => $('dialogoTimer').close();
  $('dialogoTimer').addEventListener('click', e => { if (e.target === $('dialogoTimer')) $('dialogoTimer').close(); });

  document.querySelectorAll('#listaTimer button[data-min]').forEach(b => {
    b.onclick = () => {
      const min = +b.dataset.min;
      timerSegundos = min * 60;
      timerFimMusica = false;
      timerDiminuindo = false;
      iniciarTimerInterval();
      $('dialogoTimer').close();
      atualizarBotaoTimer();
      aviso(`Timer ajustado para ${min} minuto(s).`);
    };
  });

  $('timerFimMusica').onclick = () => {
    if (radio) return;
    timerFimMusica = true;
    timerSegundos = 0;
    if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
    $('dialogoTimer').close();
    atualizarBotaoTimer();
    aviso('Timer ajustado para o fim desta música.');
  };

  $('timerDesligar').onclick = () => {
    timerSegundos = 0;
    timerFimMusica = false;
    if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
    if (timerDiminuindo) {
      audio.volume = volumeAntesDoTimer;
      timerDiminuindo = false;
    }
    $('dialogoTimer').close();
    atualizarBotaoTimer();
    aviso('Timer desligado.');
  };

  // ---------- Atalhos de teclado ----------
  $('abrirAtalhos').onclick = () => $('dialogoAtalhos').showModal();
  if ($('botaoAtalhosPc')) $('botaoAtalhosPc').onclick = () => $('dialogoAtalhos').showModal();
  $('fecharDialogoAtalhos').onclick = () => $('dialogoAtalhos').close();
  $('dialogoAtalhos').addEventListener('click', e => { if (e.target === $('dialogoAtalhos')) $('dialogoAtalhos').close(); });

  // ---------- o "aparelho" avisa o que está acontecendo ----------
  let ultimoGravado = 0;
  audio.addEventListener('timeupdate', () => {
    if (radio) return;
    desenharTempo();
    if (Date.now() - ultimoGravado > 4000) { ultimoGravado = Date.now(); gravar('tempo', audio.currentTime); }
  });
  audio.addEventListener('loadedmetadata', () => { if (!radio) desenharTempo(); });
  audio.addEventListener('play', () => {
    document.body.classList.add('tocando');
    $('tocar').setAttribute('aria-label', 'Pausar');
    if (itemVitrineAtual) {
      itemVitrineAtual = null;
      $('playerVitrine').textContent = '';
      desenharVitrine();
    }
  });
  audio.addEventListener('pause', () => { document.body.classList.remove('tocando'); $('tocar').setAttribute('aria-label', 'Tocar'); if (!radio) gravar('tempo', audio.currentTime); });
  audio.addEventListener('ended', () => {
    if (radio) return;
    if (timerFimMusica) {
      audio.pause();
      timerFimMusica = false;
      atualizarBotaoTimer();
      aviso('Timer: fim da música. Player pausado.');
      return;
    }
    vindoDoFim = true;
    proxima(false);
    vindoDoFim = false;
  });
  audio.addEventListener('error', () => {
    if (!audio.getAttribute('src')) return;
    if (radio) {
      aviso(`A rádio ${radio.nome} não respondeu agora. Tente outra.`);
      return;
    }
    const m = atual();
    aviso(`Não consegui tocar "${m ? m.titulo : 'esta música'}". Pulei para a próxima.`);
    if (ordem.length > 1) setTimeout(() => proxima(true), 800);
  });

  // ---------- Baixar (Audius e Archive) para ouvir sem internet ----------
  // A música baixada ganha o arquivo (blob) e é guardada no aparelho, como as MP3 suas.
  // O "carregar" já toca o blob primeiro, então ela passa a tocar sem internet.
  const podeBaixar = m => !!m && !m.blob && (m.fonte === 'audius' || m.fonte === 'archive');
  function desenharBotaoBaixar() {
    const m = atual(), b = $('botaoBaixar');
    const internet = !!m && !radio && (m.fonte === 'audius' || m.fonte === 'archive');
    b.hidden = !internet;
    if (!internet) return;
    const feita = !!m.blob, indo = baixando.has(m.id);
    b.disabled = feita || indo;
    b.setAttribute('aria-pressed', String(feita));
    b.querySelector('span').textContent = feita ? 'Baixada' : indo ? 'Baixando...' : 'Baixar';
    b.setAttribute('aria-label', feita ? 'Música baixada: toca sem internet' : 'Baixar esta música para ouvir sem internet');
    b.title = b.getAttribute('aria-label');
  }
  async function baixarMusica(m) {
    if (!podeBaixar(m) || baixando.has(m.id)) return false;
    baixando.add(m.id);
    desenharBotaoBaixar();
    try {
      const url = m.fonte === 'audius' ? Audius.enderecoDoSom(m.trackId) : Archive.enderecoDoSom(m);
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 120000);
      let r;
      try { r = await fetch(url, { signal: ctrl.signal }); } finally { clearTimeout(t); }
      if (!r.ok) throw new Error('resposta ' + r.status);
      const blob = await r.blob();
      if (blob.size < 20000) throw new Error('arquivo pequeno demais');
      B.pedirParaGuardar();         // pede ao navegador para não apagar quando o disco encher
      m.blob = blob;
      try { await B.salvar(m); }
      catch (e) { delete m.blob; throw e; }   // sem espaço no aparelho: volta como estava
      biblioteca.set(m.id, m);
      musicas.forEach((x, i) => { if (x.id === m.id && x !== m) musicas[i] = m; });
      return true;
    } finally {
      baixando.delete(m.id);
      desenharBotaoBaixar();
      desenharFila();
    }
  }
  $('botaoBaixar').onclick = async () => {
    const m = atual();
    if (!podeBaixar(m)) return;
    aviso(`Baixando "${m.titulo}"...`);
    try { await baixarMusica(m); aviso(`"${m.titulo}" baixada: agora toca sem internet.`); }
    catch { aviso(navigator.onLine ? `Não consegui baixar "${m.titulo}" (talvez falte espaço no aparelho).` : 'Sem internet para baixar agora.'); }
  };
  $('baixarFila').onclick = async () => {
    const lista = musicas.filter(podeBaixar);
    if (!lista.length) { $('avisoAjustes').textContent = 'Nenhuma música do Audius ou do Archive para baixar na fila.'; return; }
    $('baixarFila').disabled = true;
    let feitas = 0, falhas = 0;
    for (const m of lista) {
      $('avisoAjustes').textContent = `Baixando ${feitas + falhas + 1} de ${lista.length}: ${m.titulo}`;
      try { await baixarMusica(m); feitas++; } catch { falhas++; }
    }
    $('baixarFila').disabled = false;
    $('avisoAjustes').textContent = `Pronto: ${feitas} baixada(s)` + (falhas ? `, ${falhas} com erro.` : '.') + ' Elas tocam sem internet.';
    mostrarEspaco();
  };
  async function mostrarEspaco() {
    try {
      const e = await navigator.storage.estimate();
      const mb = n => (n / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 0 }) + ' MB';
      $('espacoUsado').textContent = `Espaço usado pelas músicas: ${mb(e.usage || 0)} de ${mb(e.quota || 0)} livres para a Radiola.`;
    } catch { $('espacoUsado').textContent = ''; }
  }
  mostrarEspaco();

  // ---------- Velocidade (0,75x a 1,5x) ----------
  function aplicarVelocidade() {
    const v = radio ? 1 : velocidade;
    audio.playbackRate = v;
    audio.defaultPlaybackRate = v;
    audio.preservesPitch = true;          // a voz não fica fina nem grossa
    const b = $('botaoVelocidade');
    b.textContent = String(v).replace('.', ',') + 'x';
    b.setAttribute('aria-label', 'Velocidade: ' + b.textContent + '. Toque para trocar.');
    b.disabled = !!radio;
  }
  $('botaoVelocidade').onclick = () => {
    const passos = [1, 1.25, 1.5, 0.75];
    velocidade = passos[(passos.indexOf(velocidade) + 1) % passos.length];
    gravar('velocidade', velocidade);
    aplicarVelocidade();
    aviso('Velocidade ' + $('botaoVelocidade').textContent + '.');
  };

  // ---------- Transição suave entre músicas ----------
  // Nos últimos 3 s o volume vai abaixando; a próxima música entra subindo em 1,5 s.
  // O valor escolhido pela pessoa fica no controle de volume (nunca gravamos o do meio da transição).
  const volumeEscolhido = () => +$('volume').value;
  const podeMexerNoVolume = () => !mudo && !timerDiminuindo && !radio;
  function pararSubida() { if (subidaVolume) clearInterval(subidaVolume); subidaVolume = 0; }
  function entrarVolume(suave) {
    pararSubida();
    if (!podeMexerNoVolume()) return;
    const alvo = volumeEscolhido();
    if (!suave || !transicaoLigada) { audio.volume = alvo; return; }
    // Tela bloqueada ou app em segundo plano: entra direto no volume certo.
    if (document.hidden) { audio.volume = alvo; return; }
    audio.volume = 0;
    inicioSubida = performance.now();
    subidaVolume = setInterval(passoSubida, 50);
  }
  // Um passo da subida. Também é chamado pelo 'timeupdate' e ao bloquear a tela,
  // então a subida sempre termina, mesmo se o celular atrasar o relógio da página.
  function passoSubida() {
    if (!subidaVolume) return;
    const f = document.hidden ? 1 : Math.min(1, Math.max(0, (performance.now() - inicioSubida) / 1500));
    audio.volume = volumeEscolhido() * f;
    if (f >= 1) pararSubida();
  }
  document.addEventListener('visibilitychange', passoSubida);
  audio.addEventListener('timeupdate', () => {
    if (subidaVolume) { passoSubida(); return; }
    if (!transicaoLigada || !podeMexerNoVolume()) return;
    const d = audio.duration;
    if (!isFinite(d) || d <= 20 || repetir === 'uma') return;
    const faltam = d - audio.currentTime;
    if (faltam < 3) audio.volume = volumeEscolhido() * Math.max(0, faltam / 3);
  });
  $('transicaoSuave').checked = transicaoLigada;
  $('transicaoSuave').addEventListener('change', () => {
    transicaoLigada = $('transicaoSuave').checked;
    gravar('transicao', transicaoLigada);
    if (!transicaoLigada) entrarVolume(false);
  });

  // ---------- Letras (só quando o botão "Letra" está ligado) ----------
  let letraAtual = null;          // { sincronizada: [...] } ou { simples: '...' }
  let versoAtual = -1;
  let pedidoLetra = 0;            // contador: ignora resposta de uma música que já passou
  let rolandoLetraAte = 0;        // a pessoa rolou a letra com o dedo: não puxa de volta por 4 s
  const painelLetra = $('painelLetra');
  function avisoLetra(t) { $('letraAviso').textContent = t || ''; $('letraAviso').hidden = !t; }
  function mostrarBotaoLetra() {
    $('botaoLetra').setAttribute('aria-pressed', String(letraLigada));
    painelLetra.hidden = !letraLigada;
  }
  async function carregarLetra() {
    const meu = ++pedidoLetra;
    letraAtual = null; versoAtual = -1;
    $('letraVersos').textContent = '';
    if (radio) { avisoLetra('Rádio ao vivo não tem letra.'); return; }
    const m = atual();
    if (!m) { avisoLetra('Toque uma música para ver a letra.'); return; }
    avisoLetra('Procurando a letra...');
    let res;
    try { res = await Letras.buscar(m.titulo, m.artista, m.duracao || audio.duration || 0); }
    catch { if (meu === pedidoLetra) avisoLetra(navigator.onLine ? 'A busca de letras não respondeu agora.' : 'Sem internet para buscar a letra.'); return; }
    if (meu !== pedidoLetra) return;
    if (!res) { avisoLetra('Não achei a letra desta música.'); return; }
    letraAtual = res;
    const caixa = $('letraVersos');
    if (res.sincronizada) {
      avisoLetra('');
      res.sincronizada.forEach((l, i) => {
        const p = document.createElement('p');
        p.className = 'verso';
        p.textContent = l.texto || '♪';
        p.dataset.i = i;
        caixa.append(p);
      });
      painelLetra.scrollTop = 0;
      atualizarVerso();
    } else {
      avisoLetra('Letra sem sincronia.');
      const p = document.createElement('p');
      p.className = 'letra-simples';
      p.textContent = res.simples;
      caixa.append(p);
    }
  }
  function atualizarVerso() {
    if (!letraLigada || !letraAtual || !letraAtual.sincronizada) return;
    const i = Letras.linhaAtual(letraAtual.sincronizada, audio.currentTime);
    if (i === versoAtual) return;
    const versos = $('letraVersos').children;
    if (versos[versoAtual]) versos[versoAtual].classList.remove('atual');
    versoAtual = i;
    if (versos[i]) {
      versos[i].classList.add('atual');
      if (Date.now() > rolandoLetraAte) {
        // rola só dentro do painel (scrollIntoView rolaria a página inteira)
        const v = versos[i];
        painelLetra.scrollTo({ top: v.offsetTop - painelLetra.clientHeight / 2 + v.offsetHeight / 2, behavior: 'smooth' });
      }
    }
  }
  audio.addEventListener('timeupdate', atualizarVerso);
  audio.addEventListener('seeked', atualizarVerso);
  ['touchstart', 'wheel'].forEach(ev => painelLetra.addEventListener(ev, () => { rolandoLetraAte = Date.now() + 4000; }, { passive: true }));
  $('letraVersos').addEventListener('click', e => {
    const p = e.target.closest('.verso');
    if (!p || !letraAtual || !letraAtual.sincronizada || radio) return;
    const l = letraAtual.sincronizada[+p.dataset.i];
    if (l) { rolandoLetraAte = 0; audio.currentTime = l.t; if (audio.paused) audio.play().catch(() => { }); }
  });
  $('botaoLetra').onclick = () => {
    letraLigada = !letraLigada;
    gravar('letra', letraLigada);
    mostrarBotaoLetra();
    if (letraLigada) carregarLetra(); else { pedidoLetra++; $('letraVersos').textContent = ''; letraAtual = null; }
  };
  mostrarBotaoLetra();
  aplicarVelocidade();

  // teclado (no computador): espaço = tocar/pausar; setas = 5 s; Shift+setas = trocar de música
  document.addEventListener('keydown', e => {
    if (e.target.closest('input, textarea, select') && e.target.type !== 'range') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;   // Ctrl+L, Ctrl+M... são do navegador, não da Radiola
    if (e.code === 'Space' && !e.target.closest('button')) { e.preventDefault(); tocarOuPausar(); }
    else if (e.key === 'ArrowRight' && e.shiftKey) { e.preventDefault(); proxima(true); }
    else if (e.key === 'ArrowLeft' && e.shiftKey) { e.preventDefault(); anterior(); }
    else if (e.key === 'ArrowRight' && e.target.type !== 'range' && !radio) audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 5);
    else if (e.key === 'ArrowLeft' && e.target.type !== 'range' && !radio) audio.currentTime = Math.max(0, audio.currentTime - 5);
    else if (e.key === 'm' || e.key === 'M') {
      e.preventDefault();
      if (!mudo) {
        volumeAntesDoMudo = audio.volume;
        audio.volume = 0;
        mudo = true;
      } else {
        audio.volume = volumeAntesDoMudo || 1;
        mudo = false;
      }
      vol.value = audio.volume;
      encher(vol);   // (o mudo não é gravado: ao abrir de novo, volta o volume de antes)
    }
    else if (e.key === 'l' || e.key === 'L') {
      e.preventDefault();
      if (!radio && atual()) $('curtir').click();
    }
    else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      audio.volume = Math.min(1, audio.volume + 0.1);
      vol.value = audio.volume;
      encher(vol);
      gravar('volume', audio.volume);
    }
    else if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      audio.volume = Math.max(0, audio.volume - 0.1);
      vol.value = audio.volume;
      encher(vol);
      gravar('volume', audio.volume);
    }
    else if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
      e.preventDefault();
      if ($('dialogoAtalhos').open) $('dialogoAtalhos').close();
      else $('dialogoAtalhos').showModal();
    }
  });

  // arrastar arquivos do computador para a página
  let camadas = 0;
  const temArquivos = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  document.addEventListener('dragenter', e => { if (!temArquivos(e)) return; camadas++; $('soltar').hidden = false; });
  document.addEventListener('dragleave', () => { camadas = Math.max(0, camadas - 1); if (!camadas) $('soltar').hidden = true; });
  document.addEventListener('dragover', e => { if (temArquivos(e)) e.preventDefault(); });
  document.addEventListener('drop', e => {
    if (!temArquivos(e)) return;
    e.preventDefault(); camadas = 0; $('soltar').hidden = true;
    adicionar(e.dataTransfer.files);
  });

  // ---------- estações do dial (de onde vem o som) ----------
  const ESTACOES = [...document.querySelectorAll('.estacao[data-estacao]')];
  function mostrarEstacao(nome, mudarAba = true) {
    estacao = nome === 'links' || nome === 'youtube' || nome === 'spotify' ? 'links' : nome === 'audius' ? 'audius' : nome === 'archive' ? 'archive' : nome === 'radio' ? 'radio' : 'arquivos';
    gravar('estacao', estacao);
    if (mudarAba) mostrarAba('estacao');
    ESTACOES.forEach(b => {
      const ativa = b.dataset.estacao === estacao;
      b.classList.toggle('ativa', ativa);
      b.setAttribute('aria-pressed', String(ativa));
      // no celular o dial rola para o lado: traz a estação escolhida para dentro da tela (só na horizontal)
      if (ativa) {
        const caixa = b.parentElement;
        const esq = b.offsetLeft - caixa.offsetLeft, dir = esq + b.offsetWidth;
        if (esq < caixa.scrollLeft) caixa.scrollLeft = esq - 8;
        else if (dir > caixa.scrollLeft + caixa.clientWidth) caixa.scrollLeft = dir - caixa.clientWidth + 8;
      }
    });
    // o ponteiro âmbar do dial anda até a estação escolhida
    const todas = [...document.querySelectorAll('.estacao')];
    const k = todas.findIndex(b => b.dataset.estacao === estacao);
    $('dial').style.setProperty('--ponteiro', ((k + 0.5) / todas.length * 100) + '%');
    $('painelArquivos').hidden = estacao !== 'arquivos';
    $('painelAudius').hidden = estacao !== 'audius';
    $('painelArchive').hidden = estacao !== 'archive';
    $('painelRadio').hidden = estacao !== 'radio';
    $('painelVitrine').hidden = estacao !== 'links';

    if (estacao === 'links') {
      desenharVitrine();
    }

    if (estacao === 'audius' && !$('resultadosAudius').children.length) carregarEmAlta();
    if (estacao === 'archive' && !$('albunsArchive').children.length) carregarDestaquesArchive();
    if (estacao === 'radio' && !$('resultadosRadio').children.length) carregarMaisOuvidasRadio();
  }
  ESTACOES.forEach(b => b.addEventListener('click', () => mostrarEstacao(b.dataset.estacao, true)));

  // ---------- Vitrine (YouTube, Spotify, Deezer, SoundCloud, Apple Music) ----------
  const Vitrine = window.Vitrine;
  // links guardados: confere cada um de novo antes de usar (o que veio estranho é descartado)
  let itensVitrine = (Array.isArray(ler('vitrine', [])) ? ler('vitrine', []) : []).filter(Vitrine.valido);
  let itemVitrineAtual = null;
  const avisoVitrine = t => { $('avisoVitrine').textContent = t || ''; };
  const tiposPt = {
    video: 'vídeo',
    playlist: 'playlist',
    track: 'música',
    song: 'música',
    album: 'álbum',
    artist: 'artista',
    episode: 'episódio',
    show: 'podcast'
  };
  const nomesApps = { youtube: 'YouTube', spotify: 'Spotify', deezer: 'Deezer', soundcloud: 'SoundCloud', apple: 'Apple Music', mixcloud: 'Mixcloud', bandcamp: 'Bandcamp' };

  async function abrirLinkVitrine() {
    const texto = $('linkVitrine').value;
    let link = Vitrine.lerLink(texto);
    if (!link) {
      avisoVitrine('Esse link não é de um app que a Radiola conhece (YouTube, Spotify, Deezer, SoundCloud, Apple Music, Mixcloud, Bandcamp, Audius, Archive ou link de MP3).');
      return;
    }
    if (link.curto) {
      avisoVitrine('Abrindo o link curto...');
      link = await Vitrine.abrirLinkCurto(link.url);
      if (!link) {
        avisoVitrine('Não consegui abrir esse link curto. No app, toque em Compartilhar > Copiar link e cole de novo.');
        return;
      }
    }
    if (link.especial === 'audius') {
      avisoVitrine('Buscando música no Audius...');
      try {
        const res = await fetch('https://api.audius.co/v1/resolve?url=' + encodeURIComponent(link.url) + '&app_name=radiola');
        if (!res.ok) throw new Error();
        const json = await res.json();
        const data = json && json.data;
        if (!data) throw new Error();
        const m = Audius.paraMusica(data);
        await adicionarDaInternet(m, true);
        avisoVitrine('Tocando pelo Audius (música inteira).');
        $('linkVitrine').value = '';
      } catch {
        avisoVitrine('Não consegui achar essa música no Audius.');
      }
      return;
    }
    if (link.especial === 'archive') {
      avisoVitrine('Carregando item do Internet Archive...');
      let musicasArchive = [];
      try {
        const album = Archive.paraAlbum({ identifier: link.identifier, title: link.identifier });
        musicasArchive = await Archive.abrirAlbum(album);
      } catch {}
      if (!musicasArchive.length) {
        avisoVitrine('Esse item do Archive não tem música para tocar.');
        return;
      }
      for (const m of musicasArchive) {
        if (!musicas.some(x => x.id === m.id)) {
          if (biblioteca.has(m.id)) {
            const mi = biblioteca.get(m.id);
            musicas.push(mi);
            ordem.push(musicas.length - 1);
          } else {
            try { await B.salvar(m); } catch {}
            biblioteca.set(m.id, m);
            musicas.push(m);
            ordem.push(musicas.length - 1);
          }
        }
      }
      guardarFila();
      desenharFila();
      desenharColecao();
      const primeira = musicasArchive[0];
      const idx = musicas.findIndex(x => x.id === primeira.id);
      if (idx >= 0) carregar(ordem.indexOf(idx));
      avisoVitrine('');
      $('linkVitrine').value = '';
      return;
    }
    if (link.especial === 'arquivo') {
      const m = {
        id: 'url-' + link.url,
        fonte: 'url',
        url: link.url,
        titulo: link.nome || 'Música da internet',
        artista: new URL(link.url).hostname,
        criado: Date.now()
      };
      await adicionarDaInternet(m, true);
      $('linkVitrine').value = '';
      avisoVitrine('');
      return;
    }
    if (link.fonte === 'bandcamp') {
      avisoVitrine('Procurando o player do Bandcamp...');
      const novoLink = await Vitrine.descobrirBandcamp(link);
      if (!novoLink || !novoLink.codigo) {
        avisoVitrine('Não consegui achar o player dessa página do Bandcamp.');
        return;
      }
      link = novoLink;
    }

    avisoVitrine('Abrindo...');
    const info = await Vitrine.buscarInfo(link);
    const item = Vitrine.paraItem(link, info);
    itensVitrine = itensVitrine.filter(x => x.id !== item.id);
    itensVitrine.unshift(item);
    if (itensVitrine.length > 50) itensVitrine.pop();
    gravar('vitrine', itensVitrine);
    desenharVitrine();
    abrirNoPlayerVitrine(item);
    $('linkVitrine').value = '';
    avisoVitrine('');
  }

  $('abrirVitrine').onclick = abrirLinkVitrine;
  $('linkVitrine').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); abrirLinkVitrine(); } });

  function abrirNoPlayerVitrine(item) {
    audio.pause();
    itemVitrineAtual = item;
    const painel = $('playerVitrine');
    painel.textContent = '';
    const iframe = document.createElement('iframe');
    iframe.src = Vitrine.enderecoDoPlayer(item);
    iframe.title = item.titulo || 'Vitrine';
    iframe.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
    iframe.setAttribute('allowfullscreen', '');
    iframe.loading = 'lazy';
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';

    const altura = Vitrine.alturaDoPlayer(item);
    if (altura) {
      iframe.style.height = altura + 'px';
    } else {
      iframe.className = 'player-video';
    }
    painel.append(iframe);

    const dica = document.createElement('div');
    dica.className = 'dica-player';

    let textoDica = '';
    if (Vitrine.tocaSoPrevia(item)) {
      const nomeApp = nomesApps[item.fonte] || item.fonte;
      textoDica = 'Aqui o ' + nomeApp + ' toca só 30 s se você não estiver logado nele.';
    } else if (item.fonte === 'youtube') {
      textoDica = 'Alguns clipes não deixam tocar fora do YouTube.';
    }

    if (textoDica) {
      const span = document.createElement('span');
      span.textContent = textoDica;
      dica.append(span);
    }

    const nomeAppOriginal = nomesApps[item.fonte] || item.fonte;
    const aOrig = document.createElement('a');
    aOrig.className = 'link-dica';
    aOrig.href = Vitrine.linkOriginal(item);
    aOrig.target = '_blank';
    aOrig.rel = 'noopener noreferrer';
    aOrig.textContent = 'Abrir no ' + nomeAppOriginal;
    dica.append(aOrig);

    const tituloDeVerdade = item.titulo && !item.titulo.startsWith(nomeAppOriginal + ':') && item.titulo !== 'Outro app';
    if (tituloDeVerdade) {
      const btnAudius = document.createElement('button');
      btnAudius.type = 'button';
      btnAudius.className = 'link-dica';
      btnAudius.textContent = 'Procurar inteira no Audius';
      btnAudius.onclick = () => {
        const limpo = item.titulo
          .replace(/\s*\(official[^)]*\)/gi, '')
          .replace(/\s+(feat\.|ft\.).*$/i, '')
          .replace(/\s*\[[^\]]+\]/g, '')
          .replace(/\s*\([^)]*\)/g, '')
          .replace(/\s*-\s*topic\s*$/i, '')
          .trim();
        mostrarEstacao('audius', true);
        $('buscaAudius').value = limpo;
        buscarAudius();
      };
      dica.append(btnAudius);
    }

    painel.append(dica);
    desenharVitrine();
  }

  function desenharVitrine() {
    const ol = $('listaVitrine');
    ol.textContent = '';
    const filtrados = itensVitrine;
    $('tituloLinksVitrine').hidden = !filtrados.length;   // sem links ainda: sem o título vazio
    filtrados.forEach(item => {
      const li = document.createElement('li');
      li.className = 'faixa' + (itemVitrineAtual && itemVitrineAtual.id === item.id ? ' atual' : '');

      const capa = document.createElement('button');
      capa.type = 'button';
      capa.className = 'faixa-capa';
      capa.setAttribute('aria-label', 'Abrir ' + item.titulo);
      preencherCapa(capa, { titulo: item.titulo, capaUrl: item.capa });
      capa.onclick = () => abrirNoPlayerVitrine(item);

      const texto = document.createElement('button');
      texto.type = 'button';
      texto.className = 'faixa-texto';
      const t = document.createElement('strong'); t.textContent = item.titulo;
      const a = document.createElement('span');
      const nomeApp = nomesApps[item.fonte] || item.fonte;
      // Apple Music: álbum com ?i= é UMA música daquele álbum
      const tipoStr = item.fonte === 'apple' && item.lista ? 'música' : (tiposPt[item.tipo] || item.tipo);
      a.textContent = nomeApp + (item.autor ? ' · ' + item.autor : '') + ' · ' + tipoStr;
      texto.append(t, a);
      texto.onclick = () => abrirNoPlayerVitrine(item);

      const tempo = document.createElement('span');
      tempo.className = 'faixa-tempo';
      tempo.textContent = '';

      const tirar = document.createElement('button');
      tirar.type = 'button';
      tirar.className = 'botao-icone faixa-tirar';
      tirar.title = 'Tirar da lista';
      tirar.setAttribute('aria-label', 'Tirar ' + item.titulo + ' da lista');
      tirar.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
      tirar.onclick = () => {
        itensVitrine = itensVitrine.filter(x => x.id !== item.id);
        gravar('vitrine', itensVitrine);
        if (itemVitrineAtual && itemVitrineAtual.id === item.id) {
          itemVitrineAtual = null;
          $('playerVitrine').textContent = '';
        }
        desenharVitrine();
        avisoVitrine(`"${item.titulo}" saiu da lista.`);
      };

      li.append(capa, texto, tempo, tirar);
      ol.append(li);
    });
  }

  // ---------- Audius: buscar e tocar músicas inteiras, grátis ----------
  const avisoAudius = t => { $('avisoAudius').textContent = t || ''; };
  let pedidoAudius = 0;   // buscou de novo antes da resposta chegar? a resposta velha é ignorada
  async function mostrarResultados(promessa, carregando, titulo) {
    const meu = ++pedidoAudius;
    avisoAudius(carregando);
    let lista;
    try { lista = await promessa; }
    catch (e) { if (meu === pedidoAudius) avisoAudius(e.message); return; }
    if (meu !== pedidoAudius) return;
    avisoAudius(lista.length ? titulo : 'Nada encontrado. Tente outra palavra.');
    desenharResultados(lista);
  }
  const carregarEmAlta = () => mostrarResultados(Audius.emAlta(), 'Carregando as músicas em alta...', 'Em alta no Audius agora:');
  function buscarAudius() {
    const q = $('buscaAudius').value.trim();
    if (!q) { carregarEmAlta(); return; }
    mostrarResultados(Audius.buscar(q), `Buscando "${q}"...`, `Resultados para "${q}":`);
  }
  $('buscarAudius').onclick = buscarAudius;
  $('buscaAudius').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); buscarAudius(); } });

  function desenharResultados(lista) {
    const ol = $('resultadosAudius');
    ol.textContent = '';
    lista.forEach(m => {
      const li = document.createElement('li');
      li.className = 'faixa';
      const capa = document.createElement('button');
      capa.type = 'button';
      capa.className = 'faixa-capa';
      capa.setAttribute('aria-label', 'Tocar agora ' + m.titulo);
      preencherCapa(capa, m);
      capa.onclick = () => adicionarAudius(m, true);
      // textContent: o título vem da internet e nunca pode virar código na página
      const texto = document.createElement('button');
      texto.type = 'button';
      texto.className = 'faixa-texto';
      const t = document.createElement('strong'); t.textContent = m.titulo;
      const a = document.createElement('span'); a.textContent = (m.artista || 'Artista') + (m.genero ? ' · ' + m.genero : '');
      texto.append(t, a);
      texto.onclick = () => adicionarAudius(m, true);
      const tempo = document.createElement('span');
      tempo.className = 'faixa-tempo';
      tempo.textContent = N.formatarTempo(m.duracao);
      const mais = document.createElement('button');
      mais.type = 'button';
      mais.className = 'botao-icone faixa-tirar';
      mais.title = 'Pôr na fila';
      mais.setAttribute('aria-label', 'Pôr ' + m.titulo + ' na fila');
      mais.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
      mais.onclick = () => adicionarAudius(m, false);
      li.append(capa, texto, tempo, mais);
      ol.append(li);
    });
  }

  // Põe uma música da internet (Audius / Archive) na fila e guarda. tocarJa: já começa a tocar.
  async function adicionarDaInternet(m, tocarJa) {
    let i = musicas.findIndex(x => x.id === m.id);
    if (i < 0) {
      if (biblioteca.has(m.id)) m = biblioteca.get(m.id);
      else { try { await B.salvar(m); } catch { } biblioteca.set(m.id, m); desenharColecao(); }
      musicas.push(m);
      i = musicas.length - 1;
      ordem.push(i);
      guardarFila();
      desenharFila();
      if (!tocarJa) aviso(`"${m.titulo}" entrou na fila.`);
    } else if (!tocarJa) aviso(`"${m.titulo}" já está na fila.`);
    if (tocarJa) carregar(ordem.indexOf(i));
    else if (pos < 0) carregar(ordem.indexOf(i), false);
  }
  const adicionarAudius = adicionarDaInternet;

  // ---------- Archive: Internet Archive ----------
  const Archive = window.Archive;
  const avisoArchive = t => { $('avisoArchive').textContent = t || ''; };
  let pedidoArchive = 0;
  let albunsArchiveCache = [];
  let albumAtualArchive = null;

  async function mostrarResultadosArchive(promessa, carregando, titulo) {
    const meu = ++pedidoArchive;
    avisoArchive(carregando);
    let lista;
    try { lista = await promessa; }
    catch (e) { if (meu === pedidoArchive) avisoArchive(e.message); return; }
    if (meu !== pedidoArchive) return;
    avisoArchive(lista.length ? titulo : 'Nada encontrado. Tente outra palavra.');
    desenharAlbunsArchive(lista);
  }

  const carregarDestaquesArchive = () => mostrarResultadosArchive(Archive.buscarAlbuns(''), 'Carregando destaques do Internet Archive...', 'Destaques do Internet Archive:');
  function buscarArchive() {
    const q = $('buscaArchive').value.trim();
    if (!q) { carregarDestaquesArchive(); return; }
    mostrarResultadosArchive(Archive.buscarAlbuns(q), `Buscando "${q}"...`, `Resultados para "${q}":`);
  }
  $('buscarArchive').onclick = buscarArchive;
  $('buscaArchive').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); buscarArchive(); } });

  function desenharAlbunsArchive(lista) {
    albunsArchiveCache = lista;
    $('albumAberto').hidden = true;
    $('albunsArchive').hidden = false;
    const ol = $('albunsArchive');
    ol.textContent = '';
    lista.forEach(album => {
      const li = document.createElement('li');
      li.className = 'faixa';
      const capa = document.createElement('button');
      capa.type = 'button';
      capa.className = 'faixa-capa';
      capa.setAttribute('aria-label', 'Abrir álbum ' + album.titulo);
      preencherCapa(capa, { titulo: album.titulo, capaUrl: album.capaUrl });
      capa.onclick = () => abrirAlbumArchive(album);

      const texto = document.createElement('button');
      texto.type = 'button';
      texto.className = 'faixa-texto';
      const t = document.createElement('strong'); t.textContent = album.titulo;
      const a = document.createElement('span');
      a.textContent = (album.artista || 'Artista') + (album.ano ? ' · ' + album.ano : '');
      texto.append(t, a);
      texto.onclick = () => abrirAlbumArchive(album);

      const tempo = document.createElement('span');
      tempo.className = 'faixa-tempo';
      tempo.textContent = '';

      const abrirBtn = document.createElement('button');
      abrirBtn.type = 'button';
      abrirBtn.className = 'botao-icone faixa-tirar';
      abrirBtn.title = 'Abrir álbum';
      abrirBtn.setAttribute('aria-label', 'Abrir álbum ' + album.titulo);
      abrirBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18l6-6-6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      abrirBtn.onclick = () => abrirAlbumArchive(album);

      li.append(capa, texto, tempo, abrirBtn);
      ol.append(li);
    });
  }

  async function abrirAlbumArchive(album) {
    albumAtualArchive = album;
    avisoArchive(`Carregando "${album.titulo}"...`);
    let musicasAlbum;
    try {
      musicasAlbum = await Archive.abrirAlbum(album);
    } catch (e) {
      avisoArchive(e.message);
      return;
    }
    avisoArchive('');
    $('albunsArchive').hidden = true;
    $('albumAberto').hidden = false;
    $('tituloAlbumAberto').textContent = album.titulo + (album.artista ? ' · ' + album.artista : '');
    desenharMusicasArchive(musicasAlbum);
  }

  $('voltarArchive').onclick = () => {
    $('albumAberto').hidden = true;
    $('albunsArchive').hidden = false;
    albumAtualArchive = null;
    avisoArchive('');
  };

  let musicasAlbumAtualArchive = [];
  function desenharMusicasArchive(musicasAlbum) {
    musicasAlbumAtualArchive = musicasAlbum;
    const ol = $('musicasArchive');
    ol.textContent = '';
    musicasAlbum.forEach((m) => {
      const li = document.createElement('li');
      li.className = 'faixa';
      const capa = document.createElement('button');
      capa.type = 'button';
      capa.className = 'faixa-capa';
      capa.setAttribute('aria-label', 'Tocar agora ' + m.titulo);
      preencherCapa(capa, m);
      capa.onclick = () => adicionarDaInternet(m, true);

      const texto = document.createElement('button');
      texto.type = 'button';
      texto.className = 'faixa-texto';
      const t = document.createElement('strong'); t.textContent = m.titulo;
      const a = document.createElement('span'); a.textContent = (m.artista || 'Artista') + (m.album ? ' · ' + m.album : '');
      texto.append(t, a);
      texto.onclick = () => adicionarDaInternet(m, true);

      const tempo = document.createElement('span');
      tempo.className = 'faixa-tempo';
      tempo.textContent = m.duracao ? N.formatarTempo(m.duracao) : '';

      const mais = document.createElement('button');
      mais.type = 'button';
      mais.className = 'botao-icone faixa-tirar';
      mais.title = 'Pôr na fila';
      mais.setAttribute('aria-label', 'Pôr ' + m.titulo + ' na fila');
      mais.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
      mais.onclick = () => adicionarDaInternet(m, false);

      li.append(capa, texto, tempo, mais);
      ol.append(li);
    });
  }

  $('tocarAlbum').onclick = async () => {
    if (!musicasAlbumAtualArchive.length) return;
    for (const m of musicasAlbumAtualArchive) {
      if (!musicas.some(x => x.id === m.id)) {
        if (biblioteca.has(m.id)) {
          musicas.push(biblioteca.get(m.id));
          ordem.push(musicas.length - 1);
        } else {
          try { await B.salvar(m); } catch {}
          biblioteca.set(m.id, m);
          musicas.push(m);
          ordem.push(musicas.length - 1);
        }
      }
    }
    guardarFila();
    desenharFila();
    desenharColecao();
    const primeira = musicasAlbumAtualArchive[0];
    const idx = musicas.findIndex(x => x.id === primeira.id);
    if (idx >= 0) {
      carregar(ordem.indexOf(idx));
    }
    avisoArchive(`Álbum "${albumAtualArchive ? albumAtualArchive.titulo : ''}" adicionado e tocando.`);
  };


  // ---------- Rádio: rádios ao vivo do Brasil e do mundo ----------
  const Radio = window.Radio;
  const avisoRadio = t => { $('avisoRadio').textContent = t || ''; };
  let pedidoRadio = 0;
  const favoritasRadio = ler('radios-favoritas', []);

  async function mostrarResultadosRadio(promessa, carregando, titulo) {
    const meu = ++pedidoRadio;
    avisoRadio(carregando);
    let lista;
    try { lista = await promessa; }
    catch (e) { if (meu === pedidoRadio) avisoRadio(e.message); return; }
    if (meu !== pedidoRadio) return;
    avisoRadio(lista.length ? titulo : 'Nada encontrado. Tente outra palavra.');
    desenharResultadosRadio(lista);
  }

  const carregarMaisOuvidasRadio = () => mostrarResultadosRadio(Radio.maisOuvidasBrasil(), 'Carregando as rádios mais ouvidas...', 'Mais ouvidas no Brasil:');
  function buscarRadio() {
    const q = $('buscaRadio').value.trim();
    if (!q) { carregarMaisOuvidasRadio(); return; }
    mostrarResultadosRadio(Radio.buscar(q), `Buscando "${q}"...`, `Resultados para "${q}":`);
  }
  $('buscarRadio').onclick = buscarRadio;
  $('buscaRadio').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); buscarRadio(); } });

  let ultimaListaRadio = [];   // o que está na tela agora (para redesenhar sem baixar de novo)
  function desenharResultadosRadio(lista) {
    ultimaListaRadio = lista;
    const ol = $('resultadosRadio');
    ol.textContent = '';
    lista.forEach(r => {
      ol.append(criarItemRadio(r));
    });
  }

  function criarItemRadio(r) {
    const li = document.createElement('li');
    li.className = 'faixa' + (radio && radio.uuid === r.uuid ? ' atual' : '');
    const capa = document.createElement('button');
    capa.type = 'button';
    capa.className = 'faixa-capa';
    capa.setAttribute('aria-label', 'Tocar ' + r.nome);
    preencherCapa(capa, { titulo: r.nome, capaUrl: r.capaUrl });
    capa.onclick = () => tocarRadio(r);

    const texto = document.createElement('button');
    texto.type = 'button';
    texto.className = 'faixa-texto';
    const t = document.createElement('strong'); t.textContent = r.nome;
    const a = document.createElement('span');
    const detalhes = [...r.generos, r.qualidade].filter(Boolean).join(' · ');
    a.textContent = detalhes || r.pais || 'Rádio ao vivo';
    texto.append(t, a);
    texto.onclick = () => tocarRadio(r);

    const favBtn = document.createElement('button');
    favBtn.type = 'button';
    const favorita = favoritasRadio.some(x => x.uuid === r.uuid);
    favBtn.className = 'botao-icone estrela';
    favBtn.setAttribute('aria-pressed', String(favorita));
    favBtn.title = favorita ? 'Tirar dos favoritos' : 'Favoritar rádio';
    favBtn.setAttribute('aria-label', (favorita ? 'Tirar dos favoritos: ' : 'Favoritar: ') + r.nome);
    favBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
    favBtn.onclick = () => alternarFavoritaRadio(r);

    li.append(capa, texto, favBtn);
    return li;
  }

  function alternarFavoritaRadio(r) {
    const i = favoritasRadio.findIndex(x => x.uuid === r.uuid);
    if (i >= 0) favoritasRadio.splice(i, 1);
    else favoritasRadio.push(r);
    gravar('radios-favoritas', favoritasRadio);
    desenharFavoritasRadio();
    desenharResultadosRadio(ultimaListaRadio);
    avisoRadio(i >= 0 ? `"${r.nome}" saiu das favoritas.` : `"${r.nome}" foi para as favoritas.`);
  }

  function desenharFavoritasRadio() {
    const bloco = $('blocoFavoritasRadio');
    const ol = $('favoritasRadio');
    bloco.hidden = !favoritasRadio.length;
    ol.textContent = '';
    favoritasRadio.forEach(r => {
      ol.append(criarItemRadio(r));
    });
  }

  function tocarRadio(r) {
    radio = r;
    audio.src = r.url;
    aplicarVelocidade();
    entrarVolume(false);
    if (letraLigada) carregarLetra();
    audio.play().catch(() => {});
    Radio.contarClique(r.uuid);
    desenharTocando();
    desenharTempo();
    desenharResultadosRadio(ultimaListaRadio);   // marca a rádio que está tocando
    desenharFavoritasRadio();
    aviso(`Tocando a rádio ${r.nome} ao vivo.`);
  }


  // ---------- Importar lista ----------
  const Importar = window.Importar;
  let importando = false;
  let pararImportacao = false;
  let resultadosImportacao = [];
  const avisoImportar = t => { $('avisoImportar').textContent = t || ''; };

  $('abrirImportar').onclick = () => {
    const bloco = $('blocoImportar');
    bloco.hidden = !bloco.hidden;
    if (!bloco.hidden) {
      const hoje = new Date();
      const dd = String(hoje.getDate()).padStart(2, '0');
      const mm = String(hoje.getMonth() + 1).padStart(2, '0');
      $('nomeImportada').value = 'Importada ' + dd + '/' + mm;
      $('textoImportar').focus();
    }
  };

  $('arquivoImportar').onchange = e => {
    const f = e.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = ev => {
      $('textoImportar').value = ev.target.result;
      avisoImportar(`Arquivo "${f.name}" carregado.`);
    };
    reader.readAsText(f);
    e.target.value = '';
  };

  async function executarImportacao() {
    const texto = $('textoImportar').value;
    const { itens, avisos } = Importar.lerEntrada(texto);
    if (!itens.length) {
      avisoImportar(avisos[0] || 'Cole links ou músicas na caixa.');
      return;
    }
    // aviso (ex: um link de playlist inteira no meio) NÃO cancela: as outras músicas seguem
    const avisoInicial = avisos.join(' ');

    importando = true;
    pararImportacao = false;
    resultadosImportacao = [];
    $('lerImportar').hidden = true;
    $('pararImportar').hidden = false;
    $('salvarImportar').hidden = true;

    const ol = $('resultadoImportar');
    ol.textContent = '';

    for (let i = 0; i < itens.length; i++) {
      if (pararImportacao) break;
      const item = itens[i];
      avisoImportar(`Procurando ${i + 1} de ${itens.length}: ${item.titulo || (item.link ? item.link.codigo : 'música')}`);

      if (item.link) {
        await Importar.completar(item);
      }

      const musicaAudius = await Importar.procurarNoAudius(item);
      resultadosImportacao.push({ item, musicaAudius });
      desenharResultadosImportar();

      if (i < itens.length - 1 && !pararImportacao) {
        await new Promise(r => setTimeout(r, 300));
      }
    }

    importando = false;
    $('lerImportar').hidden = false;
    $('pararImportar').hidden = true;
    $('salvarImportar').hidden = false;
    const achou = resultadosImportacao.filter(r => r.musicaAudius).length;
    avisoImportar(`Busca concluída: achei ${achou} de ${resultadosImportacao.length} no Audius. Revise abaixo e crie a playlist.`
      + (avisoInicial ? ' Atenção: ' + avisoInicial : ''));
  }

  $('lerImportar').onclick = executarImportacao;
  $('pararImportar').onclick = () => { pararImportacao = true; };

  function desenharResultadosImportar() {
    const ol = $('resultadoImportar');
    ol.textContent = '';
    resultadosImportacao.forEach((res) => {
      const li = document.createElement('li');
      li.className = 'faixa';

      const capa = document.createElement('button');
      capa.type = 'button';
      capa.className = 'faixa-capa';
      if (res.musicaAudius) {
        preencherCapa(capa, res.musicaAudius);
        capa.onclick = () => adicionarAudius(res.musicaAudius, true);
        capa.setAttribute('aria-label', 'Tocar ' + res.musicaAudius.titulo);
      } else {
        capa.textContent = (res.item.titulo || '?').charAt(0).toUpperCase();
        capa.disabled = true;
      }

      const texto = document.createElement('button');
      texto.type = 'button';
      texto.className = 'faixa-texto';
      const t = document.createElement('strong');
      t.textContent = res.item.titulo || (res.item.link ? res.item.link.codigo : 'Música');
      const a = document.createElement('span');
      if (res.musicaAudius) {
        // sem o artista na lista (o Spotify não informa), o Audius pode ter achado a versão de outra pessoa
        const confira = res.item.artista ? '' : ' (confira: pode ser outra versão)';
        a.textContent = `✓ No Audius: ${res.musicaAudius.titulo} · ${res.musicaAudius.artista || 'Artista'}${confira}`;
      } else {
        a.textContent = 'Não achei no Audius';
      }
      texto.append(t, a);
      if (res.musicaAudius) {
        texto.onclick = () => adicionarAudius(res.musicaAudius, true);
      } else {
        texto.disabled = true;
      }

      const tempo = document.createElement('span');
      tempo.className = 'faixa-tempo';
      tempo.textContent = '';

      const acao = document.createElement('button');
      acao.type = 'button';
      acao.className = 'botao-icone faixa-tirar';
      if (res.musicaAudius) {
        acao.title = 'Desmarcar escolha';
        acao.setAttribute('aria-label', 'Desmarcar ' + res.item.titulo);
        acao.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
        acao.onclick = () => {
          res.musicaAudius = null;
          desenharResultadosImportar();
        };
      } else {
        acao.title = 'Não achada';
        acao.setAttribute('aria-hidden', 'true');
        acao.disabled = true;
        acao.style.opacity = '0';
      }

      li.append(capa, texto, tempo, acao);
      ol.append(li);
    });
  }

  async function salvarImportacao() {
    const nome = $('nomeImportada').value.trim() || 'Importada';
    const pl = C.criar(playlists, nome);
    if (!pl) {
      avisoImportar('Nome de playlist inválido.');
      return;
    }

    // nada para guardar (nada achado e nenhum link): não cria playlist vazia
    const temAlgo = resultadosImportacao.some(r => r.musicaAudius || r.item.link);
    if (!temAlgo) {
      playlists.splice(playlists.indexOf(pl), 1);
      avisoImportar('Nenhuma música foi achada no Audius e a lista não tinha links. Nada para guardar.');
      return;
    }

    let achadas = 0;
    let vitrineSalvos = 0;

    for (const res of resultadosImportacao) {
      if (res.musicaAudius) {
        let m = res.musicaAudius;
        if (biblioteca.has(m.id)) {
          m = biblioteca.get(m.id);
        } else {
          try { await B.salvar(m); } catch {}
          biblioteca.set(m.id, m);
        }
        C.por(pl.ids, m.id);
        achadas++;
      } else if (res.item.link) {
        const info = { titulo: res.item.titulo || 'Link', autor: res.item.artista || '', capa: res.item.capa || null };
        const vitItem = Vitrine.paraItem(res.item.link, info);
        itensVitrine = itensVitrine.filter(x => x.id !== vitItem.id);
        itensVitrine.unshift(vitItem);
        vitrineSalvos++;
      }
    }

    if (itensVitrine.length > 50) itensVitrine.length = 50;
    gravar('vitrine', itensVitrine);
    guardarColecao();
    desenharColecao();
    aberta = pl.id;
    desenharColecao();

    $('blocoImportar').hidden = true;
    $('textoImportar').value = '';
    $('resultadoImportar').textContent = '';
    $('salvarImportar').hidden = true;

    avisoColecao(`Playlist "${pl.nome}" criada: ${C.contar(achadas)} do Audius.`
      + (vitrineSalvos ? ` ${vitrineSalvos} ${vitrineSalvos === 1 ? 'ficou' : 'ficaram'} em "Seus links" do Spotify/YouTube.` : ''));
  }

  $('salvarImportar').onclick = salvarImportacao;

  // ---------- sua coleção (etapa 3): curtidas, playlists e todas as músicas ----------
  // biblioteca = TODAS as músicas guardadas no aparelho (MP3 e Audius), pelo id.
  // A fila, as curtidas e as playlists são só listas de ids apontando para ela.
  const C = window.Colecao;
  const biblioteca = new Map();
  const curtidas = ler('curtidas', []).filter(x => typeof x === 'string');
  const playlists = C.arrumar(ler('playlists', []));
  let aberta = null;                       // qual lista está aberta na tela ('curtidas', 'todas' ou o id da playlist)
  const guardarColecao = () => { gravar('curtidas', curtidas); gravar('playlists', playlists); };
  const avisoColecao = t => { $('avisoColecao').textContent = t || ''; };

  const ICONE_LISTA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h11M4 11h11M4 16h7M18 5v11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="16" cy="17" r="2.5" fill="currentColor"/></svg>';
  const ICONE_TODAS = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/></svg>';
  const ICONE_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l12 7-12 7z" fill="currentColor"/></svg>';
  const ICONE_X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  const ICONE_CORACAO = document.querySelector('#curtir svg').outerHTML;

  // Cada lista da coleção, do jeito que a tela precisa
  function listasDaColecao() {
    const todas = [...biblioteca.values()].sort((a, b) => (a.criado || 0) - (b.criado || 0)).map(m => m.id);
    return [
      { chave: 'curtidas', nome: 'Curtidas', ids: curtidas, icone: ICONE_CORACAO, classe: 'curtidas' },
      ...playlists.map(p => ({ chave: p.id, nome: p.nome, ids: p.ids, icone: ICONE_LISTA, playlist: p })),
      { chave: 'todas', nome: 'Todas as músicas', ids: todas, icone: ICONE_TODAS },
    ];
  }

  function desenharColecao() {
    const ul = $('listas');
    ul.textContent = '';
    for (const l of listasDaColecao()) {
      const ids = l.ids.filter(id => biblioteca.has(id));
      const li = document.createElement('li');
      li.className = 'lista-item';
      const cab = document.createElement('div');
      cab.className = 'lista-cab';
      const ic = document.createElement('span');
      ic.className = 'lista-icone ' + (l.classe || '');
      ic.innerHTML = l.icone;
      const abrir = document.createElement('button');
      abrir.type = 'button';
      abrir.className = 'lista-abrir';
      abrir.setAttribute('aria-expanded', String(aberta === l.chave));
      const t = document.createElement('strong'); t.textContent = l.nome;            // nome digitado: sempre textContent
      const n = document.createElement('span'); n.textContent = C.contar(ids.length) + (aberta === l.chave ? ' · fechar' : ' · ver');
      abrir.append(t, n);
      abrir.onclick = () => { aberta = aberta === l.chave ? null : l.chave; desenharColecao(); };
      const tocar = document.createElement('button');
      tocar.type = 'button';
      tocar.className = 'lista-tocar';
      tocar.innerHTML = ICONE_PLAY;
      tocar.disabled = !ids.length;
      tocar.setAttribute('aria-label', 'Tocar ' + l.nome);
      tocar.onclick = () => tocarLista(ids, l.nome);
      cab.append(ic, abrir, tocar);
      li.append(cab);
      if (aberta === l.chave) li.append(corpoDaLista(l, ids));
      ul.append(li);
    }
  }

  // As músicas de uma lista aberta: tocar a partir de uma, ou tirar da lista
  function corpoDaLista(l, ids) {
    const corpo = document.createElement('div');
    corpo.className = 'lista-corpo';
    if (!ids.length) {
      const p = document.createElement('p');
      p.className = 'lista-vazia';
      p.textContent = l.chave === 'curtidas' ? 'Toque no coração de uma música para ela aparecer aqui.'
        : l.chave === 'todas' ? 'Nenhuma música guardada ainda.'
        : 'Playlist vazia. Toque em "Playlist", embaixo da música que está tocando, para pôr músicas aqui.';
      corpo.append(p);
    } else {
      const ol = document.createElement('ol');
      ol.className = 'lista';
      ids.forEach((id, k) => {
        const m = biblioteca.get(id);
        const item = document.createElement('li');
        item.className = 'faixa' + (atual() && atual().id === id ? ' atual' : '');
        const capa = document.createElement('button');
        capa.type = 'button'; capa.className = 'faixa-capa';
        capa.setAttribute('aria-label', 'Tocar ' + m.titulo);
        preencherCapa(capa, m);
        const texto = document.createElement('button');
        texto.type = 'button'; texto.className = 'faixa-texto';
        const t = document.createElement('strong'); t.textContent = m.titulo;
        const a = document.createElement('span'); a.textContent = (m.artista || 'Artista desconhecido') + (m.fonte === 'audius' ? ' · Audius' : m.fonte === 'archive' ? ' · Archive' : '');
        texto.append(t, a);
        capa.onclick = texto.onclick = () => tocarLista(ids, l.nome, k);
        const tempo = document.createElement('span');
        tempo.className = 'faixa-tempo';
        tempo.textContent = m.duracao ? N.formatarTempo(m.duracao) : '';
        const x = document.createElement('button');
        x.type = 'button'; x.className = 'botao-icone faixa-tirar';
        x.innerHTML = ICONE_X;
        const rotulo = l.chave === 'todas' ? 'Apagar do aparelho' : l.chave === 'curtidas' ? 'Descurtir' : 'Tirar da playlist';
        x.title = rotulo;
        x.setAttribute('aria-label', rotulo + ': ' + m.titulo);
        x.onclick = () => tirarDaLista(l, m);
        item.append(capa, texto, tempo, x);
        ol.append(item);
      });
      corpo.append(ol);
    }
    if (l.playlist) {
      const rod = document.createElement('div');
      rod.className = 'lista-rodape';
      const apagar = document.createElement('button');
      apagar.type = 'button'; apagar.className = 'link-perigo';
      apagar.textContent = 'Apagar a playlist';
      apagar.onclick = () => {
        if (!confirm(`Apagar a playlist "${l.nome}"? As músicas continuam guardadas em "Todas as músicas".`)) return;
        playlists.splice(playlists.indexOf(l.playlist), 1);
        aberta = null;
        guardarColecao(); desenharColecao();
        avisoColecao(`Playlist "${l.nome}" apagada.`);
      };
      rod.append(apagar);
      corpo.append(rod);
    }
    return corpo;
  }

  async function tirarDaLista(l, m) {
    if (l.chave === 'curtidas') { C.tirar(curtidas, m.id); avisoColecao(`"${m.titulo}" saiu das curtidas.`); }
    else if (l.playlist) { C.tirar(l.playlist.ids, m.id); avisoColecao(`"${m.titulo}" saiu de "${l.nome}".`); }
    else {
      // "Todas as músicas": apaga do aparelho de verdade (sai também da fila, das curtidas e das playlists)
      if (!confirm(`Apagar "${m.titulo}" do aparelho? Ela sai também da fila, das curtidas e das playlists.`)) return;
      const i = musicas.findIndex(x => x.id === m.id);
      if (i >= 0) tirarDaFila(i, true);
      try { await B.apagar(m.id); } catch { }
      biblioteca.delete(m.id);
      if (capas.has(m.id)) { URL.revokeObjectURL(capas.get(m.id)); capas.delete(m.id); }
      C.esquecer(m.id, curtidas, playlists);
      avisoColecao(`"${m.titulo}" foi apagada do aparelho.`);
    }
    guardarColecao();
    desenharColecao();
    desenharAcoes();
  }

  // Tocar uma lista: ela vira a fila, começando pela música "inicio"
  function tocarLista(ids, nome, inicio = 0) {
    const novas = ids.map(id => biblioteca.get(id)).filter(Boolean);
    if (!novas.length) return;
    musicas = novas;
    pos = -1;
    ordem = musicas.map((_, i) => i);
    if (aleatorio) ordem = N.embaralhar(musicas.length, inicio);
    guardarFila();
    desenharFila();
    mostrarAba('fila');
    carregar(ordem.indexOf(inicio));
    aviso(`Tocando "${nome}" (${C.contar(musicas.length)}).`);
  }

  // Botões embaixo da música que está tocando
  function desenharAcoes() {
    const m = atual();
    const curtida = !!m && curtidas.includes(m.id);
    $('curtir').disabled = !m || !!radio;
    $('porNaPlaylist').disabled = !m || !!radio;
    desenharBotaoBaixar();
    $('curtir').setAttribute('aria-pressed', String(curtida));
    $('curtir').querySelector('span').textContent = curtida ? 'Curtida' : 'Curtir';
    $('curtir').setAttribute('aria-label', curtida ? 'Descurtir esta música' : 'Curtir esta música');
  }
  $('curtir').onclick = () => {
    const m = atual();
    if (!m) return;
    const ficou = C.alternar(curtidas, m.id);
    guardarColecao(); desenharAcoes(); desenharColecao();
    aviso(ficou ? `"${m.titulo}" foi para as curtidas.` : `"${m.titulo}" saiu das curtidas.`);
  };

  // Nova playlist (na coleção)
  function criarPlaylist(nome, comMusica) {
    const pl = C.criar(playlists, nome);
    if (!pl) return null;
    if (comMusica) C.por(pl.ids, comMusica.id);
    guardarColecao(); desenharColecao();
    return pl;
  }
  $('novaPlaylist').onclick = () => { $('novaLinha').hidden = !$('novaLinha').hidden; if (!$('novaLinha').hidden) $('nomePlaylist').focus(); };
  const criarDaColecao = () => {
    const pl = criarPlaylist($('nomePlaylist').value);
    if (!pl) { avisoColecao('Escreva um nome para a playlist.'); return; }
    $('nomePlaylist').value = '';
    $('novaLinha').hidden = true;
    aberta = pl.id;
    desenharColecao();
    avisoColecao(`Playlist "${pl.nome}" criada.`);
  };
  $('criarPlaylist').onclick = criarDaColecao;
  $('nomePlaylist').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); criarDaColecao(); } });

  // Janelinha "Pôr na playlist" (para a música que está tocando)
  function desenharDialogo() {
    const m = atual();
    $('dialogoMusica').textContent = m ? m.titulo + (m.artista ? ' · ' + m.artista : '') : '';
    const ul = $('dialogoLista');
    ul.textContent = '';
    if (!playlists.length) {
      const li = document.createElement('li');
      li.className = 'lista-vazia';
      li.textContent = 'Você ainda não tem playlists. Crie a primeira aqui embaixo.';
      ul.append(li);
    }
    playlists.forEach(pl => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      const ja = pl.ids.includes(m.id);
      b.className = ja ? 'ja' : '';
      const nome = document.createElement('span'); nome.textContent = pl.nome;
      const marca = document.createElement('span'); marca.textContent = ja ? '✓ já está' : C.contar(pl.ids.filter(id => biblioteca.has(id)).length);
      b.append(nome, marca);
      b.onclick = () => {
        if (pl.ids.includes(m.id)) C.tirar(pl.ids, m.id); else C.por(pl.ids, m.id);
        guardarColecao(); desenharDialogo(); desenharColecao();
      };
      li.append(b);
      ul.append(li);
    });
  }
  $('porNaPlaylist').onclick = () => { if (!atual()) return; desenharDialogo(); $('dialogoPlaylist').showModal(); };
  $('fecharDialogo').onclick = () => $('dialogoPlaylist').close();
  $('dialogoPlaylist').addEventListener('click', e => { if (e.target === $('dialogoPlaylist')) $('dialogoPlaylist').close(); });
  const criarDoDialogo = () => {
    const pl = criarPlaylist($('nomeNoDialogo').value, atual());
    if (!pl) return;
    $('nomeNoDialogo').value = '';
    desenharDialogo();
  };
  $('criarNoDialogo').onclick = criarDoDialogo;
  $('nomeNoDialogo').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); criarDoDialogo(); } });

  // ---------- começar: traz a fila guardada no navegador ----------
  async function iniciar() {
    desenharBotoes();
    mostrarAba(aba);
    mostrarEstacao(estacao, false);
    let guardadas = [];
    try { guardadas = await B.listar(); }
    catch { aviso('Este navegador não deixa guardar músicas (modo anônimo?). Dá para tocar, mas a fila some ao fechar.'); }
    guardadas.forEach(m => biblioteca.set(m.id, m));
    // a fila guardada (ids); quem ainda não tinha fila (versão antiga) recebe todas as músicas
    const filaIds = ler('fila', null);
    musicas = Array.isArray(filaIds) ? filaIds.map(id => biblioteca.get(id)).filter(Boolean)
      : guardadas.sort((a, b) => (a.criado || 0) - (b.criado || 0));
    desenharColecao();
    ordem = musicas.map((_, i) => i);
    if (aleatorio) ordem = N.embaralhar(musicas.length, -1);
    desenharFila();
    // volta para a música e o ponto em que você parou (sem tocar sozinho)
    const i = musicas.findIndex(m => m.id === ler('atual', null));
    if (i >= 0) {
      if (aleatorio) ordem = N.embaralhar(musicas.length, i);
      carregar(ordem.indexOf(i), false, ler('tempo', 0));
    } else if (musicas.length) carregar(0, false);
    else desenharTocando();
    desenharTempo();
    desenharFavoritasRadio();
  }
  iniciar();

  // funciona sem internet depois da primeira visita (service worker)
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
  }

  // para os testes automáticos conseguirem adicionar arquivos
  window.Radiola = { adicionar, adicionarAudius, adicionarDaInternet, mostrarEstacao, estado: () => ({ musicas: musicas.map(m => ({ titulo: m.titulo, artista: m.artista, duracao: m.duracao })), ordem, pos, tocando: !audio.paused }) };
})();
