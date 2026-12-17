# Relatório da Discadora — Lopes Imobiliária

Site estático que monta o relatório da discadora + receptivo a partir dos
exports da Callix. Tudo roda **no navegador** — nenhum arquivo é enviado para
nenhum servidor.

## Como publicar

Basta colocar os 3 arquivos (`index.html`, `styles.css`, `app.js`) em qualquer
hospedagem de arquivos estáticos — de preferência na Central de Relatórios do
servidor da Lopes, que já tem senha. Para atualizar, é só substituir os 3
arquivos.

Ao subir uma versão nova do `app.js`, `styles.css` ou `brand.css`, troque
também o número depois de `?v=` nas linhas que carregam esses arquivos no
`index.html` (ex.: `app.js?v=20261217c` → `app.js?v=20261220`). Assim o
navegador é obrigado a baixar a versão nova em vez de usar a antiga guardada
em cache.

## Como usar

1. Abra o site.
2. Arraste os exports da Callix (pode soltar todos de uma vez, em qualquer
   ordem — o site reconhece cada um pelo conteúdo, não pelo nome):
   - Resumo das campanhas
   - Resumo do receptivo
   - Performance por usuário (uma linha por agente **por dia**)
   - Dados campanha — chamadas completadas
   - Dados chamadas recebidas — completadas
3. Clique em **Gerar relatório**.
4. Use as abas (Todas / Equipe …) e o **Filtro de período**. Tudo recalcula
   para a equipe e o intervalo escolhidos, inclusive um único dia.
5. Botões:
   - **Copiar texto p/ WhatsApp** — resumo pronto, respeitando o filtro de
     período.
   - **Exportar HTML** — baixa um arquivo interativo, sem senha:
     - com **Todas** selecionado: arquivo geral, com abas de equipe e filtro
       de período;
     - com **uma equipe** selecionada: arquivo só daquela equipe (sem abas e
       sem os painéis que comparam equipes). Os dados embutidos são **apenas**
       os daquela equipe — nada das outras vai no arquivo, nem no código-fonte.
       Vão junto só os totais da empresa por dia (tentativas e completadas),
       necessários para estimar as tentativas da equipe.
   - **Exportar PDF** — abre a impressão do navegador; escolha "Salvar como
     PDF".

   O HTML exportado não tem senha: compartilhe só por canais internos ou
   publique em um lugar com acesso controlado (ex.: Central de Relatórios).

## Como os números são calculados

- **Completadas, contatos reais, leads e TMA** vêm das chamadas detalhadas
  da discadora ("Dados campanha — chamadas completadas"). Assim a soma dos
  agentes sempre bate com a equipe, e a equipe com o total.
- **Contatos reais** = completadas em que alguém de fato conversou. Ficam de
  fora: Muda/Caixa postal, Chamada sem qualificação, Chamada caiu, Tempo
  excedido e Chat finalizado por nova mensagem ativa.
- **Lead** = qualquer qualificação que começa com "LEAD:".
- **Conversão** = leads da discadora ÷ contatos reais (mesma fórmula nos
  cards, nos rankings e na tabela de agentes).
- **TMA** = média da "Duração do Atendimento" das chamadas completadas da
  discadora. Ele pode ser diferente do TMA da linha "Totais" do resumo da
  Callix, que não é ponderado pelo número de chamadas.
- **Tentativas e taxa de atendimento** (visão Todas) = soma das fatias do
  "Resumo das campanhas" dentro do período. Com ou sem filtro, a conta é a
  mesma — o número não muda ao filtrar o mesmo dia. Um dia sem discagem
  mostra zero.
- **Tentativas por equipe** são estimadas (a Callix só exporta o total da
  empresa): para cada dia, tentativas do dia × participação da equipe nas
  completadas daquele dia.
- **Receptivo atendidas** vem das chamadas recebidas detalhadas (por isso
  funciona por equipe). O card mostra quantas eram só encerramento de chat
  do WhatsApp.
- **Receptivo não atendidas** (visão Todas) = recebidas − atendidas, pelo
  "Resumo do receptivo".
- **Tempo ativo** = Total − Pausa do export de performance. Descanso,
  Refeição e Banheiro **não** são somados de novo: eles são o detalhamento
  da Pausa. **Disponível** vem direto da coluna "Disponível".
- **Ranking de eficiência**: top 10 agentes por % de conversão, com mínimo
  de 5 contatos reais.
- **Equipe de cada agente** = coluna "Equipe" do CSV de performance, que
  vem da Callix ("THIAGO.ES" → "Equipe Thiago"; um líder novo vira
  "Equipe Nome" sozinho). Quem muda de equipe precisa ser atualizado no
  cadastro da Callix. Agentes da Administração entram no total, mas não
  ganham aba. Só aparecem abas das equipes que têm agente logado no export.
- Chamadas do receptivo atendidas pelo número do bot/URA aparecem como
  "Atendimento automático" e não entram em nenhuma equipe.
- O site não guarda nem exporta nome ou telefone de cliente — só os
  agregados por operador, equipe, qualificação e dia.

## Identidade visual

Segue o manual da marca Lopes: logo oficial horizontal vermelha no cabeçalho,
vermelho `#eb194b` como destaque, preto nos textos, fundo claro e a fonte
Lopes Sans. As cores secundárias da marca (azul, amarelo, verde, celeste,
laranja) aparecem só para diferenciar séries nos gráficos e qualificações.
O `brand.css` traz a fonte e a logo embutidas, então o HTML exportado abre
com a marca mesmo sem internet.

## Arquivos

- `index.html` — tela de upload e o espaço do relatório
- `brand.css` — fonte Lopes Sans e logo oficial embutidas (gerado, não editar à mão)
- `styles.css` — visual (cores da marca, layout)
- `app.js` — duas partes:
  1. **Leitura**: lê os arquivos e monta um pacote de dados compacto.
  2. **Motor** (`LopesReport`): faz todas as contas e desenha o relatório.
     O **mesmo** motor roda no site e dentro do HTML exportado (é copiado
     para o arquivo), então os números do site e do arquivo são sempre os
     mesmos. Para mudar uma conta ou um painel, mude só no motor.

Bibliotecas via CDN: PapaParse e Chart.js (versão fixa 4.6.3).
