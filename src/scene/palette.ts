export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';

export interface Palette {
  id: SeasonId;
  label: string;
  /** Canopy colours, sampled per leaf. */
  leaf: string[];
  /** Darker, high-contrast tones used once the leaves settle into QR modules. */
  qrLeaf: string[];
  bark: string;
  barkDark: string;
  hedge: string[];
  /** Colour of the raised (dark) QR modules on the ground slab. */
  moduleDark: string;
  moduleLight: string;
  slab: string;
  ground: string;
}

/**
 * Spring lets the visitor repaint the blossom. Each swatch carries a canopy
 * tone and a much deeper `qr` tone: once the leaves become code modules they
 * have to stay dark enough for a scanner to binarise against the pale plot.
 */
export const BLOSSOM_SWATCHES = [
  { id: 'blush', label: 'Blush', leaf: ['#f4b8cf', '#efa4c2', '#f8cfe0', '#e88fb2'], qr: ['#5e2340', '#4e1c35', '#6b2b4a'] },
  { id: 'lilac', label: 'Lilac', leaf: ['#c3aae6', '#b295dd', '#d6c4f0', '#a17fd2'], qr: ['#392556', '#2f1e48', '#432d63'] },
  { id: 'poppy', label: 'Poppy', leaf: ['#ef7c72', '#e35f56', '#f59a92', '#d64c45'], qr: ['#5c1a16', '#4d1512', '#69211c'] },
  { id: 'honey', label: 'Honey', leaf: ['#f2c25c', '#e8b141', '#f7d585', '#dda32c'], qr: ['#543c08', '#463105', '#61470d'] },
  { id: 'sky', label: 'Sky', leaf: ['#7cb6ea', '#63a4e0', '#9dcbf2', '#4a92d6'], qr: ['#16324d', '#122942', '#1b3b5a'] },
  { id: 'snow', label: 'Snow', leaf: ['#f4f1ea', '#e8e3d8', '#fbfaf6', '#ddd6c8'], qr: ['#46403a', '#3a3531', '#514a43'] },
] as const;

export type BlossomId = (typeof BLOSSOM_SWATCHES)[number]['id'];

export const SEASONS: Record<SeasonId, Palette> = {
  spring: {
    id: 'spring',
    label: 'Spring',
    leaf: ['#f4b8cf', '#efa4c2', '#f8cfe0', '#e88fb2'],
    qrLeaf: ['#5e2340', '#4e1c35', '#6b2b4a'],
    bark: '#8b6a4c',
    barkDark: '#5e4630',
    hedge: ['#8fbf6a', '#7bad57', '#a2cd7e'],
    moduleDark: '#111c2d',
    moduleLight: '#fdfbf6',
    slab: '#cfc9bb',
    ground: '#111c2d',
  },
  summer: {
    id: 'summer',
    label: 'Summer',
    leaf: ['#6ab24a', '#5aa03c', '#84c664', '#4c8f31'],
    qrLeaf: ['#255417', '#1e4512', '#2c631d'],
    bark: '#8b6a4c',
    barkDark: '#5e4630',
    hedge: ['#7ec25a', '#6bb047', '#93d06f'],
    moduleDark: '#111c2d',
    moduleLight: '#fdfbf6',
    slab: '#cfc9bb',
    ground: '#111c2d',
  },
  autumn: {
    id: 'autumn',
    label: 'Autumn',
    leaf: ['#f2a13c', '#e8842a', '#f7c05e', '#d96a1f', '#bd4538', '#738748'],
    qrLeaf: ['#8a400c', '#763409', '#9c4c12'],
    bark: '#6f5540',
    barkDark: '#4a382a',
    hedge: ['#dcb84a', '#c9a437', '#e8cc6a'],
    moduleDark: '#111c2d',
    moduleLight: '#fdfbf6',
    slab: '#cfc9bb',
    ground: '#111c2d',
  },
  winter: {
    id: 'winter', label: 'Winter',
    leaf: ['#e9f0f3', '#d4e0e8', '#c1d1dc', '#f7fafb'],
    qrLeaf: ['#26343d', '#1d2931', '#33444e'],
    bark: '#7b8791', barkDark: '#4b5965',
    hedge: ['#b6c5c9', '#91a6ac', '#d5ddda'],
    moduleDark: '#111c2d', moduleLight: '#fdfbf6', slab: '#cfc9bb', ground: '#111c2d',
  },
};

export const SEASON_ORDER: SeasonId[] = ['spring', 'summer', 'autumn', 'winter'];
