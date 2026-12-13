# Pixel

Luz **tecla por tecla** para o teclado Machenike K500F-B81 (USB `258A:010C`), por **[Slayer1Dev](https://github.com/Slayer1Dev)**.

![Tela do Pixel](docs/pixel.png)

## Baixar

**[Instalador para Windows](https://github.com/Slayer1Dev/pixel-k500f/releases/latest)** (não é assinado: se o Windows avisar, clique em **Mais informações → Executar assim mesmo**).

## Modos

- **Criar:** desenho, animação em quadros, letreiro e soletrar
- **Ao toque:** ao digitar, toque em onda, cruz, sombra e calor (com a janela em foco)
- **Música:** equalizador que segue o som do computador
- **Efeitos:** Estático, Respirar, Ciclo de cores, Arco-íris, Cascata, Neon, Onda, Senoide, Varredura, Cata-vento, Redemoinho, Florescer, Cobrinha, Cometas, Chuva, Gotas, Fogo, Estrelas, Aurora, Plasma, Confete, Batimento

> Projeto não oficial, sem ligação com a Machenike. Use por sua conta e risco.

## Usar

Feche o programa oficial do teclado e outros programas de RGB, e ligue o teclado **pelo cabo**.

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

O programa envia um único comando: cor direta (relatório de recurso 6, comando `0x08`), que fica na RAM.
Ele não grava na memória do teclado e não mexe no firmware.

Muitos teclados diferentes usam o mesmo `258A:010C`. Não presuma que funciona em outro modelo.

## Créditos

O protocolo foi estudado a partir do [OpenRGB](https://gitlab.com/CalcProgrammer1/OpenRGB) (controlador SinoWealth 010C) e do
[plugin SignalRGB do Portronics Hydra 10](https://github.com/FahmiMj/portronics-hydra-10-SignalRGB-Plugin). O código aqui é próprio.

## Testes

```
node --test
```
