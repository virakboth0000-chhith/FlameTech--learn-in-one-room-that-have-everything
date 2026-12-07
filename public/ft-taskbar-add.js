/* FlameTech shared navigation and taskbar picker.
   Included by every HTML page and injected legacy shell page. */
(function () {
  'use strict';
  if (window.__ftTaskbarAddLoaded) return;
  window.__ftTaskbarAddLoaded = true;

  var STORAGE_KEY = 'flametech-taskbar';
  var PAGE_ROUTES = {
    'flametech.html': '/',
    'h.html': '/home',
    'calendar.html': '/calendar',
    'ai.html': '/ai',
    'dev.html': '/development',
    'codejourney.html': '/codejourney',
    'reference.html': '/cheatsheet',
    'tt.html': '/typing-practice',
    'l-r.html': '/login',
    'g.html': '/learning-plan',
    'tool.html': '/ai-tool',
    'hj.html': '/qr-code',
    'setting.html': '/settings',
    'playlist.html': '/playlist',
    'playground.html': '/playground',
    'snippets.html': '/snippets',
    'skills.html': '/skills',
    'progress.html': '/progress',
    'about.html': '/about',
    'backup.html': '/backup'
  };

  function navItems() {
    return Array.isArray(window.FT_NAV_GROUPS) ? window.FT_NAV_GROUPS : [];
  }

  function navItemForRoute(route) {
    var items = navItems();
    for (var i = 0; i < items.length; i++) {
      if (items[i].route === route) return items[i];
    }
    return null;
  }

  function defaultItems() {
    return navItems().filter(function (item) { return item.defaultTaskbar; })
      .sort(function (a, b) { return a.defaultTaskbar - b.defaultTaskbar; })
      .map(function (item) {
      return { id: item.route, type: 'page', title: item.label, route: item.route, icon: item.icon };
    });
  }

  function loadMiniCinder() {
    if (window.__ftMiniCinderLoaded || document.getElementById('ft-mini-cinder-script')) return;
    var script = document.createElement('script');
    script.id = 'ft-mini-cinder-script';
    script.src = '/mini-cinder.js';
    script.defer = true;
    (document.head || document.documentElement).appendChild(script);
  }

  function readItems() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw === null) return defaultItems();
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.map(function (item) {
        if (!item || item.type !== 'page') return item;
        var navItem = navItemForRoute(item.route);
        return navItem ? Object.assign({}, item, { title: navItem.label, icon: navItem.icon }) : item;
      });
    } catch (error) {
      console.error('Unable to read taskbar pins.', error);
      return [];
    }
  }

  function writeItems(items) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch (error) {
      console.error('Unable to save taskbar pins.', error);
      return false;
    }
    if (window.parent && window.parent !== window) {
      window.parent.dispatchEvent(new window.parent.CustomEvent('flametech-taskbar-change'));
    }
    window.dispatchEvent(new CustomEvent('flametech-taskbar-change'));
    return true;
  }

  function isPinned(route) {
    return readItems().some(function (item) { return item && item.id === route; });
  }

  function currentRoute() {
    if (window.FT_CURRENT_ROUTE) return window.FT_CURRENT_ROUTE;
    var pathname = location.pathname;
    try {
      if (window.parent !== window) pathname = window.parent.location.pathname;
    } catch (error) {
      console.error('Unable to read parent route for taskbar.', error);
    }
    var route = PAGE_ROUTES[(decodeURIComponent(pathname).split('/').pop() || '').toLowerCase()];
    return route || pathname;
  }

  function currentPage() {
    var route = currentRoute();
    var item = navItemForRoute(route);
    if (item) return { id: route, type: 'page', title: item.label, route: route, icon: item.icon };
    if (route === '/') return { id: route, type: 'page', title: 'FlameTech', route: route, icon: 'fa-code' };

    var meta = document.querySelector('meta[name="ft-taskbar"]');
    var detail = null;
    if (meta) {
      try { detail = JSON.parse(meta.getAttribute('content')); } catch (error) {
        console.error('Unable to read taskbar metadata.', error);
      }
    }
    var title = detail && detail.title ? detail.title : (document.title || 'Page');
    var current = { id: route, type: 'page', title: title, route: route, icon: 'fa-file-lines' };
    if (/\/referencelink\//i.test(location.pathname)) {
      current.badge = {
        text: detail && detail.badge ? detail.badge : title.slice(0, 2).toUpperCase(),
        color: detail && detail.color ? detail.color : '#6366f1'
      };
    }
    return current;
  }

  function makeButton() {
    var button = document.createElement('button');
    button.type = 'button';
    button.id = 'ftAddTaskbarBtn';
    button.className = 'ft-add-btn';
    button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-label', 'Add to taskbar');
    button.title = 'Add to taskbar';
    button.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      setPanelOpen(panel.hidden, 'picker');
    });
    return button;
  }

  function addStyle() {
    if (document.getElementById('ft-add-style')) return;
    var css = [
      '.ft-add-btn{position:relative;display:inline-flex;align-items:center;justify-content:center;flex:0 0 42px;width:42px;height:42px;min-width:42px;min-height:42px;padding:0;margin:0 8px 0 0;border-radius:50%;cursor:pointer;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.16);color:var(--secondary,#05d9e8);box-shadow:0 8px 22px rgba(0,0,0,.12);transition:transform .18s,border-color .18s,background .18s,color .18s;line-height:1;font:inherit;-webkit-tap-highlight-color:transparent}',
      '.ft-add-btn svg{width:18px;height:18px;display:block;pointer-events:none}',
      '.ft-add-btn:hover{transform:translateY(-1px);border-color:var(--secondary,#05d9e8)}',
      '.ft-add-btn:focus-visible{outline:2px solid var(--secondary,#05d9e8);outline-offset:2px}',
      '.light-mode .ft-add-btn{background:rgba(255,255,255,.72);border-color:rgba(95,143,63,.22);color:#4f7f32;box-shadow:0 8px 22px rgba(15,23,42,.08)}',
      '.ft-injected-learning-toggle{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:42px;padding:0 12px;border:1px solid rgba(255,255,255,.16);border-radius:12px;background:rgba(255,255,255,.05);color:var(--secondary,#05d9e8);box-shadow:0 8px 22px rgba(0,0,0,.12);font:650 12px/1.2 Inter,Segoe UI,sans-serif;cursor:pointer;white-space:nowrap}',
      '.ft-injected-learning-toggle:hover{border-color:var(--secondary,#05d9e8);background:rgba(5,217,232,.1)}',
      '.ft-injected-learning-toggle:focus-visible{outline:2px solid var(--secondary,#05d9e8);outline-offset:2px}',
      '.light-mode .ft-injected-learning-toggle{background:rgba(255,255,255,.76);border-color:rgba(37,99,235,.16);color:#0f766e;box-shadow:0 8px 22px rgba(15,23,42,.08)}',
      '.ft-mobile-learning-toggle{position:fixed!important;top:64px!important;right:12px!important;z-index:1102!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;min-height:42px!important;padding:0 12px!important;border:1px solid rgba(255,255,255,.16)!important;border-radius:12px!important;background:rgba(8,12,25,.94)!important;color:#67d8d4!important;box-shadow:0 8px 22px rgba(0,0,0,.2)!important;font:650 12px/1.2 Inter,Segoe UI,sans-serif!important;white-space:nowrap!important}',
      '.light-mode .ft-mobile-learning-toggle{background:rgba(255,255,255,.96)!important;border-color:rgba(37,99,235,.16)!important;color:#0f766e!important;box-shadow:0 8px 22px rgba(15,23,42,.1)!important}',
      '.ft-injected-learning-toggle.is-floating{position:fixed;top:14px;right:68px;z-index:1101}',
      '.ft-theme-host .ft-add-btn{margin:0}',
      '.ft-add-btn.is-floating{position:fixed;top:14px;right:14px;margin:0;z-index:1100}',
      '.ft-nav-panel{position:fixed;z-index:2147483000;width:min(940px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto;padding:16px;border:1px solid rgba(255,255,255,.15);border-radius:18px;background:rgba(8,12,25,.97);color:#e8eef8;box-shadow:0 22px 65px rgba(0,0,0,.48);backdrop-filter:blur(22px) saturate(1.3);font:500 13px/1.35 Inter,Segoe UI,sans-serif;overscroll-behavior:contain}',
      '.light-mode .ft-nav-panel{background:rgba(255,255,255,.98);border-color:rgba(37,99,235,.16);color:#172033;box-shadow:0 22px 65px rgba(15,23,42,.2)}',
      '.ft-nav-panel[hidden]{display:none}',
      '.ft-nav-panel-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 12px}',
      '.ft-nav-panel-title{margin:0;font-size:14px;font-weight:750;color:inherit}',
      '.ft-nav-close{width:40px;height:40px;border:0;border-radius:10px;background:transparent;color:inherit;font:inherit;font-size:21px;cursor:pointer}',
      '.ft-nav-close:hover{background:rgba(148,163,184,.16)}',
      '.ft-nav-groups{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px}',
      '.ft-nav-group{min-width:0}',
      '.ft-nav-heading{margin:4px 0 7px;padding:0 4px;color:#67d8d4;font-size:10px;font-weight:800;letter-spacing:.11em;text-transform:uppercase}',
      '.light-mode .ft-nav-heading{color:#0f766e}',
      '.ft-nav-link{display:flex;align-items:flex-start;gap:9px;min-height:52px;padding:8px 7px;border:1px solid transparent;border-radius:11px;color:inherit;text-decoration:none}',
      '.ft-nav-picker-row{display:flex;align-items:center;gap:4px}',
      '.ft-nav-picker-row .ft-nav-link{flex:1;min-width:0}',
      '.ft-nav-link:hover,.ft-nav-link:focus-visible{background:rgba(5,217,232,.12);border-color:rgba(5,217,232,.22);outline:none}',
      '.light-mode .ft-nav-link:hover,.light-mode .ft-nav-link:focus-visible{background:rgba(37,99,235,.07);border-color:rgba(37,99,235,.16)}',
      '.ft-nav-link[aria-current="page"]{background:rgba(16,185,129,.16);border-color:rgba(16,185,129,.35);color:#8bf0c5}',
      '.light-mode .ft-nav-link[aria-current="page"]{color:#047857}',
      '.ft-nav-icon{width:18px;flex:0 0 18px;margin-top:2px;text-align:center;color:#67d8d4}',
      '.light-mode .ft-nav-icon{color:#0f766e}',
      '.ft-nav-copy{min-width:0}',
      '.ft-nav-label{display:block;font-weight:700;line-height:1.25}',
      '.ft-nav-description{display:block;margin-top:3px;color:#aab6c8;font-size:10px;line-height:1.3}',
      '.light-mode .ft-nav-description{color:#64748b}',
      '.ft-add-toast{position:fixed;left:50%;bottom:22px;transform:translate(-50%,8px);z-index:2147483001;padding:9px 16px;border-radius:12px;background:rgba(8,10,18,.94);color:#e2e8f0;border:1px solid rgba(255,255,255,.14);font:600 13px Segoe UI,Tahoma,sans-serif;box-shadow:0 12px 34px rgba(0,0,0,.4);opacity:0;pointer-events:none;transition:opacity .2s,transform .2s;max-width:calc(100vw - 32px);text-align:center}',
      '.ft-add-toast.is-visible{opacity:1;transform:translate(-50%,0)}',
      '@media(max-width:900px){.ft-nav-groups{grid-template-columns:repeat(2,minmax(0,1fr))}}',
      '@media(max-width:600px){.ft-add-btn{flex-basis:38px;width:38px;height:38px;min-width:38px;min-height:38px;margin-right:6px}.ft-add-btn svg{width:16px;height:16px}.ft-nav-panel{width:calc(100vw - 16px);max-height:calc(100vh - 16px);padding:11px;border-radius:15px}.ft-nav-groups{grid-template-columns:minmax(0,1fr);gap:8px}.ft-nav-heading{margin-top:7px}.ft-nav-link{min-height:56px;padding:8px}.ft-nav-description{font-size:11px}}'
    ].join('');
    var style = document.createElement('style');
    style.id = 'ft-add-style';
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  }

  var button = null;
  var panel = null;
  var dropdownTrigger = null;
  var dropdownTriggerHome = null;
  var dropdownTriggerNext = null;
  var activeControl = null;
  var panelMode = 'picker';
  var toast = null;
  var toastTimer = 0;

  function showToast(message) {
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'ft-add-toast';
      toast.setAttribute('role', 'status');
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    void toast.offsetWidth;
    toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toast.classList.remove('is-visible'); }, 1800);
  }

  function renderPanel() {
    if (!panel) return;
    panel.textContent = '';
    var head = document.createElement('div');
    head.className = 'ft-nav-panel-head';
    var heading = document.createElement('h2');
    heading.className = 'ft-nav-panel-title';
    heading.textContent = panelMode === 'navigation' ? 'Learning-Path' : 'Add to taskbar';
    var close = document.createElement('button');
    close.type = 'button';
    close.className = 'ft-nav-close';
    close.setAttribute('aria-label', 'Close taskbar picker');
    close.textContent = '×';
    close.addEventListener('click', function () {
      setPanelOpen(false);
      if (activeControl) activeControl.focus();
    });
    head.appendChild(heading);
    head.appendChild(close);
    panel.appendChild(head);

    var groups = document.createElement('div');
    groups.className = 'ft-nav-groups';
    var grouped = {};
    navItems().forEach(function (item) {
      if (!grouped[item.group]) grouped[item.group] = [];
      grouped[item.group].push(item);
    });
    ['Room', 'Learn', 'Practice', 'AI', 'More'].forEach(function (groupName) {
      var entries = grouped[groupName] || [];
      var section = document.createElement('section');
      section.className = 'ft-nav-group';
      var title = document.createElement('h3');
      title.className = 'ft-nav-heading';
      title.textContent = groupName;
      section.appendChild(title);
      entries.forEach(function (item) {
        if (panelMode === 'navigation') {
          section.appendChild(makeNavLink(item, true));
          return;
        }
        var row = document.createElement('div');
        row.className = 'ft-nav-picker-row';
        var link = makeNavLink(item, false);
        row.appendChild(link);
        var pin = document.createElement('button');
        pin.type = 'button';
        pin.className = 'ft-nav-pin';
        pin.setAttribute('aria-pressed', isPinned(item.route) ? 'true' : 'false');
        pin.setAttribute('aria-label', (isPinned(item.route) ? 'Unpin ' : 'Pin ') + item.label);
        pin.textContent = isPinned(item.route) ? 'Pinned' : 'Pin';
        pin.style.cssText = 'min-width:48px;min-height:40px;border:1px solid rgba(148,163,184,.24);border-radius:9px;background:transparent;color:inherit;font:600 10px Segoe UI,sans-serif;cursor:pointer';
        pin.addEventListener('click', function () { togglePin(item); renderPanel(); });
        row.appendChild(pin);
        section.appendChild(row);
      });
      groups.appendChild(section);
    });
    panel.appendChild(groups);
  }

  function makeNavLink(item, dropdown) {
    var link = document.createElement('a');
    link.className = 'ft-nav-link';
    link.href = item.route;
    link.title = item.description;
    link.setAttribute('aria-label', item.label);
    if (item.route === currentRoute()) link.setAttribute('aria-current', 'page');
    var icon = document.createElement('i');
    icon.className = 'fas ' + item.icon + ' ft-nav-icon';
    icon.setAttribute('aria-hidden', 'true');
    var copy = document.createElement('span');
    copy.className = 'ft-nav-copy';
    var label = document.createElement('span');
    label.className = 'ft-nav-label';
    label.textContent = item.label;
    var description = document.createElement('span');
    description.className = 'ft-nav-description';
    description.textContent = item.description;
    copy.appendChild(label);
    copy.appendChild(description);
    link.appendChild(icon);
    link.appendChild(copy);
    if (dropdown) link.addEventListener('click', function () { setPanelOpen(false); });
    return link;
  }

  function togglePin(item) {
    var items = readItems();
    var index = items.findIndex(function (existing) { return existing && existing.id === item.route; });
    if (index >= 0) {
      items.splice(index, 1);
      if (writeItems(items)) showToast('Removed from taskbar: ' + item.label);
    } else {
      items.push({ id: item.route, type: 'page', route: item.route, title: item.label, icon: item.icon });
      if (writeItems(items)) showToast('Added to taskbar: ' + item.label);
    }
  }

  function positionPanel() {
    if (!button || !panel || panel.hidden) return;
    var anchor = activeControl || button;
    var bounds = anchor.getBoundingClientRect();
    var width = panel.offsetWidth;
    var left = Math.max(8, Math.min(window.innerWidth - width - 8, bounds.left + bounds.width / 2 - width / 2));
    var header = document.querySelector('header');
    var headerBottom = header ? header.getBoundingClientRect().bottom : 0;
    var top = Math.max(bounds.bottom + 8, headerBottom + 8);
    if (top + panel.offsetHeight > window.innerHeight - 8) {
      top = Math.max(8, bounds.top - panel.offsetHeight - 8);
    }
    panel.style.left = left + 'px';
    panel.style.top = top + 'px';
  }

  function keepDropdownTriggerVisible() {
    if (!dropdownTrigger) return;
    var rect = dropdownTrigger.getBoundingClientRect();
    var hidden = rect.width === 0 || rect.height === 0 || rect.right <= 0 ||
      window.getComputedStyle(dropdownTrigger).display === 'none';
    if (window.innerWidth <= 600 && hidden) {
      dropdownTrigger.classList.add('ft-mobile-learning-toggle');
      if (dropdownTrigger.parentNode !== document.body) document.body.appendChild(dropdownTrigger);
    } else if (window.innerWidth > 600 && dropdownTrigger.classList.contains('ft-mobile-learning-toggle')) {
      dropdownTrigger.classList.remove('ft-mobile-learning-toggle');
      if (dropdownTriggerHome) {
        if (dropdownTriggerNext && dropdownTriggerNext.parentNode === dropdownTriggerHome) {
          dropdownTriggerHome.insertBefore(dropdownTrigger, dropdownTriggerNext);
        } else {
          dropdownTriggerHome.appendChild(dropdownTrigger);
        }
      }
    }
  }

  function setPanelOpen(open, mode) {
    if (!panel || !button) return;
    if (open) {
      panelMode = mode || panelMode;
      activeControl = panelMode === 'navigation' ? dropdownTrigger : button;
      renderPanel();
    }
    panel.hidden = !open;
    button.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (dropdownTrigger) dropdownTrigger.setAttribute('aria-expanded', open && panelMode === 'navigation' ? 'true' : 'false');
    button.setAttribute('aria-expanded', open && panelMode === 'picker' ? 'true' : 'false');
    panel.setAttribute('aria-label', panelMode === 'navigation' ? 'Learning-Path pages' : 'Taskbar picker');
    if (open) {
      positionPanel();
      panel.querySelector('.ft-nav-close').focus();
    }
  }

  function buildDropdown() {
    var header = document.querySelector('header');
    if (!navItems().length) return;
    var trigger = (header && header.querySelector('.learning-drop-btn, #ftLearningToggle, #drop-btn')) ||
      document.getElementById('ftInjectedLearningToggle');
    if (!trigger) {
      trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.id = 'ftInjectedLearningToggle';
      trigger.className = 'learning-drop-btn ft-injected-learning-toggle';
      trigger.setAttribute('aria-label', 'Learning-Path');
      trigger.innerHTML = 'Learning-Path <i class="fas fa-chevron-down" aria-hidden="true"></i>';
      var themeToggle = document.querySelector('button.theme-toggle, #themeToggleHeader, #themeToggle');
      var host = header && (header.querySelector('.ft-theme-host') || header.querySelector('nav') || header);
      if (!host && themeToggle) host = themeToggle.parentNode;
      if (!host) {
        host = document.body;
        trigger.classList.add('is-floating');
      }
      host.appendChild(trigger);
    }
    if (trigger.__ftGroupedNavigation) return;
    dropdownTrigger = trigger;
    dropdownTriggerHome = trigger.parentNode;
    dropdownTriggerNext = trigger.nextSibling;
    trigger.__ftGroupedNavigation = true;
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-controls', 'ftGroupedNavigation');
    if (header) {
      var oldMenus = header.querySelectorAll('.learning-dropdown-menu, .ft-dropdown-menu, #ftLearningMenu, #drop-menu');
      oldMenus.forEach(function (oldMenu) { oldMenu.remove(); });
    }

    trigger.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopImmediatePropagation();
      setPanelOpen(panel.hidden, 'navigation');
    }, true);
    trigger.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        event.stopImmediatePropagation();
        setPanelOpen(true, 'navigation');
      }
    }, true);
    document.addEventListener('click', function (event) {
      if (!panel.hidden && !panel.contains(event.target) && event.target !== trigger && event.target !== button) setPanelOpen(false);
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !panel.hidden) {
        setPanelOpen(false);
        if (activeControl) activeControl.focus();
      }
    });
    panel.addEventListener('click', function (event) {
      if (event.target.closest('a.ft-nav-link')) setPanelOpen(false);
    });
    keepDropdownTriggerVisible();
    window.addEventListener('resize', function () {
      keepDropdownTriggerVisible();
      positionPanel();
    });
    window.addEventListener('scroll', positionPanel, true);
  }

  function ensurePanel() {
    if (panel) return;
    panel = document.createElement('div');
    panel.id = 'ftGroupedNavigation';
    panel.className = 'ft-nav-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Taskbar picker');
    panel.hidden = true;
    document.body.appendChild(panel);
    if (button) button.setAttribute('aria-controls', panel.id);
  }

  function mount() {
    if (!document.body) return;
    addStyle();
    if (!button) button = makeButton();
    ensurePanel();
    var anchor = document.getElementById('themeToggle') || document.querySelector('.theme-toggle');
    if (anchor && anchor.parentNode) {
      button.classList.remove('is-floating');
      if (button.nextSibling !== anchor || button.parentNode !== anchor.parentNode) {
        anchor.parentNode.insertBefore(button, anchor);
      }
    } else {
      var host = document.querySelector('header nav') || document.querySelector('header');
      if (host) {
        button.classList.remove('is-floating');
        if (button.parentNode !== host) host.appendChild(button);
      } else {
        button.classList.add('is-floating');
        if (button.parentNode !== document.body) document.body.appendChild(button);
      }
    }
    button.setAttribute('aria-controls', panel.id);
    buildDropdown();
    loadMiniCinder();
  }

  function start() {
    window.setTimeout(mount, 0);
    window.addEventListener('load', function () { window.setTimeout(mount, 50); });
  }

  window.addEventListener('storage', function (event) {
    if (!event.key || event.key === STORAGE_KEY) {
      if (panel && !panel.hidden) renderPanel();
    }
  });
  window.addEventListener('flametech-taskbar-change', function () {
    if (panel && !panel.hidden) renderPanel();
  });

  function loadNavigation() {
    if (navItems().length) {
      start();
      return;
    }
    var script = document.createElement('script');
    script.src = '/ft-nav.js';
    script.onload = start;
    script.onerror = function (error) {
      console.error('Unable to load shared FlameTech navigation data.', error);
      start();
    };
    (document.head || document.documentElement).appendChild(script);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadNavigation, { once: true });
  } else {
    loadNavigation();
  }
}());
