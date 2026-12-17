/// <reference types="electron-vite/node" />
/**
 * Bandeja (Fluxos, 1.9.6): a cola com o `Tray` do Electron. As regras (quando ficar, quando sair, o texto) estão
 * em `regrasDaBandeja.ts`, com prova.
 *
 * Quem liga as pontas é o `index.ts`: `iniciarBandeja` com o "abrir" (reabre a sessão) e o "sair" (o caminho de
 * sempre, com o prazo de 5 s). Quem conta os ligados é o motor dos Fluxos: `contarLigadosCom(() =>
 * motor.fluxosLigados())`. Até alguém contar, são 0 e o app sai como sempre saiu.
 */
import { Menu, Notification, Tray, nativeImage, type NativeImage } from 'electron'
// a imagem vai junto do bundle (out/), então serve no app instalado e no de dev; o .png de build/ não é empacotado
import caminhoDoIcone from '../../build/tray-centrada.png?asset&asarUnpack'
import { todasAsSessoes } from './terminais'
import { criarBandeja, perfilDaBandeja, type Bandeja, type IconeDaBandeja } from './regrasDaBandeja'
import { sistema } from './so/index'

let contarLigados: () => number = () => 0
let contarAuto: () => number = () => 0
let contarProntas: (desde: number) => number = () => 0
let bandeja: Bandeja | null = null

/** O motor dos Fluxos diz como contar os fluxos ligados (de todos os espaços). */
export function contarLigadosCom(contar: () => number): void {
  contarLigados = contar
}

/** (1.9.11) A fila do Auto diz quantas tarefas há (na fila ou rodando): com tarefa aberta o app também fica na bandeja. */
export function contarAutoCom(contar: () => number, prontas?: (desde: number) => number): void {
  contarAuto = contar
  if (prontas) contarProntas = prontas
}

/**
 * Imagem do ícone, no tamanho da bandeja do sistema (`perfilDaBandeja`). Vazia = sem ícone visível: a regra trata
 * como "não deu" e sai. No Mac vira imagem template (o sistema pinta conforme a barra de menus clara ou escura).
 */
function imagem(): NativeImage | null {
  const original = nativeImage.createFromPath(caminhoDoIcone)
  if (original.isEmpty()) return null
  const perfil = perfilDaBandeja(sistema.plataforma)
  const img = nativeImage.createEmpty()
  for (const escala of perfil.escalas) {
    const lado = Math.round(perfil.lado * escala)
    img.addRepresentation({ scaleFactor: escala, buffer: original.resize({ width: lado, height: lado, quality: 'best' }).toPNG() })
  }
  if (img.isEmpty()) return null
  if (perfil.template) img.setTemplateImage(true)
  return img
}

function criarIcone(texto: string, aoAbrir: () => void, aoSair: () => void): IconeDaBandeja | null {
  const img = imagem()
  if (!img) return null
  const tray = new Tray(img)
  tray.setToolTip(texto)
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Abrir', click: aoAbrir },
      { type: 'separator' },
      { label: 'Sair', click: aoSair }
    ])
  )
  tray.on('click', aoAbrir)
  return {
    mudarTexto: (t) => tray.setToolTip(t),
    balao: (titulo, conteudo) => {
      // `displayBalloon` só existe no Windows; no Mac e no Linux o aviso é uma notificação do sistema (se houver)
      if (perfilDaBandeja(sistema.plataforma).aviso === 'balao') tray.displayBalloon({ title: titulo, content: conteudo, iconType: 'info' })
      else if (Notification.isSupported()) new Notification({ title: titulo, body: conteudo }).show()
    },
    destruir: () => {
      if (!tray.isDestroyed()) tray.destroy()
    }
  }
}

export function iniciarBandeja(pontas: { abrir: () => void; sair: () => void }): Bandeja {
  bandeja = criarBandeja({
    contar: () => contarLigados(),
    auto: () => contarAuto(),
    prontas: (desde) => contarProntas(desde),
    // os agentes vivos (claude/codex): é o que "segue aberto" com a janela fechada
    agentes: () => todasAsSessoes().filter((s) => !s.fim && s.espec.agente !== 'shell').length,
    criarIcone,
    segura: perfilDaBandeja(sistema.plataforma).segura,
    abrir: pontas.abrir,
    sair: pontas.sair,
    repetir: (fn, ms) => {
      const t = setInterval(fn, ms)
      // o relógio da bandeja não segura o processo vivo: quem segura são os agentes e o próprio ícone
      t.unref()
      return () => clearInterval(t)
    }
  })
  return bandeja
}

/** (1.9.21) O que ficaria parado ao fechar a última janela onde a bandeja não segura o app (Linux): fluxos ligados e tarefas no Auto. */
export function oQueParaAoFechar(): { ligados: number; auto: number } | null {
  if (perfilDaBandeja(sistema.plataforma).segura) return null
  try {
    const l = contarLigados()
    const a = contarAuto()
    return { ligados: l > 0 ? l : 0, auto: a > 0 ? a : 0 }
  } catch {
    return null
  }
}

/**
 * Os ligados mudaram (ligar/desligar por `ork`, MCP, motor ou janela): com o app na bandeja, o ícone se atualiza
 * e, se chegou a 0, o app sai já, sem esperar a próxima recontagem (que de todo modo vem em até 3 s).
 */
export function avisarLigadosMudaram(): void {
  bandeja?.recontar()
}

/** (1.9.11) Um balão do ícone, se o app está na bandeja (o Auto chamando você). Com janela aberta, o aviso é dela. */
export function avisarNaBandeja(titulo: string, texto: string): void {
  bandeja?.avisar(titulo, texto)
}
