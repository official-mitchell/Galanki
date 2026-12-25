import { createSourceToRecall, repoCurrent, figmaLight } from '../src/index.js';

// ?palette=figma uses the Figma mock colours. ?t=7.75 holds one moment.
const params = new URLSearchParams(location.search);
const palette = params.get('palette') === 'figma' ? figmaLight : repoCurrent;
const held = params.get('t');
const stage = document.getElementById('stage');
document.body.style.background = palette.background;

function mount() {
  const animation = createSourceToRecall(stage, {
    palette,
    autoplay: held === null,
    label: 'A page separates into three linked pieces of evidence. They form one module. One piece turns into a practice question that stays linked to its exact line on the page.',
  });
  if (held !== null) animation.seek(Number(held));
  return animation;
}
window.sketch = { mount, current: mount() };
