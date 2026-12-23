// As ferramentas do servidor MCP do Orkester: nome, título e descrição, num lugar só.
//
// O servidor (mcp/orkester.ts) registra cada ferramenta com o texto daqui, e a página Conexões lista a partir daqui:
// o que o usuário lê na tela é exatamente o que o cliente MCP recebe, sem uma segunda cópia para esquecer de atualizar.
// A prova ferramentasMcp.prova.mts confere que toda ferramenta registrada no servidor tem entrada aqui, e vice-versa.

export interface FerramentaMcp {
  titulo: string
  descricao: string
}

export const FERRAMENTAS_MCP = {
  espacos: {
    titulo: 'Listar espaços',
    descricao:
      'Os espaços do Orkester, com quantos terminais (agentes e shells abertos) cada um tem e se está aberto numa janela.'
  },
  quadro: {
    titulo: 'Ler o quadro',
    descricao:
      'O que há no andar à mostra: os cartões numerados, com o lugar e a situação de cada um. Se houver conversas fora do quadro (só no Chat), vêm na seção "Fora do quadro".'
  },
  funcoes: {
    titulo: 'Listar funções',
    descricao:
      'Os papéis guardados, que o abrir_cartao usa pelo nome.'
  },
  ver_cartao: {
    titulo: 'Ler a tela de um cartão',
    descricao:
      'O que está na tela de um agente agora, e se ele está livre, trabalhando ou numa pergunta.'
  },
  abrir_cartao: {
    titulo: 'Abrir um agente no quadro',
    descricao:
      'Abre uma sessão nova. Com `funcao`, o motor, o modelo e o esforço saem do papel; sem ela, diga o agente. `modelo`/`esforco` mandam sobre o papel. Com `pedido`, esse texto é o primeiro pedido do agente, digitado nele quando ficar pronto. Com `tarefa`, o agente entra trabalhando nessa tarefa do kanban do espaço (tarefa inexistente, na lixeira ou em Feito: erro, e nada abre). O cartão nasce solto: sem dono e sem corda, como os que o usuário cria pela tela. Com `fora: true`, abre uma conversa fora do quadro (só no Chat, sem lugar nele); ela aparece em "Fora do quadro" na ferramenta quadro.'
  },
  modelos: {
    titulo: 'Listar modelos',
    descricao:
      'Os modelos de Claude e Codex, os esforços que cada um aceita e os padrões. Use os ids em abrir_cartao.'
  },
  trocar_modelo: {
    titulo: 'Trocar o modelo de um cartão',
    descricao:
      'Troca o modelo e/ou o esforço de um agente que está livre: o cartão reabre e a conversa continua. Com ele ocupado, recusa. Veja os nomes na ferramenta modelos.'
  },
  trocar_motor: {
    titulo: 'Trocar um cartão entre chat e terminal',
    descricao:
      'Leva um cartão do Claude ou do Codex do terminal para o chat (sem tela, com a conversa em mensagens) ou de volta, mantendo a mesma conversa. Livre: troca na hora; ocupado: fica armada e troca quando ele terminar, ou, com `quando: interromper`, para a rodada e troca agora. O chat do Claude só abre em pasta que ele já confia; o Codex abre em qualquer pasta (com uma nota se ela não está na lista dele); o shell não tem chat. Pedido de permissão no chat só o usuário responde, na janela.'
  },
  partituras: {
    titulo: 'Listar times salvos',
    descricao:
      'As partituras guardadas, com quantos agentes, que funções e quantas cordas cada uma tem.'
  },
  subir_partitura: {
    titulo: 'Subir um time salvo',
    descricao:
      'Sobe uma partitura no andar à mostra. O time nasce do usuário: sem dono e sem corda para fora.'
  },
  importar_catalogo: {
    titulo: 'Importar fichas de time',
    descricao:
      'Lê as fichas .md de uma pasta (cabeçalho com nome, motor, nível, pasta) e as transforma em funções. Atualiza pelo nome em vez de duplicar, e não apaga nada.'
  },
  kanban: {
    titulo: 'Ler o kanban',
    descricao:
      'As tarefas do espaço por coluna, com número, etiquetas e quem trabalha em cada uma (e se está livre ou ocupado). Com `numero`, a tarefa inteira: descrição, a quem foi entregue e últimos comentários.'
  },
  kanban_criar: {
    titulo: 'Criar uma tarefa no kanban',
    descricao:
      'Cria uma tarefa e devolve o número dela (#N). Sem `coluna`, o usuário cria em Demandas e um agente em Fazendo. Com `responsavel`, o agente entra na lista de quem trabalha nela e é avisado na caixa de entrada dele. Com `pasta`, ela já nasce numa pasta da coluna. Título curto, no que muda (até ~60 letras, sem código interno nem versão). A descrição começa pelo que é (é a 1ª frase que o cartão mostra), depois "Por quê:" e "Pronto quando:", cada um numa linha. Caminho ou brief vão no fim, nunca sozinhos. Se a descrição vier vazia ou só com um caminho, ou o título passar de 80 letras, a resposta traz linhas "Aviso: …" depois da primeira; a tarefa é criada mesmo assim, e o aviso é para você ajustar com kanban_editar. Caminhos e endereços http(s) na descrição e nos comentários viram link clicável na página.'
  },
  kanban_mover: {
    titulo: 'Mover uma tarefa',
    descricao:
      'Leva a tarefa para outra coluna (pelo nome, sem caixa nem acento), no fim ou na posição pedida. A coluna de delegar (se o espaço tem coordenador) é só do usuário: a demanda vai como pedido ao coordenador do espaço. A coluna final é do usuário e, se houver, do coordenador.'
  },
  kanban_entregar: {
    titulo: 'Entregar uma tarefa a um agente',
    descricao:
      'Só do usuário: o agente Claude ou Codex aberto (pelo nome) recebe o pedido completo da tarefa e entra na lista de quem trabalha nela; de Demandas ela vai para Fazendo. Um de cada vez: entregar a outro retira do anterior. `para` "ninguem" retira, e a tarefa volta para onde estava. Entre agentes, use `ork pedir <nome> --tarefa N`.'
  },
  kanban_editar: {
    titulo: 'Editar uma tarefa',
    descricao:
      'Troca o título, a descrição, as etiquetas ou a pasta de uma tarefa. Etiquetas com +a,-b põem e tiram; sem sinal, trocam a lista. Pasta vazia tira a tarefa da pasta. Título e descrição seguem as regras de texto de kanban_criar; os mesmos avisos ("Aviso: …") vêm só para o campo que você trocou, e não bloqueiam.'
  },
  kanban_atribuir: {
    titulo: 'Atribuir uma tarefa',
    descricao:
      'Põe um agente Claude ou Codex do espaço na lista de quem trabalha na tarefa ("ninguem" esvazia a lista). Ele é avisado na caixa de entrada; não vira pedido de trabalho.'
  },
  kanban_soltar: {
    titulo: 'Tirar alguém de uma tarefa',
    descricao:
      'Tira um agente da lista de quem trabalha na tarefa. Um agente sai sozinho sem `quem`; tirar outro é só do usuário e do coordenador do espaço (se houver).'
  },
  kanban_comentar: {
    titulo: 'Comentar numa tarefa',
    descricao:
      'Acrescenta um comentário à tarefa (os mais antigos saem depois de 50).'
  },
  kanban_apagar: {
    titulo: 'Apagar uma tarefa',
    descricao:
      'Manda a tarefa para a lixeira do kanban; a página Kanban recupera. Exige confirmar.'
  },
  kanban_auto: {
    titulo: 'Ver a coluna Auto',
    descricao:
      'A fila das tarefas que rodam sozinhas (coluna Auto): o limite de tarefas ao mesmo tempo (vale para a máquina inteira), quantas estão em uso e, do espaço, o que está na fila, rodando, esperando o usuário, feito ou com erro. Só leitura: também serve a um agente num terminal do Orkester.'
  },
  kanban_auto_rodar: {
    titulo: 'Rodar uma tarefa sozinha (Auto)',
    descricao:
      'Põe a tarefa na fila do Auto: o Orkester abre um agente Claude ou Codex (num andar novo com ramo próprio, ou na pasta do espaço), entrega a tarefa inteira, e no fim comenta na tarefa e a leva para Revisão. Só do usuário: um agente num terminal do Orkester é recusado. A tarefa precisa estar fora da coluna final, sem ninguém trabalhando nela e fora da fila. Para várias de uma vez (um lote de 2 a 8, com as mesmas opções), use numeros no lugar de numero: cada uma ganha o próprio agente; na pasta do espaço roda uma por vez.'
  },
  kanban_auto_tirar: {
    titulo: 'Tirar uma tarefa da fila do Auto',
    descricao:
      'Tira da fila uma tarefa que ainda não começou. Uma que já está rodando não sai por aqui: feche o agente. Só do usuário.'
  },
  kanban_auto_limite: {
    titulo: 'Limite de tarefas do Auto',
    descricao:
      'Quantas tarefas rodam sozinhas ao mesmo tempo, de 1 a 4, na máquina inteira (o que se gasta é CPU e cota, não espaço). Só do usuário.'
  },
  fluxo_ver: {
    titulo: 'Ver os fluxos',
    descricao:
      'Sem `nome`, os fluxos do espaço: ligado ou não, gatilhos e a última execução. Com `nome`, um fluxo inteiro (nós e ligações); com `json`, o JSON que fluxo_criar e fluxo_editar recebem. Credencial aparece só pelo nome, nunca o valor.'
  },
  fluxo_criar: {
    titulo: 'Criar um fluxo',
    descricao:
      'Cria um fluxo a partir do JSON (o formato do fluxo_ver com `json`; cartões e colunas podem ir só pelo nome). Onde o nó fala com um agente (recado, entregar para, Consultar agente ou responsável), `{"id":"funcao","nome":"Revisor"}` é o agente com essa função aberto na hora. Ele nasce desligado. Com Código, HTTP, Ferramenta MCP ou comando, só o usuário o liga, pela página Fluxos.'
  },
  fluxo_editar: {
    titulo: 'Editar um fluxo',
    descricao:
      'Troca o nome, os nós e as ligações de um fluxo pelo JSON mandado (o formato do fluxo_criar; `{"id":"funcao","nome":"…"}` = o agente com essa função). Um fluxo com Código, HTTP, Ferramenta MCP ou comando editado por aqui fica desligado até o usuário religar pela página.'
  },
  fluxo_ligar: {
    titulo: 'Ligar um fluxo',
    descricao:
      'Liga um fluxo para ele disparar sozinho. Recusa o que tem Código, HTTP, Ferramenta MCP ou comando (só o usuário liga, pela página Fluxos, vendo esses nós) e o que ainda tem cartão, coluna ou servidor MCP a escolher.'
  },
  fluxo_desligar: {
    titulo: 'Desligar um fluxo',
    descricao:
      'Desliga um fluxo: ele para de disparar e nada mais muda nele.'
  },
  fluxo_rodar: {
    titulo: 'Rodar um fluxo agora',
    descricao:
      'Roda o fluxo uma vez pelo gatilho Manual dele e devolve o que cada nó fez. Sem gatilho Manual, recusa; com Código, HTTP, Ferramenta MCP ou comando ainda não aprovado pelo usuário, também.'
  },
  fluxo_execucoes: {
    titulo: 'Últimas execuções de um fluxo',
    descricao:
      'As últimas execuções de um fluxo, com o resultado, o tempo e o nó que deu erro.'
  },
  fluxo_apagar: {
    titulo: 'Apagar um fluxo',
    descricao:
      'Apaga um fluxo e as execuções dele, para sempre. Exige confirmar.'
  }
} as const satisfies Record<string, FerramentaMcp>

