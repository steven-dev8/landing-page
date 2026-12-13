# Steven — Portfólio

Portfólio em React e Vite, com abertura animada, título RESONANCE em 3D e seção About. O header inclui About, Projects, Entertainment e Contact; Projects tem cinco cards provisórios; Entertainment e Contact ainda aguardam conteúdo.

## Desenvolvimento

```sh
npm install
npm run dev
```

## Produção

```sh
npm run build
npm run preview
```

A fonte Inter Variable é servida localmente via Fontsource. A intensidade do ruído pode ser ajustada em `--grain-opacity` no arquivo `src/styles.css`. A textura PNG é estática e não intercepta cliques.

Os links exibem um marcador e um brilho azul crescente no hover e no foco de teclado. O movimento é desativado quando a preferência de movimento reduzido está ativa.

As opções do header usam navegação por hash, com histórico nativo do navegador. O layout se adapta a telas pequenas e inclui foco visível, link para pular a navegação e suporte à preferência de movimento reduzido.

Textura de referência: `public/textures/noise-2.png`, obtida de https://ascension.pegassi.be/noise-2.png a pedido do usuário. Aplicada em duas camadas com deslocamento de 74px/106px e opacidade de 17,5%, conforme o site de referência.

## RESONANCE

O título na aba About usa geometria 3D real com Three.js, fonte vetorial Helvetiker, chanfros e material metálico prateado e geometria curvada em arco. A licença da fonte está em `src/assets/FONT-LICENSE.txt`. O módulo 3D é carregado separadamente da interface.

A cena renderiza ao redimensionar e ao mover o ponteiro em qualquer região da página, incluindo o header, parando quando estabiliza. Ao sair com o cursor ou alternar a guia, mantém a última inclinação. A posição também permanece ao navegar entre as abas internas; recarregar a página restaura a posição inicial. Movimento reduzido e dispositivos de toque mantêm a peça estática. Navegar para outra aba libera os recursos WebGL. Se WebGL falhar, permanece um título HTML estilizado.

Ajustes do material, profundidade e reflexos: `src/components/resonanceScene.js`. Enquadramento responsivo: `src/components/resonance.css`.

Teste da interação global e retenção da orientação: `node --test tests/resonancePointer.test.js`.


## Projects

A seção vem depois do About, na mesma página. O link Projects do header leva até `#projects` sem desmontar o About ou reiniciar a abertura.

O efeito é um carrossel horizontal controlado pela rolagem vertical: a seção permanece fixa com `position: sticky`, enquanto os cinco cards percorrem o espaço horizontal disponível. Ao subir a página, o movimento se inverte. Não há interceptação de wheel/touch nem reprodução automática. As setas permitem navegar entre os cards usando controles nativos de teclado e toque.

Os cinco cards ocupam a largura inteira da seção, com espaçamento de 4 px e cantos de 5 px. Cada card mede 30vw no desktop (três inteiros e parte do próximo), 40vw no tablet e 76vw no celular. O título PROJETO fica no canto superior esquerdo, a 8 px da borda.

O nome fica centralizado e sobe ao passar o mouse ou receber foco de teclado, revelando descrição e acessos. Em dispositivos sem hover, os detalhes ficam visíveis. Os textos ainda são provisórios; `website` e `repository` ficam nulos até receber URLs reais, exibindo Website/GitHub como indisponíveis (soon). Os dados ficam no array `projects` em `src/components/ProjectsSection.jsx`; `image` aceita uma captura de fundo opcional. O estilo fica em `src/components/projects.css`.

A distância é recalculada ao redimensionar a tela. Com movimento reduzido, os cinco cards formam uma grade estática (cinco, duas ou uma coluna conforme a largura), com detalhes visíveis e rolagem normal. A implementação usa React/CSS, sem novas dependências.

Validação: movimento inicial, intermediário e final, retorno do scroll, setas, âncora e navegação de outra aba para Projects, áreas de toque e ausência de rolagem horizontal em 1440×900, 390×844, 320×568, 768×1024 e 844×390. A lógica da progressão possui testes em `tests/projectsScroll.test.js`.

