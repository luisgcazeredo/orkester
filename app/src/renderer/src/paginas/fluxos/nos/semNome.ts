/** O nome vazio ou o próprio "a escolher" não é um nome: a opção do seletor diz só "(a escolher)". */
export const semNome = (nome: string | undefined): boolean => !nome?.trim() || nome.trim().toLocaleLowerCase('pt-BR') === 'a escolher'

/** O texto da opção de um cartão "a escolher" (`id: ''`): sem nome de verdade, não repete "a escolher". */
export const textoAEscolher = (nome: string | undefined): string => (semNome(nome) ? '(a escolher)' : `${nome} (a escolher)`)
