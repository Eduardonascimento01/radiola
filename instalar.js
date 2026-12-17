// instalar.js: mostra o aviso "Instalar a Radiola" quando o navegador deixa instalar.
// No iPhone não existe botão automático, então o aviso explica o caminho.
(() => {
  const aviso = document.getElementById('aviso-instalar');
  if (!aviso) return;
  const CHAVE = 'radiola:aviso-instalar-dispensado';

  // Já está aberta como app (pelo ícone)? Então não precisa de aviso.
  const jaEhApp = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  let dispensou = false;
  try { dispensou = localStorage.getItem(CHAVE) === 'sim'; } catch { /* modo privado */ }
  if (jaEhApp || dispensou) return;

  const sim = document.getElementById('aviso-instalar-sim');
  const nao = document.getElementById('aviso-instalar-nao');
  const iphone = document.getElementById('aviso-instalar-iphone');
  const comum = document.getElementById('aviso-instalar-comum');
  let pedido = null;
  const fechar = () => { aviso.hidden = true; };

  // Android e PC (Chrome, Edge): o navegador avisa que dá para instalar.
  // Guardamos o pedido e só usamos quando a pessoa tocar em Instalar.
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    pedido = e;
    sim.hidden = false; comum.hidden = false; iphone.hidden = true;
    aviso.hidden = false;
  });
  sim.addEventListener('click', async () => {
    if (!pedido) return;
    pedido.prompt();            // abre a janela oficial do navegador
    await pedido.userChoice;
    pedido = null;
    fechar();
  });
  window.addEventListener('appinstalled', fechar);

  // iPhone e iPad (Safari): explica o caminho pelo Compartilhar.
  const ehIphone = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ehIphone) { sim.hidden = true; comum.hidden = true; iphone.hidden = false; aviso.hidden = false; }

  nao.addEventListener('click', () => {
    try { localStorage.setItem(CHAVE, 'sim'); } catch { /* modo privado */ }
    fechar();
  });
})();
