// 新天体探索で見つかる天体の名前・得点・希少度・説明・描画色をまとめる。
// 同じ希少度の中での出現しやすさだけをweightで調整する。
// 希少度の内部IDは記録・称号の stats（rarity_ss など）と共通なので変えず、画面の表記だけを RARITY_LABEL で決める。
export type Rarity = 'N' | 'R' | 'SR' | 'SS' | 'SSR' | 'HYPER';

/** 低い順。図鑑の並びと表記に使う */
export const RARITY_ORDER: readonly Rarity[] = ['N', 'R', 'SR', 'SS', 'SSR', 'HYPER'];
/** 画面に出す表記（内部ID SS は SSR、SSR は UR と書く） */
export const RARITY_LABEL: Readonly<Record<Rarity, string>> = {
  N: 'N', R: 'R', SR: 'SR', SS: 'SSR', SSR: 'UR', HYPER: 'HYPER',
};
export type CelestialKind = 'star' | 'brown-dwarf' | 'blue-star' | 'ring-star' | 'sunflower-star'
  | 'white-dwarf' | 'cat-star' | 'triangle-star' | 'square-star' | 'red-giant' | 'american-star'
  | 'donut-star' | 'death-star' | 'neutron-star' | 'cyber-star' | 'mutant-star' | 'crystal-star'
  | 'kero-star' | 'black-hole' | 'rainbow-star'
  | 'red-dwarf' | 'orange-star' | 'ice-planet' | 'ocean-planet' | 'dune-planet' | 'comet'
  | 'binary-star' | 'snowman-comet' | 'gear-star' | 'honeycomb-star' | 'rabbit-moon'
  | 'jellyfish-star' | 'ribbon-star' | 'marble-planet' | 'lava-planet' | 'thunder-planet'
  | 'planetary-nebula' | 'pixel-star' | 'mobius-star' | 'music-box-star' | 'octopus-star'
  | 'triple-star' | 'steampunk-star' | 'chandelier-star' | 'hourglass-star' | 'space-whale'
  | 'star-eater' | 'white-hole' | 'genesis-egg' | 'dyson-sphere'
  | 'gas-giant' | 'rocky-moon' | 'asteroid' | 'dust-cloud' | 'ringed-planet' | 'forest-planet'
  | 'candy-planet' | 'pudding-star' | 'cloud-planet' | 'meteor' | 'polka-planet' | 'star-cluster'
  | 'crescent-moon' | 'bubble-planet' | 'aurora-planet' | 'origami-star' | 'ufo-star'
  | 'sun' | 'solar-system' | 'earth';

export interface CelestialDefinition {
  kind: CelestialKind;
  name: string;
  points: number;
  rarity: Rarity;
  weight: number;
  description: string;
  color: string;
}

