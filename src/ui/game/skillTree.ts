import type { SimState } from '../../contracts';
import { FAMILIES, familySteps } from '../../data';
import { button, h, pic, type PressButton } from './dom';
import { familySign } from './pictures';

/** The two automatic milestones are the same for every gun. No spend or respec. */
export function skillTree(run?: Pick<SimState, 'cards' | 'steps'>) {
  const counts = familySteps(run ?? { cards: [] });
  const tree = h('div', 'pw-tree',
    h('div', 'pw-branches', h('span', '', 'Cards'), h('span', '', '3 · Skill'), h('b', '', '6 · Legendary')));
  const nodes: PressButton[] = [];
  const info = h('div', 'pw-tree-info');
  info.setAttribute('aria-live', 'polite');
  let initial = 0, most = -1;
  for (const f of FAMILIES) {
    const n = Math.min(counts[f.id], f.steps[1].at);
    if (n > most) { most = n; initial = nodes.length + Number(n >= f.steps[0].at); }
    const label = h('span', 'pw-tree-root', pic(familySign(f.id)), h('span', '', f.name),
      run ? h('b', '', String(n)) : null);
    const branch = h('div', 'pw-branches', label);
    branch.dataset.family = f.id;
    branch.style.setProperty('--tone', f.colour);
    for (const step of f.steps) {
      const legendary = step === f.steps[1], active = n >= step.at;
      const status = !run ? step.at + ' ' + f.name + ' cards' : active ? 'Active' : (step.at - n) + ' more ' + f.name;
      const title = (legendary ? 'Legendary · ' : '') + step.name;
      const mark = h('span', 'pw-tree-mark', active ? '✓' : legendary ? '★' : String(step.at));
      const node = button('pw-node' + (active ? ' lit' : ''), () => {
        nodes.forEach(el => el.setAttribute('aria-pressed', String(el === node)));
        info.style.setProperty('--tone', f.colour);
        branch.append(info);
        info.replaceChildren(h('strong', '', title), h('b', '', status), h('span', '', step.text));
        if (info.isConnected) info.scrollIntoView({ block: 'nearest' });
      }, mark, h('span', '', step.name));
      const progress = Math.max(0, Math.min(3, n - step.at + 3));
      node.style.setProperty('--progress', progress / 3 * 100 + '%');
      node.setAttribute('aria-label', f.name + ', ' + title + ', ' + status + '. ' + step.text);
      nodes.push(node);
      branch.append(node);
    }
    tree.append(branch);
  }
  nodes[initial]!.onPress?.();
  return tree;
}
