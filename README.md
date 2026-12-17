# Radiola

Meu app de música. Funciona no navegador, no PC e no celular.

O nome vem da radiola antiga, que juntava rádio e toca-discos num móvel só. A ideia é a mesma: juntar várias fontes de música num lugar só.

## O que já faz
- Toca as músicas que estão no meu aparelho
- Músicas grátis e inteiras do Audius e do Internet Archive
- Rádios ao vivo
- Abre links do YouTube, Spotify, Deezer, SoundCloud, Apple Music, Mixcloud e Bandcamp (até os links curtos do celular)
- Mostra a letra da música, se eu ligar o botão
- Muda a velocidade e faz uma transição suave entre as músicas
- Baixa músicas do Audius e do Archive para ouvir sem internet
- Fila, aleatório, repetir, playlists e curtidas
- Dá para instalar no celular como aplicativo

## O que vem depois
- Virar um app de Android de verdade (APK)

## Como rodar
Na pasta do projeto:

```
python -m http.server 8000
```

Depois é só abrir http://localhost:8000

Para rodar os testes: `node teste.js`