export const CELESTIALS = [
  { kind: 'star', name: '恒星', points: 100, rarity: 'N', weight: 5,
    description: '水素の核融合で輝く、宇宙の灯台。', color: '#ffd089' },
  { kind: 'brown-dwarf', name: '褐色矮星', points: 50, rarity: 'N', weight: 2,
    description: '恒星になるには質量が足りなかった、淡く光る天体。', color: '#c27c5b' },
  { kind: 'blue-star', name: '青色恒星', points: 150, rarity: 'N', weight: 2,
    description: '高い温度で青白く輝く、若く大きな星。', color: '#75bcff' },
  { kind: 'ring-star', name: 'リング恒星', points: 180, rarity: 'N', weight: 1.5,
    description: '光の環をまとい、宇宙に輪を描く星。', color: '#f3c2ff' },
  { kind: 'sunflower-star', name: 'ヒマワリ恒星', points: 120, rarity: 'N', weight: 1.5,
    description: '花びらのような光が広がる、ひなた色の星。', color: '#ffe36c' },
  { kind: 'white-dwarf', name: '白色矮星', points: 400, rarity: 'R', weight: 4,
    description: '燃料を使い果たした恒星に残る、小さく熱い核。', color: '#a9e9ff' },
  { kind: 'cat-star', name: 'ネコ型恒星', points: 222, rarity: 'R', weight: 2,
    description: '耳としっぽをもつ、気まぐれな星。', color: '#ff9fd3' },
  { kind: 'triangle-star', name: 'サンカク恒星', points: 400, rarity: 'R', weight: 2,
    description: '四つの三角形でできた、正四面体の不思議な星。', color: '#79f2d0' },
  { kind: 'square-star', name: 'マシカク恒星', points: 600, rarity: 'R', weight: 1.5,
    description: '八つの面がきらめく、正八面体の幾何学的な星。', color: '#79d9f2' },
  { kind: 'red-giant', name: '赤色巨星', points: 250, rarity: 'R', weight: 2,
    description: '長い時を経て大きく膨らんだ、赤く輝く星。', color: '#ff8a65' },
  { kind: 'american-star', name: 'アメリカンスター', points: 500, rarity: 'R', weight: 1,
    description: '赤と白のしま模様に、青い星々が踊る天体。', color: '#ed6585' },
  { kind: 'donut-star', name: 'ドーナツ恒星', points: 350, rarity: 'R', weight: 1.5,
    description: '真ん中がぽっかり空いた、甘そうな光のリング。', color: '#eeb18b' },
  { kind: 'death-star', name: 'デススター', points: 0, rarity: 'R', weight: 0.7,
    description: '宇宙船を撃墜する危険な人工天体。観測後は直前の星へ戻る。', color: '#9ca6b3' },
  { kind: 'neutron-star', name: '中性子星', points: 1_000, rarity: 'SR', weight: 4,
    description: '超新星のあとに残る、超高密度の星。', color: '#8b9dff' },
  { kind: 'cyber-star', name: 'サイバースター', points: 800, rarity: 'SR', weight: 2,
    description: '光の回路が表面を駆け巡る、電子の星。', color: '#54f7ef' },
  { kind: 'mutant-star', name: 'ミュータントスター', points: 900, rarity: 'SR', weight: 2,
    description: '形をゆらゆら変える、正体不明の変異天体。', color: '#b6ef6a' },
  { kind: 'crystal-star', name: 'クリスタル恒星', points: 1_200, rarity: 'SR', weight: 2,
    description: '透明な結晶が重なり、光を幾重にも反射する星。', color: '#b0f1ff' },
  { kind: 'kero-star', name: 'ケロケロ共和星', points: 2_222, rarity: 'SS', weight: 1,
    description: 'カエルたちが仲よく暮らす、緑の小さな共和国。', color: '#86df7c' },
  { kind: 'black-hole', name: 'ブラックホール', points: 3_000, rarity: 'SSR', weight: 3,
    description: '光さえ脱出できない、強い重力の天体。', color: '#b693ff' },
  { kind: 'rainbow-star', name: 'レインボー恒星', points: 5_000, rarity: 'SSR', weight: 1,
    description: '七色の光が巡る、めったに出会えない星。', color: '#ffa9ed' },
  // 保存済み図鑑の並びを保つため、新しい種類は既存20種類の後ろへ追加する。
  { kind: 'red-dwarf', name: '赤色矮星', points: 90, rarity: 'N', weight: 2,
    description: '小さな赤い光で、長い長い時間を照らし続ける恒星。', color: '#ff775e' },
  { kind: 'orange-star', name: '橙色恒星', points: 110, rarity: 'N', weight: 2,
    description: 'あたたかな橙色に輝く、穏やかな宇宙の灯。', color: '#ffa750' },
  { kind: 'ice-planet', name: '氷の惑星', points: 100, rarity: 'N', weight: 1.5,
    description: '厚い氷の大地に、青白い亀裂が走る惑星。', color: '#b6ecff' },
  { kind: 'ocean-planet', name: '海洋惑星', points: 120, rarity: 'N', weight: 1.5,
    description: 'どこまでも続く海と、白い雲に包まれた惑星。', color: '#4cbbef' },
  { kind: 'dune-planet', name: '砂丘惑星', points: 100, rarity: 'N', weight: 1.5,
    description: '金色の砂丘が幾重にも連なる、乾いた惑星。', color: '#e8bc73' },
  { kind: 'comet', name: 'ほうき星', points: 140, rarity: 'N', weight: 1.3,
    description: '氷とちりを長い尾にして、暗闇を横切る彗星。', color: '#b0f7ef' },
  { kind: 'binary-star', name: '連星', points: 320, rarity: 'R', weight: 1.5,
    description: '二つの恒星が互いのまわりを巡る、光のペア。', color: '#ffc68f' },
  { kind: 'snowman-comet', name: '雪だるま彗星', points: 240, rarity: 'R', weight: 1,
    description: '丸い氷が二つつながった、雪だるま姿の彗星。', color: '#d9f7ff' },
  { kind: 'gear-star', name: '歯車恒星', points: 450, rarity: 'R', weight: 1.2,
    description: 'ぎざぎざの光輪が回り続ける、宇宙の歯車。', color: '#d9bd7b' },
  { kind: 'honeycomb-star', name: 'ハニカム恒星', points: 360, rarity: 'R', weight: 1.2,
    description: '六角形の光の部屋が、蜂の巣のように並ぶ星。', color: '#ffd65c' },
  { kind: 'rabbit-moon', name: 'ウサギ月', points: 333, rarity: 'R', weight: 1.2,
    description: '長い耳をぴんと立てて、星空を見上げる月。', color: '#f4d5f0' },
  { kind: 'jellyfish-star', name: 'クラゲ星', points: 420, rarity: 'R', weight: 1.2,
    description: '透き通った傘と光る触手で、宇宙を漂う星。', color: '#afafff' },
  { kind: 'ribbon-star', name: 'リボン恒星', points: 280, rarity: 'R', weight: 1,
    description: '二つの光の輪をきゅっと結んだ、リボン形の星。', color: '#ff91bb' },
  { kind: 'marble-planet', name: 'ビー玉惑星', points: 350, rarity: 'R', weight: 1.2,
    description: '透明な球の奥で、色の渦がくるりと踊る惑星。', color: '#81e1d4' },
  { kind: 'lava-planet', name: '溶岩惑星', points: 800, rarity: 'SR', weight: 1.5,
    description: '黒い地殻のすき間から、赤い溶岩があふれる惑星。', color: '#ff7844' },
  { kind: 'thunder-planet', name: '雷雲惑星', points: 900, rarity: 'SR', weight: 1.3,
    description: '紫の嵐の中を、稲妻が絶え間なく駆け巡る惑星。', color: '#c1a1ff' },
  { kind: 'planetary-nebula', name: '惑星状星雲', points: 1_000, rarity: 'SR', weight: 1.3,
    description: '恒星が放ったガスが、淡い光の輪になって広がる星雲。', color: '#80e3d7' },
  { kind: 'pixel-star', name: 'ピクセル恒星', points: 880, rarity: 'SR', weight: 1,
    description: '四角い光の粒でできた、どこか懐かしい恒星。', color: '#7cffa3' },
  { kind: 'mobius-star', name: 'メビウス恒星', points: 1_200, rarity: 'SR', weight: 1,
    description: '光の帯が一度ねじれ、表も裏もつながっている星。', color: '#b0a2ff' },
  { kind: 'music-box-star', name: 'オルゴール星', points: 1_100, rarity: 'SR', weight: 1,
    description: '小さな光の歯が並ぶ、静かな宇宙のオルゴール。', color: '#f2bcdf' },
  { kind: 'octopus-star', name: 'タコ足恒星', points: 888, rarity: 'SR', weight: 1.1,
    description: '八本の光る腕を伸ばして、宇宙をつかむ恒星。', color: '#ff9fa3' },
  { kind: 'triple-star', name: '三重連星', points: 1_500, rarity: 'SS', weight: 1.8,
    description: '三つの恒星が重力で結ばれた、にぎやかな星の家族。', color: '#ffcf88' },
  { kind: 'steampunk-star', name: 'スチームパンクスター', points: 1_600, rarity: 'SS', weight: 1.4,
    description: '真鍮の歯車と白い蒸気に包まれた、不思議な機関星。', color: '#cba267' },
  { kind: 'chandelier-star', name: 'シャンデリア星', points: 1_700, rarity: 'SS', weight: 1.3,
    description: '垂れ下がる光の結晶が、宇宙の大広間を照らす星。', color: '#ffe8ab' },
  { kind: 'hourglass-star', name: '砂時計恒星', points: 1_800, rarity: 'SS', weight: 1.2,
    description: 'くびれた二つの光の雲のあいだを、星の砂が流れる恒星。', color: '#e5b1ff' },
  { kind: 'space-whale', name: '宇宙クジラ星', points: 2_000, rarity: 'SS', weight: 1,
    description: '大きな尾と光の潮吹きをもつ、宇宙を泳ぐ星。', color: '#80c6f2' },
  { kind: 'star-eater', name: '星喰い花', points: 3_500, rarity: 'SSR', weight: 1.5,
    description: '星の光を集めて花びらを開く、巨大な宇宙の花。', color: '#e296db' },
  { kind: 'white-hole', name: 'ホワイトホール', points: 4_000, rarity: 'SSR', weight: 1.5,
    description: 'まばゆい光を外へ噴き出す、仮説から生まれた天体。', color: '#e5fbff' },
  { kind: 'genesis-egg', name: '創世のたまご', points: 4_200, rarity: 'SSR', weight: 1.2,
    description: 'ひび割れた殻の向こうで、新しい宇宙の光が息づくたまご。', color: '#e0d0ff' },
  { kind: 'dyson-sphere', name: 'ダイソン球', points: 4_500, rarity: 'SSR', weight: 1,
    description: '恒星を巨大な構造物で囲み、その光を集める宇宙の建造物。', color: '#a6d5bb' },
  // 70種への追加。保存番号と抽選の並びを保つため、既存50種類の後ろへ足す。
  { kind: 'gas-giant', name: 'しま模様ガス惑星', points: 130, rarity: 'N', weight: 1.4,
    description: '色とりどりの雲の帯が、ゆっくり流れる巨大な惑星。', color: '#e0a878' },
  { kind: 'rocky-moon', name: 'クレーター衛星', points: 70, rarity: 'N', weight: 1.4,
    description: '無数のくぼみが刻まれた、静かな灰色の衛星。', color: '#b9b4ad' },
  { kind: 'asteroid', name: '小惑星', points: 60, rarity: 'N', weight: 1.4,
    description: 'ごつごつした岩のかたまり。宇宙の小さな旅人。', color: '#a08b76' },
  { kind: 'dust-cloud', name: '星間雲', points: 80, rarity: 'N', weight: 1.2,
    description: 'ちりとガスがふわりと集まった、星のゆりかご。', color: '#9fa6e0' },
  { kind: 'ringed-planet', name: '環のある惑星', points: 160, rarity: 'N', weight: 1.2,
    description: '氷のかけらの環を、帽子のつばのようにまとう惑星。', color: '#e8d39a' },
  { kind: 'forest-planet', name: '森の惑星', points: 150, rarity: 'N', weight: 1.2,
    description: '深い緑の森におおわれた、息づく惑星。', color: '#6fc66f' },
  { kind: 'candy-planet', name: 'キャンディ惑星', points: 120, rarity: 'N', weight: 1.1,
    description: 'ぐるぐるの渦巻き模様が甘く光る、飴玉の惑星。', color: '#ff9ccf' },
  { kind: 'pudding-star', name: 'プリン星', points: 110, rarity: 'N', weight: 1.1,
    description: 'カラメル色の頭をぷるんと揺らす、やわらかい星。', color: '#f6cf6b' },
  { kind: 'cloud-planet', name: '雲の惑星', points: 90, rarity: 'N', weight: 1.2,
    description: '白い雲が何層も重なり、地表の見えない惑星。', color: '#e4f0ff' },
  { kind: 'meteor', name: '流れ星', points: 100, rarity: 'N', weight: 1.2,
    description: '光の尾を引いて駆けていく、願いごとの星。', color: '#fff3a8' },
  { kind: 'polka-planet', name: '水玉惑星', points: 100, rarity: 'N', weight: 1.1,
    description: '大小の水玉がちりばめられた、ポップな惑星。', color: '#7fd0ff' },
  { kind: 'star-cluster', name: '散開星団', points: 140, rarity: 'N', weight: 1.1,
    description: '同じ雲から生まれた若い星たちが、肩を寄せ合う星の群れ。', color: '#bcd8ff' },
  { kind: 'crescent-moon', name: '三日月', points: 90, rarity: 'N', weight: 1.2,
    description: '細い弓の形に光る、夜空のしおり。', color: '#fff0b8' },
  { kind: 'bubble-planet', name: 'シャボン玉惑星', points: 120, rarity: 'N', weight: 1.1,
    description: '虹色の膜がゆらめく、はじけそうではじけない惑星。', color: '#c8f3ff' },
  { kind: 'aurora-planet', name: 'オーロラ惑星', points: 380, rarity: 'R', weight: 1.2,
    description: '両極に光のカーテンがたなびく、凍てついた惑星。', color: '#7dffc6' },
  { kind: 'origami-star', name: '折り鶴星', points: 300, rarity: 'R', weight: 1,
    description: '光の紙を折り重ねて生まれた、鶴の形の星。', color: '#ffb2b2' },
  { kind: 'ufo-star', name: '円盤星', points: 420, rarity: 'R', weight: 1,
    description: '光の窓を並べて浮かぶ、だれかの乗り物のような星。', color: '#a9f0c6' },
  { kind: 'sun', name: '太陽', points: 1_300, rarity: 'SR', weight: 1,
    description: 'わたしたちの空を照らす、ありふれていて特別な恒星。', color: '#ffc04d' },
  { kind: 'solar-system', name: '太陽系', points: 3_000, rarity: 'SS', weight: 1,
    description: '太陽と八つの惑星が、同じ向きに巡り続ける小さな家族。', color: '#ffd27a' },
  { kind: 'earth', name: '地球', points: 10_000, rarity: 'HYPER', weight: 1,
    description: 'はるか遠くまで来て、ようやく見つけたふるさと。', color: '#5aa8ff' },
] as const satisfies readonly CelestialDefinition[];

export const CELESTIAL_BY_KIND = Object.fromEntries(
  CELESTIALS.map((definition) => [definition.kind, definition]),
) as Readonly<Record<CelestialKind, CelestialDefinition>>;
