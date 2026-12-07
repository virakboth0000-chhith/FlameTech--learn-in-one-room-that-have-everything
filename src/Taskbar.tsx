import { useEffect, useMemo, useState } from 'react';
import navigation from './navGroups.json';

export type TaskbarItem =
  | {
      id: string;
      type: 'page';
      title: string;
      route: string;
      icon?: string;
      /** Colored-initials badge used for pages with no Font Awesome icon (e.g. cheat sheets). */
      badge?: { text: string; color: string };
    }
  | {
      id: string;
      type: 'mini-player';
      title: string;
      icon?: string;
    };

const STORAGE_KEY = 'flametech-taskbar';

const NAV_ITEMS = navigation;
const NAV_BY_ROUTE = new Map(NAV_ITEMS.map((item) => [item.route, item]));
const DEFAULT_ITEMS: TaskbarItem[] = NAV_ITEMS.filter((item) => item.defaultTaskbar)
  .sort((a, b) => (a.defaultTaskbar ?? 0) - (b.defaultTaskbar ?? 0))
  .map((item) => ({ id: item.route, type: 'page', title: item.label, route: item.route, icon: item.icon }));

function taskbarLabel(item: TaskbarItem) {
  return item.type === 'page' ? (NAV_BY_ROUTE.get(item.route)?.label || item.title) : item.title;
}

/** Routes the React shell renders itself (via the legacy-page iframe).
 *  Anything pinned outside this set (cheat sheets, calendar.html, ...) is a
 *  real standalone file, so the taskbar opens it with a normal navigation
 *  instead of trying to SPA-route to it. */
const SPA_ROUTES = new Set([
  '/', ...NAV_ITEMS.map((item) => item.route), '/login', '/set-timer',
]);

function readItems(): TaskbarItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      return DEFAULT_ITEMS;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item: TaskbarItem) => {
      if (item?.type !== 'page') return item;
      const navItem = NAV_BY_ROUTE.get(item.route);
      return navItem ? { ...item, title: navItem.label, icon: navItem.icon } : item;
    });
  } catch {
    return [];
  }
}

