/**
 * One tab plays at a time: the newest. Taking a turn ends it everywhere else, also in a tab that is asleep in the background.
 * Browsers without locks play on as before.
 */
export function turns(onLost: () => void): () => Promise<void> {
  let mine = false;
  return () => new Promise((resolve) => {
    if (mine) { resolve(); return; }
    const lost = () => {
      if (mine) { mine = false; onLost(); }
      resolve();
    };
    try {
      if (!navigator.locks) { resolve(); return; }
      navigator.locks.request('prismwatch.turn', { steal: true }, () => {
        mine = true;
        resolve();
        // Kept until another tab takes it or this one closes.
        return new Promise<void>(() => {});
      }).catch(lost);
    } catch { resolve(); }
  });
}
