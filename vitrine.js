// vitrine.js: estações Vitrine (YouTube, Spotify, Deezer, SoundCloud, Apple Music, Mixcloud, Bandcamp, Audius, Archive e arquivos) do Radiola.
// A pessoa cola um link e o player OFICIAL deles toca dentro da Radiola (o som vem deles).
// Segurança: o endereço do player é montado só com o código já conferido, nunca com o texto colado.
(function (raiz) {
  'use strict';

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

  const ENTREGADOR = 'https://leitor-entregador.eduardonascimento01.workers.dev';

  // Recebe um link colado e devolve os dados se for válido, ou null
  function lerLink(texto) {
    if (!texto || typeof texto !== 'string') return null;
    texto = texto.trim();
    if (!texto) return null;

    // Spotify URI (spotify:tipo:id)
    const uriMatch = texto.match(/^spotify:(track|album|playlist|artist|episode|show):([A-Za-z0-9]{22})$/i);
    if (uriMatch) {
      return { fonte: 'spotify', tipo: uriMatch[1].toLowerCase(), codigo: uriMatch[2], lista: null };
    }

    try {
      const url = new URL(texto);
      const host = url.hostname.toLowerCase();
      const path = url.pathname;

      if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;

      // Links curtos
      const hostsCurtos = ['spotify.link', 'www.spotify.link', 'spotify.app.link', 'www.spotify.app.link', 'link.deezer.com', 'www.link.deezer.com', 'deezer.page.link', 'www.deezer.page.link', 'on.soundcloud.com', 'www.on.soundcloud.com'];
      if (hostsCurtos.includes(host)) {
        return { curto: true, url: url.href };
      }

      // MP3 direto (apenas https)
      if (url.protocol === 'https:') {
        const pathLower = path.toLowerCase();
        if (pathLower.endsWith('.mp3') || pathLower.endsWith('.m4a') || pathLower.endsWith('.ogg') || pathLower.endsWith('.opus') || pathLower.endsWith('.wav') || pathLower.endsWith('.flac')) {
          const partesNome = path.split('/').filter(Boolean);
          const arquivoComExt = partesNome[partesNome.length - 1] || 'audio.mp3';
          const nome = decodeURIComponent(arquivoComExt.replace(/\.[^/.]+$/, ''));
          return { especial: 'arquivo', url: url.href, nome };
        }
      }

      // Audius
      if (host === 'audius.co' || host === 'www.audius.co') {
        const segs = path.split('/').filter(Boolean);
        if (segs.length === 2 && segs.every(s => /^[A-Za-z0-9_-]{1,100}$/.test(s))) {
          return { especial: 'audius', url: url.href };
        }
      }

      // Archive
      if (host === 'archive.org' || host === 'www.archive.org') {
        if (path.startsWith('/details/')) {
          const identifier = path.split('/')[2];
          if (identifier && /^[A-Za-z0-9._-]{1,120}$/.test(identifier)) {
            return { especial: 'archive', identifier };
          }
        }
      }

      // Bandcamp
      if (host.endsWith('.bandcamp.com')) {
        const artista = host.slice(0, -13);
        if (/^[a-z0-9-]{1,100}$/.test(artista)) {
          const segs = path.split('/').filter(Boolean);
          if (segs.length === 2 && ['album', 'track'].includes(segs[0].toLowerCase())) {
            const tipo = segs[0].toLowerCase();
            const nomeAlbum = segs[1];
            if (/^[a-z0-9-]{1,100}$/.test(nomeAlbum)) {
              // pagina sem query params / hash
              const pagina = 'https://' + host + '/'+ tipo + '/' + nomeAlbum;
              return { fonte: 'bandcamp', tipo, codigo: null, pagina };
            }
          }
        }
      }

      if (host === 'deezer.com' || host === 'www.deezer.com') {
        const segs = path.split('/').filter(Boolean);
        let pais = null;
        let tipoIdx = 0;
        if (segs.length >= 2 && /^[a-z]{2}$/i.test(segs[0])) {
          pais = segs[0].toLowerCase();
          tipoIdx = 1;
        }
        if (segs.length >= tipoIdx + 2) {
          const tipo = segs[tipoIdx].toLowerCase();
          const codigo = segs[tipoIdx + 1];
          const tiposValidos = ['track', 'album', 'playlist', 'artist', 'episode', 'show'];
          if (tiposValidos.includes(tipo) && /^\d{1,20}$/.test(codigo)) {
            return { fonte: 'deezer', tipo, codigo, lista: null, ...(pais ? { pais } : {}) };
          }
        }
      }

      if (host === 'soundcloud.com' || host === 'www.soundcloud.com' || host === 'm.soundcloud.com') {
        const segs = path.split('/').filter(Boolean);
        if (segs.length === 2 || (segs.length === 3 && segs[1].toLowerCase() === 'sets')) {
          const validoPartes = segs.every(s => /^[A-Za-z0-9_-]{1,100}$/.test(s));
          if (validoPartes) {
            const tipo = segs.length === 3 ? 'playlist' : 'track';
            const codigo = segs.join('/');
            return { fonte: 'soundcloud', tipo, codigo, lista: null };
          }
        }
      }

      if (host === 'mixcloud.com' || host === 'www.mixcloud.com' || host === 'm.mixcloud.com') {
        const segs = path.split('/').filter(Boolean);
        if (segs.length === 2 && segs.every(s => /^[A-Za-z0-9_-]{1,100}$/.test(s))) {
          const codigo = segs.join('/');
          return { fonte: 'mixcloud', tipo: 'show', codigo, lista: null };
        }
      }

      if (host === 'music.apple.com') {
        const segs = path.split('/').filter(Boolean);
        if (segs.length >= 4 && /^[a-z]{2}$/i.test(segs[0])) {
          const pais = segs[0].toLowerCase();
          const tipoRaw = segs[1].toLowerCase();
          const tipo = tipoRaw === 'song' ? 'song' : tipoRaw === 'album' ? 'album' : tipoRaw === 'playlist' ? 'playlist' : null;
          const id = segs[3];
          if (tipo && /^[A-Za-z0-9._-]{1,60}$/.test(id)) {
            const iParam = url.searchParams.get('i');
            const lista = iParam && /^\d+$/.test(iParam) ? iParam : null;
            return { fonte: 'apple', tipo, codigo: id, lista, pais };
          }
        }
      }

      if (host === 'youtu.be' || host === 'www.youtu.be') {
        const codigo = path.slice(1);
        if (/^[A-Za-z0-9_-]{11}$/.test(codigo)) {
          return { fonte: 'youtube', tipo: 'video', codigo, lista: null };
        }
      }

      if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)) {
        const v = url.searchParams.get('v');
        const list = url.searchParams.get('list');
        const lista = list && /^[A-Za-z0-9_-]{10,64}$/.test(list) ? list : null;

        if (path === '/watch' && v && /^[A-Za-z0-9_-]{11}$/.test(v)) {
          return { fonte: 'youtube', tipo: 'video', codigo: v, lista };
        }
        if (path === '/playlist') {
          const codigo = url.searchParams.get('list');
          if (codigo && /^[A-Za-z0-9_-]{10,64}$/.test(codigo)) {
            return { fonte: 'youtube', tipo: 'playlist', codigo, lista: null };
          }
        }
        if (path.startsWith('/shorts/') || path.startsWith('/embed/') || path.startsWith('/live/')) {
          const codigo = path.split('/')[2];
          if (codigo && /^[A-Za-z0-9_-]{11}$/.test(codigo)) {
            return { fonte: 'youtube', tipo: 'video', codigo, lista };
          }
        }
      }

      if (host === 'open.spotify.com') {
        const segmentos = path.split('/').filter(Boolean);
        if (segmentos[0] && segmentos[0].startsWith('intl-')) {
          segmentos.shift();
        }
        if (segmentos.length >= 2) {
          const tipo = segmentos[0].toLowerCase();
          const codigo = segmentos[1];
          const tiposValidos = ['track', 'album', 'playlist', 'artist', 'episode', 'show'];
          if (tiposValidos.includes(tipo) && /^[A-Za-z0-9]{22}$/.test(codigo)) {
            return { fonte: 'spotify', tipo, codigo, lista: null };
          }
        }
      }
    } catch {
      return null;
    }

    return null;
  }

  // Confere um item guardado no aparelho antes de usar (código e tipo no formato certo)
  function valido(item) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string') return false;
    const lista = item.lista == null || /^[A-Za-z0-9_-]{10,64}$/.test(item.lista) || /^\d+$/.test(item.lista);
    const pais = item.pais == null || /^[a-z]{2}$/.test(item.pais);
    if (!pais || !lista) return false;

    if (item.fonte === 'youtube') {
      if (item.tipo === 'video') return /^[A-Za-z0-9_-]{11}$/.test(item.codigo);
      if (item.tipo === 'playlist') return /^[A-Za-z0-9_-]{10,64}$/.test(item.codigo);
      return false;
    }
    if (item.fonte === 'spotify') {
      return ['track', 'album', 'playlist', 'artist', 'episode', 'show'].includes(item.tipo) && /^[A-Za-z0-9]{22}$/.test(item.codigo);
    }
    if (item.fonte === 'deezer') {
      return ['track', 'album', 'playlist', 'artist', 'episode', 'show'].includes(item.tipo) && /^\d{1,20}$/.test(item.codigo);
    }
    if (item.fonte === 'soundcloud') {
      if (!['track', 'playlist'].includes(item.tipo) || typeof item.codigo !== 'string') return false;
      const partes = item.codigo.split('/');
      if (partes.length !== 2 && partes.length !== 3) return false;
      if (partes.length === 3 && partes[1].toLowerCase() !== 'sets') return false;
      return partes.every(p => /^[A-Za-z0-9_-]{1,100}$/.test(p));
    }
    if (item.fonte === 'mixcloud') {
      if (item.tipo !== 'show' || typeof item.codigo !== 'string') return false;
      const partes = item.codigo.split('/');
      if (partes.length !== 2) return false;
      return partes.every(p => /^[A-Za-z0-9_-]{1,100}$/.test(p));
    }
    if (item.fonte === 'bandcamp') {
      if (!['album', 'track'].includes(item.tipo) || typeof item.codigo !== 'string') return false;
      if (item.pagina != null && !/^https:\/\/[a-z0-9-]{1,100}\.bandcamp\.com\/(album|track)\/[a-z0-9-]{1,100}$/.test(item.pagina)) return false;
      return /^\d{1,20}$/.test(item.codigo);
    }
    if (item.fonte === 'apple') {
      return ['song', 'album', 'playlist'].includes(item.tipo) && /^[A-Za-z0-9._-]{1,60}$/.test(item.codigo);
    }
    return false;
  }

  // Monta o endereço do iframe para o player oficial
  function enderecoDoPlayer(item) {
    if (item.fonte === 'youtube') {
      if (item.tipo === 'playlist') {
        return 'https://www.youtube-nocookie.com/embed/videoseries?list=' + item.codigo;
      }
      return 'https://www.youtube-nocookie.com/embed/' + item.codigo + (item.lista ? '?list=' + item.lista : '');
    }
    if (item.fonte === 'spotify') {
      return 'https://open.spotify.com/embed/' + item.tipo + '/' + item.codigo;
    }
    if (item.fonte === 'deezer') {
      return 'https://widget.deezer.com/widget/dark/' + item.tipo + '/' + item.codigo;
    }
    if (item.fonte === 'soundcloud') {
      return 'https://w.soundcloud.com/player/?url=' + encodeURIComponent('https://soundcloud.com/' + item.codigo) + '&visual=false&show_comments=false';
    }
    if (item.fonte === 'mixcloud') {
      return 'https://player-widget.mixcloud.com/widget/iframe/?hide_cover=1&light=0&feed=' + encodeURIComponent('/' + item.codigo + '/');
    }
    if (item.fonte === 'bandcamp') {
      return 'https://bandcamp.com/EmbeddedPlayer/' + item.tipo + '=' + item.codigo + '/size=large/bgcol=221913/linkcol=f2a541/tracklist=' + (item.tipo === 'album' ? 'true' : 'false') + '/transparent=true/';
    }
    if (item.fonte === 'apple') {
      return 'https://embed.music.apple.com/' + (item.pais || 'us') + '/' + item.tipo + '/' + item.codigo + (item.lista ? '?i=' + item.lista : '');
    }
    return '';
  }

  // Define a altura do player conforme a fonte e o tipo
  function alturaDoPlayer(item) {
    if (item.fonte === 'spotify') {
      if (item.tipo === 'track' || item.tipo === 'episode') return 152;
      return 352;
    }
    if (item.fonte === 'deezer') {
      if (item.tipo === 'track' || item.tipo === 'episode') return 150;
      return 380;
    }
    if (item.fonte === 'soundcloud') {
      if (item.tipo === 'track') return 166;
      return 400;
    }
    if (item.fonte === 'mixcloud') {
      return 120;
    }
    if (item.fonte === 'bandcamp') {
      if (item.tipo === 'track') return 120;
      return 470;
    }
    if (item.fonte === 'apple') {
      if (item.tipo === 'song' || item.lista) return 175;
      return 450;
    }
    return null; // YouTube usa o CSS com proporção 16:9
  }

  function tocaSoPrevia(item) {
    return ['spotify', 'deezer', 'apple'].includes(item.fonte);
  }

  function linkOriginal(item) {
    if (!item) return '';
    if (item.fonte === 'spotify') {
      return 'https://open.spotify.com/' + item.tipo + '/' + item.codigo;
    }
    if (item.fonte === 'youtube') {
      if (item.tipo === 'playlist') {
        return 'https://www.youtube.com/playlist?list=' + item.codigo;
      }
      return 'https://www.youtube.com/watch?v=' + item.codigo + (item.lista ? '&list=' + item.lista : '');
    }
    if (item.fonte === 'deezer') {
      return 'https://www.deezer.com/' + item.tipo + '/' + item.codigo;
    }
    if (item.fonte === 'soundcloud') {
      return 'https://soundcloud.com/' + item.codigo;
    }
    if (item.fonte === 'mixcloud') {
      return 'https://www.mixcloud.com/' + item.codigo + '/';
    }
    if (item.fonte === 'bandcamp') {
      return item.pagina || '';
    }
    if (item.fonte === 'apple') {
      return 'https://music.apple.com/' + (item.pais || 'us') + '/' + item.tipo + '/' + item.codigo;
    }
    return '';
  }

  function lerBandcamp(html) {
    if (!html || typeof html !== 'string') return null;
    // 1. bc-page-properties
    const mProp = html.match(/<meta\s+name=["']bc-page-properties["']\s+content=["']([\s\S]*?)["']/i);
    if (mProp) {
      try {
        let content = mProp[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&');
        const json = JSON.parse(content);
        const itemType = json.item_type; // 'a' = album, 't' = track
        const itemId = String(json.item_id || '');
        if (/^\d{1,20}$/.test(itemId)) {
          const tipo = itemType === 'a' ? 'album' : itemType === 't' ? 'track' : null;
          if (tipo) return { tipo, codigo: itemId };
        }
      } catch {}
    }

    // 2. og:video
    const mOg = html.match(/<meta\s+property=["']og:video["']\s+content=["']([^"']+)["']/i);
    if (mOg) {
      const vidUrl = mOg[1];
      const matchAlbum = vidUrl.match(/\/album=(\d{1,20})/);
      if (matchAlbum && /^\d{1,20}$/.test(matchAlbum[1])) {
        return { tipo: 'album', codigo: matchAlbum[1] };
      }
      const matchTrack = vidUrl.match(/\/track=(\d{1,20})/);
      if (matchTrack && /^\d{1,20}$/.test(matchTrack[1])) {
        return { tipo: 'track', codigo: matchTrack[1] };
      }
    }

    return null;
  }

  async function abrirLinkCurto(url) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 12000);
      const res = await fetch(ENTREGADOR + '/?url=' + encodeURIComponent(url), { signal: ctrl.signal });
      clearTimeout(t);
      if (!res.ok) {
        if (res.body && res.body.cancel) res.body.cancel();
        return null;
      }
      const final = res.headers.get('X-Endereco-Final') || '';
      const tipoResp = res.headers.get('X-Tipo') || '';
      const largar = () => { if (res.body && res.body.cancel) res.body.cancel().catch(() => {}); };

      if (final && final.includes('deezer-links-404')) { largar(); return null; }

      if (final) {
        const parsed = lerLink(final);
        if (parsed && !parsed.curto) { largar(); return parsed; }
      }

      if (!tipoResp.includes('html')) { largar(); return null; }
      {
        // o endereço final não bastou: procura o link "de verdade" dentro da página
        const htmlText = await res.text();
        const trecho = htmlText.slice(0, 300000);
        const mOgUrl = trecho.match(/<meta\s+property=["']og:url["']\s+content=["']([^"']+)["']/i);
        if (mOgUrl) {
          const parsed = lerLink(mOgUrl[1].replace(/&amp;/g, '&'));
          if (parsed && !parsed.curto) return parsed;
        }
        const mCan = trecho.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']+)["']/i);
        if (mCan) {
          const parsed = lerLink(mCan[1].replace(/&amp;/g, '&'));
          if (parsed && !parsed.curto) return parsed;
        }
      }
    } catch {}
    return null;
  }

  async function descobrirBandcamp(link) {
    if (!link || !link.pagina) return null;
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 12000);
      const res = await fetch(ENTREGADOR + '/?url=' + encodeURIComponent(link.pagina), { signal: ctrl.signal });
      clearTimeout(t);
      if (!res.ok) {
        if (res.body && res.body.cancel) res.body.cancel();
        return null;
      }
      const html = await res.text();
      const info = lerBandcamp(html.slice(0, 300000));
      if (info && info.codigo) {
        return { ...link, tipo: info.tipo, codigo: info.codigo };
      }
    } catch {}
    return null;
  }

  // Busca o título, autor e capa usando oEmbed (com limite de tempo de 12 s)
  async function buscarInfo(item) {
    let urlNormal = '';
    if (item.fonte === 'youtube') {
      if (item.tipo === 'playlist') {
        urlNormal = 'https://www.youtube.com/playlist?list=' + item.codigo;
      } else {
        urlNormal = 'https://www.youtube.com/watch?v=' + item.codigo + (item.lista ? '&list=' + item.lista : '');
      }
    } else if (item.fonte === 'spotify') {
      urlNormal = 'https://open.spotify.com/' + item.tipo + '/' + item.codigo;
    } else if (item.fonte === 'soundcloud') {
      urlNormal = 'https://soundcloud.com/' + item.codigo;
    } else if (item.fonte === 'mixcloud') {
      urlNormal = 'https://www.mixcloud.com/' + item.codigo + '/';
    } else if (item.fonte === 'bandcamp') {
      return { titulo: item.tipo === 'album' ? 'Bandcamp: álbum' : 'Bandcamp: música', autor: '', capa: null };
    } else if (item.fonte === 'deezer') {
      return { titulo: 'Deezer: ' + (tiposPt[item.tipo] || item.tipo), autor: '', capa: null };
    } else if (item.fonte === 'apple') {
      return { titulo: 'Apple Music: ' + (item.lista ? 'música' : (tiposPt[item.tipo] || item.tipo)), autor: '', capa: null };
    } else {
      return { titulo: 'Outro app', autor: '', capa: null };
    }

    if (item.fonte === 'mixcloud') {
      const oembedUrl = 'https://app.mixcloud.com/oembed/?format=json&url=' + encodeURIComponent(urlNormal);
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 12000);
        const res = await fetch(oembedUrl, { signal: ctrl.signal });
        clearTimeout(t);
        if (!res.ok) throw new Error();
        const dados = await res.json();
        let capa = dados.thumbnail_url;
        if (!capa || typeof capa !== 'string' || !capa.startsWith('https://')) capa = null;
        return {
          titulo: dados.title || 'Mixcloud',
          autor: dados.author_name || '',
          capa
        };
      } catch {
        return { titulo: 'Mixcloud: podcast', autor: '', capa: null };
      }
    }

    const oembedUrl = (item.fonte === 'youtube' ? 'https://www.youtube.com/oembed?format=json&url=' : item.fonte === 'soundcloud' ? 'https://soundcloud.com/oembed?format=json&url=' : 'https://open.spotify.com/oembed?url=') + encodeURIComponent(urlNormal);

    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 12000);
      const res = await fetch(oembedUrl, { signal: ctrl.signal });
      clearTimeout(t);
      if (!res.ok) throw new Error();
      const dados = await res.json();
      let capa = dados.thumbnail_url;
      if (!capa || typeof capa !== 'string' || !capa.startsWith('https://')) capa = null;
      return {
        titulo: dados.title || (item.fonte === 'youtube' ? 'Vídeo do YouTube' : item.fonte === 'soundcloud' ? 'SoundCloud' : 'Spotify'),
        autor: dados.author_name || '',
        capa
      };
    } catch {
      const prefixo = item.fonte === 'youtube' ? 'YouTube' : item.fonte === 'soundcloud' ? 'SoundCloud' : 'Spotify';
      return {
        titulo: prefixo + ': ' + (tiposPt[item.tipo] || item.tipo),
        autor: '',
        capa: null
      };
    }
  }

  // Cria o objeto para guardar na lista de itens recentes
  function paraItem(link, info) {
    const id = 'vi-' + link.fonte + '-' + link.tipo + '-' + link.codigo + (link.lista ? '-' + link.lista : '') + (link.pais ? '-' + link.pais : '') + (link.pagina ? '-' + link.pagina : '');
    return {
      id,
      fonte: link.fonte,
      tipo: link.tipo,
      codigo: link.codigo,
      lista: link.lista,
      ...(link.pais ? { pais: link.pais } : {}),
      ...(link.pagina ? { pagina: link.pagina } : {}),
      titulo: info.titulo,
      autor: info.autor,
      capa: info.capa,
      criado: Date.now()
    };
  }

  const api = {
    lerLink,
    valido,
    enderecoDoPlayer,
    alturaDoPlayer,
    tocaSoPrevia,
    linkOriginal,
    lerBandcamp,
    abrirLinkCurto,
    descobrirBandcamp,
    buscarInfo,
    paraItem
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.Vitrine = api;
})(typeof window !== 'undefined' ? window : global);