function writeItems(items: TaskbarItem[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  window.dispatchEvent(new CustomEvent('flametech-taskbar-change'));
}

export function getTaskbarItems() {
  return readItems();
}

export function pinPage(item: { type: 'page'; title: string; route: string; icon?: string }) {
  const current = readItems().filter((x) => x.id !== item.route);
  writeItems([...current, { ...item, id: item.route }]);
}

export function unpinItem(id: string) {
  writeItems(readItems().filter((item) => item.id !== id));
}

export function pinMiniPlayer(title = 'Now Playing') {
  const current = readItems().filter((x) => x.id !== 'mini-player');
  writeItems([...current, { id: 'mini-player', type: 'mini-player', title, icon: 'fa-music' }]);
}

export function isPinned(route: string) {
  return readItems().some((item) => item.id === route);
}

function TaskbarIcon({ item }: { item: TaskbarItem }) {
  const route = item.type === 'page' ? item.route.toLowerCase() : '';
  const identity = `${route} ${item.title.toLowerCase()} ${item.icon || ''}`;
  const kind = /home|fa-house/.test(identity) ? 'home'
    : /playground|flask/.test(identity) ? 'playground'
    : /snippet|bookmark/.test(identity) ? 'snippets'
    : /skills|list-check/.test(identity) ? 'skills'
    : /progress|chart-line/.test(identity) ? 'progress'
    : /about|circle-info/.test(identity) ? 'about'
    : /backup|cloud-arrow/.test(identity) ? 'backup'
    : /ai-tool|toolbox/.test(identity) ? 'tools'
    : /ai|robot/.test(identity) ? 'ai'
    : /calendar/.test(identity) ? 'calendar'
    : /codejourney|route/.test(identity) ? 'route'
    : /development|code/.test(identity) ? 'code'
    : /typing|keyboard/.test(identity) ? 'keyboard'
    : /cheatsheet|book/.test(identity) ? 'book'
    : /login/.test(identity) ? 'login'
    : /learning-plan|road/.test(identity) ? 'road'
    : /qr/.test(identity) ? 'qr'
    : /settings|gear/.test(identity) ? 'settings'
    : /playlist|music|mini-player/.test(identity) ? 'music'
    : 'page';
  const common = { viewBox: '0 0 24 24', width: 17, height: 17, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true as const, focusable: false as const };
  switch (kind) {
    case 'home': return <svg {...common} fill="currentColor" stroke="none"><path d="M12 3 2.8 10.8a1 1 0 0 0 1.3 1.5l.9-.8V20a1 1 0 0 0 1 1h4.5v-5.5h3V21H18a1 1 0 0 0 1-1v-8.5l.9.8a1 1 0 1 0 1.3-1.5L12 3Z" /></svg>;
    case 'ai': return <svg {...common}><rect x="4" y="7" width="16" height="13" rx="4"/><path d="M12 3v4M9 13h.01M15 13h.01M9 17h6M2 12h2m16 0h2"/></svg>;
    case 'calendar': return <svg {...common}><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01"/></svg>;
    case 'route': return <svg {...common}><circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h4a3 3 0 0 0 3-3V9a3 3 0 0 1 3-3"/></svg>;
    case 'code': return <svg {...common}><path d="m8 8-4 4 4 4m8-8 4 4-4 4m-3-11-2 14"/></svg>;
    case 'keyboard': return <svg {...common}><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 12h.01M10 12h.01M14 12h.01M18 12h.01M8 15h8"/></svg>;
    case 'book': return <svg {...common}><path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v18H6.5A2.5 2.5 0 0 0 4 22zM4 4.5v15A2.5 2.5 0 0 1 6.5 17H20"/></svg>;
    case 'login': return <svg {...common}><path d="M10 17l5-5-5-5m5 5H3"/><path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7"/></svg>;
    case 'road': return <svg {...common}><path d="M8 22 10 2m6 20L14 2m-2 4v3m0 3v3m0 3v2"/></svg>;
    case 'tools': return <svg {...common}><path d="M14.7 6.3a5 5 0 0 0-6.4 6.4L3 18l3 3 5.3-5.3a5 5 0 0 0 6.4-6.4L15 12l-3-3z"/></svg>;
    case 'qr': return <svg {...common}><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM19 14v2m-2 3h4v2h-4z"/></svg>;
    case 'settings': return <svg {...common}><circle cx="12" cy="12" r="3"/><path d="M19 13.5a7 7 0 0 0 0-3l2-1.5-2-3.5-2.3 1a8 8 0 0 0-2.6-1.5L13.7 2h-3.5l-.4 3a8 8 0 0 0-2.6 1.5l-2.3-1-2 3.5 2 1.5a7 7 0 0 0 0 3l-2 1.5 2 3.5 2.3-1a8 8 0 0 0 2.6 1.5l.4 3h3.5l.4-3a8 8 0 0 0 2.6-1.5l2.3 1 2-3.5z"/></svg>;
    case 'music': return <svg {...common}><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>;
    case 'playground': return <svg {...common}><path d="M10 2v6L4.5 18.5A2 2 0 0 0 6.3 21.5h11.4a2 2 0 0 0 1.8-3L14 8V2M8.5 2h7M7.5 15h9"/></svg>;
    case 'progress': return <svg {...common}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>;
    case 'about': return <svg {...common}><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/></svg>;
    case 'backup': return <svg {...common}><path d="M12 3v12m0 0l-4-4m4 4l4-4M4 17v3h16v-3"/></svg>;
    case 'skills': return <svg {...common}><path d="M9 6h11M9 12h11M9 18h11M3.5 6l1.2 1.2L7 4.9M3.5 12l1.2 1.2L7 10.9M3.5 18l1.2 1.2L7 16.9"/></svg>;
    case 'snippets': return <svg {...common}><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/></svg>;
    default: return <svg {...common}><path d="M5 3h9l5 5v13H5zM14 3v5h5M8 13h8M8 17h8"/></svg>;
  }
}

type Props = {
  currentRoute: string;
  onNavigate: (route: string) => void;
  onOpenMiniPlayer: () => void;
};

export default function Taskbar({ currentRoute, onNavigate, onOpenMiniPlayer }: Props) {
  const [items, setItems] = useState<TaskbarItem[]>(readItems);

  useEffect(() => {
    const sync = () => setItems(readItems());
    window.addEventListener('storage', sync);
    window.addEventListener('flametech-taskbar-change', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('flametech-taskbar-change', sync);
    };
  }, []);

  const visibleItems = useMemo(() => items.filter(Boolean), [items]);
  if (!visibleItems.length) return null;

  return (
    <div className="ft-taskbar" role="toolbar" aria-label="FlameTech taskbar">
      <div className="ft-taskbar-inner">
        {visibleItems.map((item) => {
          const active = item.type === 'page' && item.route === currentRoute;
          const label = taskbarLabel(item);
          return (
            <button
              key={item.id}
              type="button"
              className={`ft-taskbar-tab${active ? ' is-active' : ''}${item.type === 'mini-player' ? ' is-player' : ''}`}
              title={label}
              aria-label={label}
              onClick={() => {
                if (item.type === 'mini-player') onOpenMiniPlayer();
                else if (SPA_ROUTES.has(item.route)) onNavigate(item.route);
                else window.location.href = item.route;
              }}
            >
              <span className="ft-taskbar-icon">
                <TaskbarIcon item={item} />
              </span>
              <span
                className="ft-taskbar-close"
                role="button"
                tabIndex={0}
                aria-label={`Close ${label}`}
                title="Close"
                onClick={(event) => {
                  event.stopPropagation();
                  unpinItem(item.id);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    event.stopPropagation();
                    unpinItem(item.id);
                  }
                }}
              >
                ×
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function iconForRoute(route: string) {
  return NAV_BY_ROUTE.get(route)?.icon || 'fa-file-lines';
}