### Verificação do ajuste dos cinco cards

`GATE: OFF (no build active)` — o gate de construção Taste continua inativo. Build de produção e os quatro arquivos de testes existentes passaram. Capturas em Chromium de 1440×900 e 390×844 mostram a faixa sem margem lateral, cinco cards no percurso, espaçamento de 4 px e detalhes disponíveis no modo sem hover, sem erros de console registrados pelo capturador.

A checagem genérica rápida registrou 47 FAIL e 25 WARN para a página inteira. Incluem a fixação e altura variável do carrossel, recorte do próximo card, cards apenas com texto e nome maior que o rótulo da seção (escolhas deste pedido), ausência de CTA comercial e questões anteriores do About, hero, faixa, foco do main e análise do bundle Three.js. Contraste, áreas de toque e ausência de overflow da página passaram. Isso não representa aprovação integral do checker. O modo rápido não exercita o hover, e as capturas usam o estado sem hover do Chromium headless; a transição com ponteiro e a navegação por teclado ajustada não tiveram verificação manual nesta rodada.

A imagem de referência mencionada no pedido ainda não foi recebida. Nomes, descrições, imagens opcionais e URLs reais dos projetos continuam pendentes.

## Responsividade

- Em celulares, os quatro links ficam em duas colunas, com áreas de toque de pelo menos 44 px. Em telas horizontais a partir de 480 px de largura e até 600 px de altura, o header usa duas linhas compactas.
- O RESONANCE ajusta o enquadramento à largura e à altura disponíveis. Em celulares e tablets altos, a arte se distribui no espaço entre o header e a faixa.
- O About mantém duas colunas acima de 700 px e passa para uma abaixo disso. A foto considera a altura da tela para manter o nome junto dela.
- As linhas animadas são medidas novamente após mudanças de largura e carregamento da fonte. Os fades consideram a distância de rolagem restante para terminar mesmo no último parágrafo.
- A preferência por movimento reduzido mantém os elementos visíveis e estáticos. Falhas de criação do WebGL, compilação dos shaders ou perda do contexto mostram o título HTML.

Verificação de 10/12/2026 em Chromium:

| Formato | Tamanhos conferidos |
| --- | --- |
| Celular | 320×568, 390×844 |
| Celular horizontal | 480×320, 568×320, 844×390 |
| Tablet | 600×800, 768×1024, 1024×768 |
| Desktop | 1440×900, 1920×944 |

Foram conferidos transbordamento horizontal, sobreposição dos links, áreas de toque, faixa dentro da primeira tela, navegação por hash, recomposição das linhas após redimensionamento e conclusão do último fade. As capturas finais também foram inspecionadas com animações normais e movimento reduzido. A perda de contexto WebGL foi simulada e o título estático permaneceu visível.

Testes de lógica: `node --test tests/*.test.js` — 16 casos aprovados. Build de produção: `npm run build` — aprovado.

### Limites da revisão

A revisão cobre o conteúdo implementado: abertura, navegação, faixa, About e Projects. Os cinco projetos ainda têm conteúdo provisório; Entertainment e Contact são espaços vazios, e os textos do About continuam em lorem ipsum. A validação de layout usa Chromium com tamanhos emulados, não aparelhos físicos nem Safari/Firefox.

O verificador genérico do Taste também acusa escolhas intencionais desta referência: faixa contínua cortada nas bordas, recuos assimétricos, texto sob máscaras durante o fade, fixação da seção Projects durante a rolagem e ausência de CTA comercial. Seus alertas de palavras reservadas encontram tipos e diretivas internos do bundle do Three.js, não erros observados de compilação na cena. Esses resultados não equivalem a uma aprovação integral do checker. `GATE: OFF (no build active)` — não há um gate de construção Taste ativo neste repositório.

Permanecem os avisos já existentes do ambiente sobre a combinação Node/npm e o tamanho do módulo 3D no build.
