import type { PublicToken } from '@nri/contracts';

export type BoardActionTargets = {
  sceneId: string;
  sourceTokenId?: string | undefined;
  targets: { id: string; label: string }[];
  pick?: ((select: (id: string) => void) => void) | undefined;
};

export function sceneActionTargets(sceneId: string, tokens: readonly PublicToken[], manager: boolean, ru: boolean) {
  return tokens.filter(token => token.sceneId === sceneId && (manager || !token.hidden)).map((token, index) => ({
    id: token.id,
    label: manager || token.showName ? token.name : `${ru ? 'Токен' : 'Token'} ${index + 1}`,
  }));
}
