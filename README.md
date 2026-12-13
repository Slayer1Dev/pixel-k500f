# Pixel

Iluminação para **Machenike K500F-B81** e **Attack Shark X85 SONIX**, por [Slayer1Dev](https://github.com/Slayer1Dev).

![Tela do Pixel](docs/pixel.png)

## Baixar

**[Instalador para Windows](https://github.com/Slayer1Dev/pixel-k500f/releases/latest)** (não é assinado: se o Windows avisar, clique em **Mais informações → Executar assim mesmo**).

## Modos

- **Criar:** desenho, animação em quadros, letreiro e soletrar
- **Ao toque:** ao digitar, toque em onda, cruz, sombra e calor (com a janela em foco)
- **Música:** equalizador que segue o som do computador
- **Efeitos:** Estático, Respirar, Ciclo de cores, Arco-íris, Cascata, Neon, Onda, Senoide, Varredura, Cata-vento, Redemoinho, Florescer, Cobrinha, Cometas, Chuva, Gotas, Fogo, Estrelas, Aurora, Plasma, Confete, Batimento

> Projeto não oficial, sem ligação com os fabricantes. Use por sua conta e risco.

## Usar

Feche outros programas de RGB e escolha o teclado no menu abaixo de **Pixel**. Desenhos e calibrações ficam separados por modelo. Arquivos sem indicação do modelo pertencem ao K500F.

| Conexão | Como usar |
| --- | --- |
| Machenike K500F-B81 · USB `258A:010C` | Controle ao vivo e calibração. |
| Attack Shark X85 · 2,4 GHz `0C45:FEFE` | Escolha **X85 · 2,4 GHz** e acorde o teclado. Confira a bateria na tela. |
| Attack Shark X85 · USB `0C45:8006` | Ligue o cabo de dados e coloque em modo USB. RGB por tecla ao vivo, testado no teclado em 13/12/2026. Todos os efeitos saem por tecla. |

### X85 por cabo

Para reproduzir a Cobrinha e os Cometas com as caudas iluminadas por tecla, conecte o cabo de dados e coloque o X85 em modo USB. O Pixel prioriza o cabo mesmo com o receptor conectado. Confira se aparece **X85 · RGB por tecla**.

O Pixel usa os mesmos 22 efeitos do K500F nos dois layouts. A Cobrinha visita as 81 teclas em zigue-zague, respeitando a posição de Del e o tamanho da última fileira de cada modelo. Os Cometas têm trajetórias independentes por fileira. Os testes comparam o percurso da Cobrinha e as 78 posições de dimensões iguais nos demais efeitos.

### X85 sem fio

- **Desenhar** abre a opção **Cor por tecla**. Pinte na tela e clique em **Gravar no X85** para substituir o desenho do teclado pelo quadro exibido.
- **Equalizador** e os efeitos animados usam **Barras ao vivo**. O rádio recebe uma altura por coluna e uma paleta compartilhada. Por isso, as barras não reproduzem pontos isolados ou várias cores independentes. Selecione **Ver prévia USB** para comparar com o efeito completo na tela. Escolha branco, vermelho, laranja, amarelo, verde ou azul. Em **Colorido**, o Fogo usa laranja com fundo vermelho suave. Nos demais efeitos o teclado controla o ciclo de cores, então a fase pode diferir da prévia. O controle **Altura** regula a amplitude das barras.
- Para usar um dos 19 efeitos internos ou apagar a iluminação, selecione **Efeito do X85**, escolha o efeito e clique em **Gravar no X85**.
- O receptor é compartilhado por vários modelos. Selecione essa opção somente para o X85 SONIX. Bluetooth e outras revisões não foram validados.
- O argumento opcional `--x85-radio` seleciona o X85 na primeira abertura e usa uma pasta de preferências própria (Pixel X85), permitindo coexistir com a versão anterior.

Sem fio não há cor por tecla ao vivo: para os efeitos completos, use o cabo.

Em 13/12/2026, foram confirmados no X85 físico pelo receptor a leitura de bateria, o movimento de uma faixa de luz e um desenho com WASD vermelho e demais teclas azuis.

**Como programa do Windows** (fica na bandeja e mantém as luzes com a janela fechada):

```
npm install
npm start          # roda
npm run dist       # gera o instalador em release/Pixel-Setup-<versão>.exe
```

No ícone da bandeja dá para pausar as luzes, ligar "Iniciar com o Windows" e sair.

**No navegador:** abra `index.html` no Chrome ou no Edge e clique em **Conectar**. A página precisa ficar aberta.

Se alguma luz acender na tecla errada, use **Calibrar**: uma luz acende por vez e você clica na tecla correspondente. Errou? **Cancelar** (ou Esc) descarta, e **Restaurar teclas** volta ao mapa original.

## Licença

MIT © Slayer1Dev

## Segurança

Os efeitos ao vivo usam cor direta no K500F (relatório 6, comando `08`), quadros `04 20` no X85 USB e barras `0B 1C` no receptor. No X85 sem fio, apenas o botão **Gravar no X85** envia as configurações de iluminação persistentes (`05 10` e, no desenho personalizado, `14`). O Pixel não atualiza o firmware nem altera macros ou atribuições de teclas.

Muitos teclados diferentes usam o mesmo `258A:010C`. Não presuma que funciona em outro modelo.

## Créditos

O protocolo foi estudado a partir do [OpenRGB](https://gitlab.com/CalcProgrammer1/OpenRGB) (controlador SinoWealth 010C) e do
[plugin SignalRGB do Portronics Hydra 10](https://github.com/FahmiMj/portronics-hydra-10-SignalRGB-Plugin). O código aqui é próprio.

Para o X85 foram usados o mapa de LEDs e o formato das mensagens do driver local Attack Shark X85Keyboard, com referências do [x85ctl](https://github.com/dlxarl/x85ctl/blob/main/docs/PROTOCOL.md) e do [protocolo SONIX da família AK980](https://github.com/YellowHearth1/ajazz-ak980-v2-linux/blob/main/docs/PROTOCOL.md).

## Testes

```
node --test
```
