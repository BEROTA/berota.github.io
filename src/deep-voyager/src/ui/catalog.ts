// 通常と色違いの図鑑を別々に描き、発見した姿だけ名前を見せる。
import { CELESTIALS, RARITY_LABEL, RARITY_ORDER } from '../config/celestials';
import { createCelestialThumbnail } from '../render/celestial';
import type { GameRecords } from './records';

export function renderCatalogEntries(grid: HTMLElement, records: GameRecords, shiny: boolean): void {
  const discovered = shiny ? records.shinyCatalog : records.catalog;
  const entries = document.createDocumentFragment();
  // 図鑑は希少度の低い順。同じ希少度の中は定義の並び
  const ordered = [...CELESTIALS].sort((a, b) => RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity));
  for (const celestial of ordered) {
    const known = discovered.includes(celestial.kind);
    const entry = document.createElement('article');
    entry.className = `catalog-entry${known ? '' : ' locked'}${shiny ? ' shiny-entry' : ''}`;
    if (known) entry.dataset.kind = celestial.kind;
    const picture = known ? createCelestialThumbnail(celestial.kind, 160, shiny) : document.createElement('div');
    if (!known) { picture.className = 'unknown-celestial'; picture.textContent = '?'; }
    picture.setAttribute('aria-hidden', 'true');
    const rarity = document.createElement('span');
    rarity.className = 'rarity-label';
    rarity.dataset.rarity = known ? celestial.rarity : 'unknown';
    rarity.textContent = known ? RARITY_LABEL[celestial.rarity] : '???';
    const name = document.createElement('h3');
    name.textContent = known ? `${celestial.name}${shiny ? '（色違い）' : ''}` : '未発見';
    const points = document.createElement('p');
    points.className = 'catalog-points';
    points.textContent = known ? `${celestial.points.toLocaleString('ja-JP')} pt` : '??? pt';
    const description = document.createElement('p');
    description.className = 'catalog-description';
    description.textContent = known ? celestial.description : shiny
      ? '未確認の天体に、違う色が隠れている。' : '航海の先で見つけよう。';
    entry.append(picture, rarity, name, points, description);
    entries.append(entry);
  }
  grid.replaceChildren(entries);
}
