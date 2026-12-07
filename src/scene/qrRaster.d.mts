export interface FlatQrMatrix { size: number; dark: boolean[] }
export interface FlatQrPixels { width: number; height: number; data: Uint8ClampedArray }
export function flatQrPixels(matrix: FlatQrMatrix, px: number, quiet?: number, color?: string): FlatQrPixels;
