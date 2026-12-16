# OP Dossiê

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/licenca/selo-branco.png">
  <img src="assets/licenca/selo-preto.png" alt="Selo da Licença da Comunidade de Ordem Paranormal: não oficial, não canônico" width="160" align="left">
</picture>
<strong>Este é um conteúdo não oficial, publicado sob a Licença da Comunidade de Ordem Paranormal.</strong><br>
<strong>Contém material gerado por inteligência artificial.</strong><br>
Aviso de conteúdo: temas de terror, violência e morte.
</p>
<br clear="left">

Sistema de fã para jogar com as regras de Ordem Paranormal RPG no Foundry VTT (versão 14).

![Combate: faixa de turnos no topo, HUD do agente no rodapé com a gaveta de rituais aberta e o cartão de Eletrocussão no chat](docs/imagens/combate.png)

*Ordem Paranormal RPG foi criado por Rafael Lange (Cellbit) e publicado pela Jambô Editora. Este sistema não tem
vínculo, parceria nem aprovação deles ([Licença da Comunidade](https://ordemparanormal.com.br/licenca)). Ele não traz
os textos dos livros: as descrições de rituais, poderes, habilidades, origens e itens apontam para a página do livro.
Para jogar, tenha os livros.*

## Instalação

No Foundry, em **Sistemas de jogo → Instalar sistema**, cole o link do manifesto:

```
https://github.com/ULTRINH4/op-dossie/releases/latest/download/system.json
```

O Dossiê requer três módulos. **Sequencer** e **JB2A** (versão gratuita) fazem as animações. **[PSFX](https://github.com/JimHPerry/psfx)** (0.20.0 ou superior) fornece os efeitos sonoros. O Foundry oferece instalar os três junto com o sistema. O JB2A ocupa cerca de 1,6 GB. Cada jogador pode desligar o áudio cinematográfico sem desativar o módulo.

Ou baixe `op-dossie.zip` na [página de versões](https://github.com/ULTRINH4/op-dossie/releases) e descompacte
dentro de `Data/systems/op-dossie`.

Na primeira vez que o mestre abre um mundo, o sistema monta os compêndios (classes, origens, trilhas,
poderes, rituais, armas, proteções e equipamentos) com os números do Livro de Regras e do Sobrevivendo ao Horror.

## O que tem

- **Ficha de agente e de ameaça** com visual de dossiê: perícias, graus, recursos (PV, PE, SAN ou PD), condições,
  inventário e diário. A ficha do agente vai se sujando conforme o NEX sobe, na cor da afinidade, e a foto pode ser
  o retrato do personagem ou a arte do token, à escolha do jogador.
- **Regras da Mesa** (só o mestre): livros ligados, progressão por NEX, Nível ou Patentes, jogar sem Sanidade,
  personagens de NEX 0% (Mundano ou Sobrevivente), regras opcionais e o que pode ser escolhido na criação.
- **Assistente de criação** que segue as Regras da Mesa, e **botão Subir** de nível com as escolhas de cada passo.
- **Cartões no chat em etapas**: ataque, dano, Custo do Paranormal e resistência dos alvos, com o resultado no
  próprio cartão. Quem rolou aplica o dano: em alvo que não é seu, o pedido vai para o mestre conectado. Quem passa
  na resistência sofre metade ou nada, como o ritual pede, e as condições do ritual entram por botão.
- **Faixa de turnos** no topo e **HUD de combate** no rodapé, com ações do turno, gavetas de armas, rituais,
  poderes, itens e perícias, e os quadrados que ainda dá para andar. O mestre rola todas as iniciativas num clique.
- **Ficha de ameaça no formato dos blocos**: descritores, tamanho, sentidos, perícias, resistências, imunidades,
  vulnerabilidades, ações (com o tipo de ação) e habilidades; ataques com o teste e o "x2" do bloco, cada um rolado separado.
- **Colar ficha**: cole o texto de uma ficha de ameaça copiado do seu PDF e o sistema monta a ameaça, com ataques,
  ações e habilidades (o sistema não traz as criaturas dos livros; cada mestre usa o próprio material).
- **Presença Perturbadora**: cartão com o teste de Vontade para os agentes na cena quando o combate começa ou quando
  uma criatura escondida é revelada, com o dano mental aplicado a quem falhar e imunidade por NEX.
- **Reações de defesa** no cartão de ataque: Esquiva e Bloqueio antes do ataque, Contra-ataque depois de um erro,
  uma por rodada e só para quem é treinado.
- **Interlúdio**: o mestre escolhe a condição de descanso e cada jogador clica em Dormir ou Relaxar no cartão,
  com a recuperação de PV, PE e Sanidade do livro (pratos incluídos) e o bônus de grupo ao encerrar.
- **Proficiência e penalidade de carga**: arma ou proteção que o agente não sabe usar tira dados do teste, e a
  penalidade da proteção entra nas perícias. A ficha avisa na linha do item; "Sabe usar" no item corrige casos especiais.
- **Limites na conjuração** (podem ser desligados): limite de PE, círculo máximo e afinidade bloqueiam a forma do
  ritual para o jogador; o mestre pode ignorar.
- **Recursos extras** na ficha (contadores com nome, valor e máximo) e **DT de ritual** editável na ameaça.
- **PV das ameaças escondido dos jogadores** por padrão em mundos novos (opção nas Regras da Mesa).
- **Turnos de verdade** (podem ser desligados): o jogador só move o token na própria vez e só usa o que as ações
  do turno permitem (padrão, movimento, a troca de padrão por movimento); fora da vez, só ações livres e reações.
- **Condições no turno** (podem ser desligadas): sangrando, em chamas, confuso e asfixiado são rolados no começo do
  turno; morrendo, enlouquecendo e sangrando ganham o cartão de socorro, com a DT subindo a cada sucesso na cena.
- **Rituais no mapa**: ritual de área pede a posição no mapa e marca quem está dentro; ritual com duração fica ativo
  até acabar ou ser encerrado no cartão; o mestre pode conjurar em segredo.
- **Regras opcionais** que funcionam: Lesões, Inspiração Resoluta, Loucura não letal, Ferimentos Debilitantes,
  Idade variada, Vida Além da Ordem (folgas) e Treinamento Especial.
- **Dado de uso** (regra da casa, opcional): munição, itens médicos e de gasto descem d12 → d10 → d8 → d6 → d4 quando
  a rolagem dá 1 ou 2. A munição rola no fim de cada combate; os demais itens, ao serem usados.
- **Lanternas**: lanterna tática, holofote, sinalizador, notebook, celular e vela acendem luz no token pela barra do
  rodapé, pelo HUD do token, pela ficha ou pela tecla **L** (a lanterna tática em cone). A lanterna tática também ofusca
  o alvo marcado, gastando a ação de movimento e virando o token para ele. Opcional: em cena escura, agente fora
  de qualquer luz fica cego e deixa de ficar ao entrar numa luz.
- **Efeitos visuais e sonoros** (animações do Sequencer e do JB2A; esperam os dados do Dice So Nice), dez rituais com
  animação própria, pausa dos efeitos pelo mestre
  e alucinações para quem está com a Sanidade baixa ou zerada.

## Novidades da 0.9.3

**O PSFX 0.20.0 ou superior passou a ser obrigatório**, junto com Sequencer e JB2A. Ao atualizar, confira se os três módulos estão instalados. A biblioteca de áudio é instalada separadamente pelo Foundry.

- **Ícones**. O catálogo público ganhou 680 ícones para itens, poderes, habilidades, classes, trilhas, origens e os 101 rituais. A ficha mantém as imagens personalizadas e os sigilos das animações.
- **Som e efeitos**. Cada ritual tem sons de conjuração e impacto. Em **Sons da mesa**, o mestre pode ouvir as formas Normal, Discente e Verdadeira. Cada jogador pode ajustar o volume ou escolher o banco interno.
- **Busca e filtros**. Encontre rituais por nome, elemento ou círculo. Filtre equipamentos em uso, condições ativas e habilidades com usos restantes.
- **Correções**. A divisória dos modelos Arquivo e Original preta acompanha a cor da ficha. Os custos de rituais mostram PD nas mesas com Determinação.

## Novidades da 0.9.2

**Cada jogador escolhe o visual das suas fichas de agente.** Abra uma ficha e use o menu na barra de título. A escolha fica salva para você nesse mundo e vale para todos os agentes que abrir. Os outros jogadores mantêm suas próprias escolhas, mesmo quando abrem o mesmo personagem.

| Modelo | Como a ficha aparece |
| --- | --- |
| **Arquivo** (padrão) | Folhas claras, coluna azul-petróleo e marcas de tinta. |
| **Original preta** | O fundo escuro e os carimbos da ficha clássica. |
| **Terminal** | Recursos no topo e perícias em até três colunas nas janelas largas. |
| **Grimório** | Tons de ameixa e dourado, com retrato e recursos à direita nas janelas largas. |

Na aba **Perícias**, busque pelo nome ou pelo atributo. Digite `percepcao` para encontrar Percepção sem usar acentos ou `AGI` para ver as perícias de Agilidade. Ative **Treinadas** para ocultar as destreinadas. O contador mostra quantas ficaram visíveis. Pressione **Esc** para limpar a busca.

A legenda no fim da lista explica os graus de treino, o asterisco de treino obrigatório e o sinal de penalidade de carga. A troca de modelo preserva os valores e as regras do personagem.

## Novidades da 0.9.1

Tudo o que mudou desde a 0.7.0.

**Visual**
- Fichas, assistente de criação e cartões do chat ganharam cara de dossiê: papel rasgado, foto presa com clipe,
  carimbos, anéis de caneta e barras de pincel. Tudo desenhado para o sistema.
- A ficha do agente cabe numa tela de 1366×768, com o cabeçalho numa coluna ao lado das abas, ou no topo em janela estreita.
- Foto maior na ficha, com a escolha entre Retrato e Token embaixo dela.
- Cartões do chat mostram o resultado em destaque e recolhem os textos longos.

**Na mesa**
- O clique na perícia, na arma ou no ritual rola direto; Shift abre a janela de ajustes (cada pessoa escolhe nas configurações).
- Fora do modo de edição, nome, NEX, graus e resistências ficam travados.
- Quem rolou o dano aplica nas ameaças pelo cartão, com o mestre conectado. A resistência de cada alvo muda o dano.
- Rituais com posição no mapa, duração, marca enquanto estão ativos, condições por botão e conjuração em segredo.
- Condições roladas no começo do turno e cartões de socorro, com Desfazer.
- Poder pode dar proficiência e bônus (PV, PE, SAN, Defesa, deslocamento e perícias) por campos na ficha do item.
- Luz na barra do rodapé, tecla **L** (configurável em Controles) e **Ofuscar** gastando a ação de movimento.
  Celular e notebook iluminam um cone de 4,5 m, como em *Sobrevivendo ao Horror*.

**Atenção em campanhas em andamento**
- As condições no turno, os socorros e a duração dos rituais vêm ligados. Dá para desligar cada um em Regras da Mesa.
- Os compêndios do sistema ficam trancados e são refeitos na atualização. Se você editou algum item dentro deles,
  copie para um compêndio do mundo antes de atualizar.

**Para quem faz módulos:** `game.system.api` agora tem `rolarTeste`, `formulaTeste`, `iconeItem` e `subirNivel`.

## Novidades da 0.7.0

Exige Foundry 14. Além dos itens novos da lista acima: correções nos cartões de chat entre mestre e jogador, nas
barras de token, em PV negativo e na condição Morrendo (curar acorda, mas não a encerra); migração própria dos dados
do mundo; HUD e faixa de turnos que se encaixam na interface do Foundry; fichas que se ajustam ao tamanho da janela.

**Atenção em campanhas em andamento:** a proficiência e a penalidade de carga passam a valer nos cálculos, então
alguns números das fichas mudam. Se um item estiver marcado errado, ajuste "Sabe usar" na ficha do item.

## Imagens

| Ficha de agente | Cartão de ritual no chat |
| --- | --- |
| ![Ficha de agente em forma de dossiê: foto com a escolha entre retrato e token, NEX, recursos, atributos, defesas e perícias](docs/imagens/ficha.png) | ![Cartão de Eletrocussão em etapas: Custo do Paranormal, resistência do alvo e dano com botões para aplicar](docs/imagens/cartao-ritual.png) |

| Regras da Mesa | Assistente de criação |
| --- | --- |
| ![Regras da Mesa: livros ligados, progressão por NEX, Nível ou Patentes e recursos](docs/imagens/regras-da-mesa.png) | ![Assistente de criação na etapa de Origem, com as perícias e o poder de cada origem](docs/imagens/assistente-criacao.png) |

## Créditos

- Ordem Paranormal RPG: Rafael Lange (Cellbit), Jambô Editora.
- O [PSFX de Peri](https://github.com/JimHPerry/psfx) tem licença própria para uso não comercial. Consulte os créditos do [banco interno](sounds/cena/README.md) e das [gravações originais](sounds/CREDITS.md).
- Ícones de itens, rituais e origens: [game-icons.net](https://game-icons.net), feitos por Lorc, Delapouite e outros
  artistas, sob licença CC BY 3.0 ([coleção nova](assets/atlas/CREDITOS.md) e [coleção original](assets/CREDITOS-ICONES.md)).
- Fontes: Barlow Condensed (The Barlow Project Authors) e Courier Prime (The Courier Prime Project Authors), sob a
  SIL Open Font License 1.1 (detalhes em `assets/tipografia/CREDITOS.md`).

## Licença

Código sob licença MIT (veja `LICENSE`). Problemas e sugestões: [issues](https://github.com/ULTRINH4/op-dossie/issues).
