export const QR_COLORS = {
  forest: { name: 'Forest', hex: '#14532d' },
  rust: { name: 'Rust', hex: '#7c2d12' },
  berry: { name: 'Berry', hex: '#9d174d' },
  navy: { name: 'Navy', hex: '#1e3a5f' },
  black: { name: 'Classic black', hex: '#000000' },
};

export const AUTO_QR_COLOR = {
  spring: 'berry', summer: 'forest', autumn: 'rust', winter: 'navy',
};

/** Accepts only opaque six-digit hex colors with safe contrast and luminance. */
export function validateQrColor(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return false;
  const channels = [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16));
  const gray = 0.299 * channels[0] + 0.587 * channels[1] + 0.114 * channels[2];
  if (gray > 90) return false;
  const linear = channels.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  return 1.05 / (luminance + 0.05) >= 7;
}
