// 色違い天体の配色。輪郭と明暗を残し、通常の図柄を別の三色へ染め替える。
import type { CelestialKind } from '../config/celestials';

export interface ShinyPalette {
  dark: string;
  middle: string;
  light: string;
}

export const SHINY_PALETTES: Readonly<Record<CelestialKind, ShinyPalette>> = {
  'star': { dark: '#173d78', middle: '#45c9f3', light: '#e1ffff' },
  'brown-dwarf': { dark: '#35234f', middle: '#b789d8', light: '#f4e5ff' },
  'blue-star': { dark: '#7c2848', middle: '#ff7cad', light: '#fff0d7' },
  'ring-star': { dark: '#47336d', middle: '#cf8cf3', light: '#fff0ff' },
  'sunflower-star': { dark: '#203d57', middle: '#81cfed', light: '#e7fbff' },
  'white-dwarf': { dark: '#70451d', middle: '#ffc85c', light: '#fffde2' },
  'cat-star': { dark: '#254273', middle: '#8cbdeb', light: '#effaff' },
  'triangle-star': { dark: '#80344b', middle: '#ff959e', light: '#fff1ce' },
  'square-star': { dark: '#58367b', middle: '#c58cff', light: '#f5e8ff' },
  'red-giant': { dark: '#174b49', middle: '#62e5bf', light: '#eeffe1' },
  'american-star': { dark: '#1b4c51', middle: '#72cfa9', light: '#fff6c7' },
  'donut-star': { dark: '#174c54', middle: '#79d9c3', light: '#e7fff0' },
  'death-star': { dark: '#102d38', middle: '#32d7d5', light: '#dcfff2' },
  'neutron-star': { dark: '#5a294a', middle: '#ff84c8', light: '#fff2ff' },
  'cyber-star': { dark: '#3a255b', middle: '#ff5cae', light: '#fff0b6' },
  'mutant-star': { dark: '#52266a', middle: '#e695e4', light: '#ffe8f9' },
  'crystal-star': { dark: '#573868', middle: '#eea0cf', light: '#fff4dc' },
  'kero-star': { dark: '#754721', middle: '#f4bc51', light: '#fff6bd' },
  'black-hole': { dark: '#020814', middle: '#4aa8e8', light: '#e0fbff' },
  'rainbow-star': { dark: '#52456d', middle: '#d6c7e9', light: '#ffffe8' },
  'red-dwarf': { dark: '#153f4a', middle: '#53c8bc', light: '#dffff2' },
  'orange-star': { dark: '#403065', middle: '#b492ef', light: '#f6e7ff' },
  'ice-planet': { dark: '#56355f', middle: '#ed9ed2', light: '#fff0fb' },
  'ocean-planet': { dark: '#563480', middle: '#b38be5', light: '#ffe9b2' },
  'dune-planet': { dark: '#183653', middle: '#599fd4', light: '#def4ff' },
  'comet': { dark: '#783f30', middle: '#ffb15c', light: '#ffffd7' },
  'binary-star': { dark: '#4a2564', middle: '#e18dbb', light: '#e6fff0' },
  'snowman-comet': { dark: '#536b2d', middle: '#bada71', light: '#f6ffe0' },
  'gear-star': { dark: '#214455', middle: '#6cbcc6', light: '#e0f9ff' },
  'honeycomb-star': { dark: '#4a3069', middle: '#ae8ce8', light: '#f6e8ff' },
  'rabbit-moon': { dark: '#62402c', middle: '#e5aa6a', light: '#fff5d0' },
  'jellyfish-star': { dark: '#744254', middle: '#ff9fb0', light: '#fff5e7' },
  'ribbon-star': { dark: '#265b4c', middle: '#8bd6ab', light: '#e9ffde' },
  'marble-planet': { dark: '#683629', middle: '#f3a763', light: '#fff9c4' },
  'lava-planet': { dark: '#0c1d3d', middle: '#568fe9', light: '#c9faff' },
  'thunder-planet': { dark: '#254a3a', middle: '#7fc777', light: '#fff4a2' },
  'planetary-nebula': { dark: '#593c20', middle: '#e5aa56', light: '#fff6c7' },
  'pixel-star': { dark: '#632953', middle: '#fa87c2', light: '#ffefcb' },
  'mobius-star': { dark: '#6e3e22', middle: '#e9a257', light: '#fff3c5' },
  'music-box-star': { dark: '#302b5f', middle: '#9b9ee6', light: '#f2eaff' },
  'octopus-star': { dark: '#204c43', middle: '#67c7a9', light: '#dfffe1' },
  'triple-star': { dark: '#4c3762', middle: '#c992d9', light: '#faffdc' },
  'steampunk-star': { dark: '#233a62', middle: '#799ed3', light: '#e6f5ff' },
  'chandelier-star': { dark: '#50316a', middle: '#ba8fdf', light: '#fef0ff' },
  'hourglass-star': { dark: '#124a4c', middle: '#73d1c5', light: '#edfff2' },
  'space-whale': { dark: '#562749', middle: '#d77db6', light: '#ffe9f4' },
  'star-eater': { dark: '#164936', middle: '#8ac96b', light: '#f6ffe2' },
  'white-hole': { dark: '#423264', middle: '#b18dec', light: '#f5ebff' },
  'genesis-egg': { dark: '#153a47', middle: '#61cec7', light: '#e4ffff' },
  'dyson-sphere': { dark: '#16363f', middle: '#72d8c5', light: '#dcffff' },
  'gas-giant': { dark: '#1d3a5c', middle: '#6fb2e0', light: '#e6f6ff' },
  'rocky-moon': { dark: '#4b2f1f', middle: '#d79a63', light: '#fff1d6' },
  'asteroid': { dark: '#2c2f5c', middle: '#8f97e8', light: '#eef0ff' },
  'dust-cloud': { dark: '#5c2a3a', middle: '#ef8fae', light: '#fff0f4' },
  'ringed-planet': { dark: '#203f52', middle: '#7cc7d6', light: '#ecffff' },
  'forest-planet': { dark: '#5a2d1c', middle: '#e8924a', light: '#fff2c9' },
  'candy-planet': { dark: '#1e4a3c', middle: '#6ed6a8', light: '#efffe8' },
  'pudding-star': { dark: '#3d2457', middle: '#b98ae6', light: '#fbefff' },
  'cloud-planet': { dark: '#6a4a14', middle: '#f0c45a', light: '#fffbe0' },
  'meteor': { dark: '#3b2266', middle: '#b48cff', light: '#f6efff' },
  'polka-planet': { dark: '#6b2c2c', middle: '#ff9b7a', light: '#fff1e2' },
  'star-cluster': { dark: '#5e3a17', middle: '#ffbf63', light: '#fff8de' },
  'crescent-moon': { dark: '#183d5e', middle: '#6cc0f0', light: '#e9fbff' },
  'bubble-planet': { dark: '#3e2a62', middle: '#d39cf2', light: '#fff4ff' },
  'aurora-planet': { dark: '#5b1f4a', middle: '#ff79c3', light: '#fff0fa' },
  'origami-star': { dark: '#1b4458', middle: '#6fd0e8', light: '#ecfdff' },
  'ufo-star': { dark: '#5a2240', middle: '#f087b9', light: '#fff0f7' },
  'sun': { dark: '#14305e', middle: '#4fb4f0', light: '#e9fbff' },
  'solar-system': { dark: '#2b1d5c', middle: '#9b86f0', light: '#f4efff' },
  'earth': { dark: '#4a1d14', middle: '#e07a4a', light: '#fff0dc' },
};

/** 一度だけ画像を染め替え、通常の透明度と細かい模様はそのまま保つ。 */
export function recolorCelestial(canvas: HTMLCanvasElement, kind: CelestialKind): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const palette = SHINY_PALETTES[kind];
  const rgb = (hex: string) => [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16));
  const stops = [rgb(palette.dark), rgb(palette.middle), rgb(palette.light)];
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let offset = 0; offset < pixels.data.length; offset += 4) {
    if (pixels.data[offset + 3] === 0) continue;
    const light = (pixels.data[offset]! * 0.2126 + pixels.data[offset + 1]! * 0.7152
      + pixels.data[offset + 2]! * 0.0722) / 255;
    const first = light < 0.55 ? 0 : 1;
    const mix = light < 0.55 ? light / 0.55 : (light - 0.55) / 0.45;
    for (let channel = 0; channel < 3; channel += 1) {
      pixels.data[offset + channel] = stops[first]![channel]! * (1 - mix)
        + stops[first + 1]![channel]! * mix;
    }
  }
  ctx.putImageData(pixels, 0, 0);
}
