import Phaser from "phaser";

/**
 * Modo gravação: as animações (tweens) passam a seguir o relógio do VÍDEO.
 *
 * O TweenManager do Phaser mede o tempo com Date.now() (relógio real), e não com o tempo passado
 * para game.step(). Na gravação os quadros saem em lotes, com pausas para comprimir, então pelo
 * relógio real as animações andavam aos trancos: pulavam quando o PC demorava e paravam quando
 * ele era rápido. O pódio, que é feito quase todo de tweens, ficava travado no vídeo.
 *
 * Aqui cada atualização avança exatamente um quadro (1000/fps ms), como o resto do jogo.
 */
export function useVideoClockForTweens(frameMs: number) {
  const proto = Phaser.Tweens.TweenManager.prototype as unknown as {
    getDelta: (this: { time: number }, tick?: boolean) => number;
  };
  proto.getDelta = function () {
    this.time += frameMs / 1000;
    return frameMs;
  };
}
