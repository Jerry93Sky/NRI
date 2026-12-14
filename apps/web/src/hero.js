import template from '../../../prototypes/player-creator/index.html?raw';
import logo from '../../../prototypes/player-creator/portal.svg';
import '../../../prototypes/player-creator/studio.css';

// Share the original editor's markup and assets without loading its standalone scripts twice.
const page = new DOMParser().parseFromString(template, 'text/html');
page.querySelector('.brand img').src = logo;
document.body.replaceChildren(...page.body.children);
import('../../../prototypes/player-creator/studio.ts').catch(() => {
  document.getElementById('status').textContent = 'Не удалось открыть редактор. Проверьте WebGL и обновите страницу.';
});
