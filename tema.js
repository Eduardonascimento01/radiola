// tema.js: aplica o tema salvo antes de desenhar a tela (evita "piscar" de claro para escuro).
// Fica num arquivo (e não dentro do index.html) para a regra de segurança (CSP) só aceitar código vindo de arquivos do site.
try { const t = localStorage.getItem('radiola:tema'); if (t) document.documentElement.dataset.tema = t; } catch { }
