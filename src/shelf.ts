// The room bookshelf: items the user bookmarks from the Programming Books library
// and the cheat-sheet library. Stored in localStorage so the Room (h.html) can draw them.
export type ShelfItem = { id: string; kind: 'book' | 'cheat'; title: string; sub: string; href: string; color: string };
export const SHELF_KEY = 'flametech-shelf';
const COLORS = ['#ef4444', '#f97316', '#f59e0b', '#eab308', '#84cc16', '#10b981', '#14b8a6', '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6', '#d946ef', '#ec4899', '#f43f5e'];

export function readShelf(): ShelfItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SHELF_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((x) => x && typeof x.id === 'string') : [];
  } catch { return []; }
}

function writeShelf(items: ShelfItem[]) {
  try {
    localStorage.setItem(SHELF_KEY, JSON.stringify(items));
    window.dispatchEvent(new Event('ft-shelf'));
  } catch { /* storage may be disabled */ }
}

export function isOnShelf(id: string) { return readShelf().some((x) => x.id === id); }

// Adds the item with a random colour, or removes it if it is already on the shelf. Returns true when it is on the shelf afterwards.
export function toggleShelf(item: Omit<ShelfItem, 'color'>): boolean {
  const items = readShelf();
  const i = items.findIndex((x) => x.id === item.id);
  if (i >= 0) { items.splice(i, 1); writeShelf(items); return false; }
  items.push({ ...item, color: COLORS[Math.floor(Math.random() * COLORS.length)] });
  writeShelf(items);
  return true;
}
