import type { Camera } from '../../../shared/modelo'

interface Area {
  largura: number
  altura: number
}

/**
 * Câmera que mantém parado, no quadro, o ponto que estava no centro da área quando a área muda de tamanho
 * (lateral, painel ou janela). O zoom não muda; só a origem anda metade da diferença.
 */
export function manterCentro(camera: Camera, antes: Area, depois: Area): Camera {
  return { zoom: camera.zoom, x: camera.x + (depois.largura - antes.largura) / 2, y: camera.y + (depois.altura - antes.altura) / 2 }
}

/**
 * Câmera nova quando a área é medida de novo, ou null se nada deve andar. `ultima` é a última medida REAL
 * (largura e altura > 0), ou null se ainda não houve; medida 0 (janela minimizada, pai escondido) nunca
 * conta como "antes" nem como "depois", então a volta de 0 não faz a câmera andar.
 */
export function centroAoMedir(camera: Camera, ultima: Area | null, depois: Area): Camera | null {
  if (!ultima || depois.largura <= 0 || depois.altura <= 0) return null
  if (ultima.largura === depois.largura && ultima.altura === depois.altura) return null
  return manterCentro(camera, ultima, depois)
}