export type NomeDeFerramentaMcp = keyof typeof FERRAMENTAS_MCP

/** O que vai no `registerTool` do servidor: título e descrição da ferramenta. */
export function metaDaFerramenta(nome: NomeDeFerramentaMcp): { title: string; description: string } {
  const f: FerramentaMcp = FERRAMENTAS_MCP[nome]
  return { title: f.titulo, description: f.descricao }
}

/** A primeira frase da descrição, para a lista da tela: o texto inteiro fica para o cliente MCP. */
export function descricaoCurta(descricao: string): string {
  const limpa = descricao.replace(/\s+/g, ' ').trim()
  const fim = limpa.search(/[.!?](\s|$)/)
  return fim < 0 ? limpa : limpa.slice(0, fim + 1)
}

/**
 * A lista inteira em Markdown (nome, título e a descrição completa de cada ferramenta), para o botão "Baixar a lista"
 * da página Conexões. Sai do mesmo registro que o servidor usa: não há segunda cópia para esquecer de atualizar.
 */
export function listaEmMarkdown(): string {
  const itens = Object.entries(FERRAMENTAS_MCP as Record<string, FerramentaMcp>)
  const corpo = itens.map(([nome, f]) => `## \`${nome}\` — ${f.titulo}\n\n${f.descricao.replace(/\s+/g, ' ').trim()}\n`)
  return [
    '# Ferramentas do MCP do Orkester',
    '',
    `O servidor MCP do Orkester tem ${itens.length} ferramentas. A lista sai do registro do próprio servidor, então é a da versão que gerou o arquivo.`,
    '',
    ...corpo
  ].join('\n')
}

export interface ItemDeFerramenta {
  nome: string
  titulo: string
  /** Primeira frase da descrição. */
  resumo: string
}

/** A lista que a tela mostra, na ordem em que o servidor as registra. */
export function listarFerramentas(): ItemDeFerramenta[] {
  return Object.entries(FERRAMENTAS_MCP as Record<string, FerramentaMcp>).map(([nome, f]) => ({
    nome,
    titulo: f.titulo,
    resumo: descricaoCurta(f.descricao)
  }))
}
