export type QrColorId = 'forest' | 'rust' | 'berry' | 'navy' | 'black';
export const QR_COLORS: Record<QrColorId, { name: string; hex: string }>;
export const AUTO_QR_COLOR: Record<'spring' | 'summer' | 'autumn' | 'winter', Exclude<QrColorId, 'black'>>;
export function validateQrColor(hex: string): boolean;
