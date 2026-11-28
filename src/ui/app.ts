import { audio } from '../core/audio';
import { SCENE_MUSIC, TRACKS } from '../core/tracks';
import { applySettings, applySettingsToDocument, getRank, getState, subscribe } from '../core/store';
import { initLearnPanel, closeLearn } from './learnPanel';

export interface AppCtx {
  root: HTMLElement;
  overlays: HTMLElement;
  go: (screen: ScreenName, params?: Record<string, unknown>) => void;
  refreshHud: () => void;
  toast: (message: string, tone?: 'info' | 'success' | 'error' | 'reward') => void;
  openSettings: () => void;
  currentCase: unknown;
}

export type ScreenName =
  | 'title' | 'hub' | 'case' | 'results' | 'ward' | 'cpr'
  | 'library' | 'shop' | 'studio' | 'settings';

export type ScreenRenderer = (params: Record<string, unknown>) => (() => void) | void;

const registry = new Map<ScreenName, ScreenRenderer>();
let cleanup: (() => void) | void;
let app: AppCtx | null = null;
let screenRoot: HTMLElement | null = null;
let hudEl: HTMLElement | null = null;
let toastTimer: number | null = null;

export function registerScreen(name: ScreenName, renderer: ScreenRenderer): void {
  registry.set(name, renderer);
}

export function getApp(): AppCtx {
  if (!app) throw new Error('App not initialised');
  return app;
}

function screenTitle(screen: ScreenName): string {
  switch (screen) {
    case 'title': return 'Pixel Doc';
    case 'hub': return 'Pixel General Hospital';
    case 'case': return 'Patient Case';
    case 'results': return 'Case Results';
    case 'ward': return 'Endless Ward';
    case 'cpr': return 'CPR Dojo';
    case 'library': return 'Library';
    case 'shop': return 'Penny’s Corner';
    case 'studio': return 'Case Studio';
    case 'settings': return 'Settings';
  }
}

function musicFor(screen: ScreenName): void {
  const id = SCENE_MUSIC[screen] ?? 'hub';
  if (audio.unlocked) audio.playTrack(TRACKS[id]);
}

function renderHudInto(target: HTMLElement, screen: ScreenName): void {
  const bar = document.createElement('div');
  bar.className = 'hud';
  bar.innerHTML = `<button class="hud__home" aria-label="Back to hospital">🏥 <span>Hub</span></button><span class="hud__where" aria-hidden="true">${screenTitle(screen)}</span><div class="hud__stats"></div>`;
  bar.querySelector<HTMLElement>('.hud__home')?.addEventListener('click', () => {
    if (screen === 'hub') {
      audio.sfx('click');
      return;
    }
    audio.sfx('back');
    getApp().go('hub');
  });
  hudEl = bar.querySelector<HTMLElement>('.hud__stats');
  target.appendChild(bar);
}

function renderTopTabs(target: HTMLElement, screen: ScreenName): void {
  const tabs = document.createElement('nav');
  tabs.className = 'top-tabs';
  tabs.setAttribute('aria-label', 'Hospital navigation');
  const items: [ScreenName, string, string][] = [
    ['hub', '🏥', 'Hub'],
    ['ward', '🛏️', 'Ward'],
    ['cpr', '❤️‍🔥', 'CPR'],
    ['library', '📚', 'Library'],
    ['shop', '🛍️', 'Shop'],
  ];
  for (const [id, icon, label] of items) {
    const b = document.createElement('button');
    const active = screen === id;
    b.className = `top-tabs__item${active ? ' is-active' : ''}`;
    if (active) b.setAttribute('aria-current', 'page');
    b.innerHTML = `<span aria-hidden="true">${icon}</span><b>${label}</b>`;
    b.addEventListener('click', () => {
      if (active) return;
      audio.sfx('click');
      getApp().go(id);
    });
    tabs.appendChild(b);
  }
  target.appendChild(tabs);
}

export function initApp(): void {
  const root = document.querySelector<HTMLElement>('#app');
  const overlays = document.querySelector<HTMLElement>('#overlays');
  if (!root || !overlays) throw new Error('Missing #app or #overlays');
  applySettingsToDocument();
  initLearnPanel(overlays);

  const go = (screen: ScreenName, params: Record<string, unknown> = {}): void => {
    closeLearn();
    if (cleanup) {
      try {
        cleanup();
      } catch {
        // A screen cleanup must never block navigation.
      }
      cleanup = undefined;
    }
    screenRoot?.remove();
    const shell = document.createElement('div');
    shell.className = `screen screen--${screen}`;
    shell.dataset.screen = screen;
    shell.classList.toggle('has-learn', screen !== 'title' && screen !== 'results' && screen !== 'cpr');
    root.appendChild(shell);
    screenRoot = shell;
    hudEl = null;
    // Visual order is header → content → nav dock. The nav is appended last so
    // it sits at the bottom of the viewport without CSS ordering tricks.
    if (screen !== 'title') renderHudInto(shell, screen);
    const body = document.createElement('div');
    body.className = 'screen__body';
    shell.appendChild(body);
    if (screen !== 'title') renderTopTabs(shell, screen);
    const renderer = registry.get(screen);
    if (!renderer) {
      body.innerHTML = `<div class="empty-state"><h2>Room not open yet</h2><p>This room is still being built.</p></div>`;
    } else {
      cleanup = renderer({ ...params, __body: body });
    }
    // Staggered entrance: the shell fades up, then its direct panels settle in.
    shell.classList.add('is-entering');
    window.setTimeout(() => shell.classList.remove('is-entering'), 520);
    document.title = `${screenTitle(screen)} — Pixel Doc`;
    overlays.classList.toggle('hide-learn', screen === 'results' || screen === 'cpr');
    refreshHud();
    musicFor(screen);
  };

  function refreshHud(): void {
    if (!hudEl) return;
    const s = getState();
    const rank = getRank();
    const thresholds = [0, 250, 750, 1600, 2800];
    const prev = thresholds[rank.index] ?? 0;
    const next = rank.nextXp;
    const pct = next ? Math.max(4, Math.min(100, ((s.xp - prev) / (next - prev)) * 100)) : 100;
    const icons: Record<string, string> = { intern: '🎓', resident: '🩺', attending: '🥼', specialist: '🧠', chief: '🏅' };
    hudEl.innerHTML = `
      <div class="hud__rank" title="${rank.name}">
        <span class="hud__badge">${icons[rank.id] ?? '🎓'}</span>
        <span class="hud__rankname">${rank.name}</span>
        <span class="hud__xpbar" aria-label="XP progress"><i style="width:${pct}%"></i></span>
      </div>
      <div class="hud__spacer"></div>
      <button class="hud__chip" data-hud="coins" title="Coins" aria-label="${s.coins} coins"><span>🪙</span><b>${s.coins}</b></button>
      <button class="hud__chip" data-hud="gems" title="Gems" aria-label="${s.gems} gems"><span>💎</span><b>${s.gems}</b></button>
      <button class="hud__icon" data-hud="mute" aria-label="Mute or unmute" title="Sound on/off">${s.settings.muted ? '🔇' : '🔊'}</button>
      <button class="hud__icon" data-hud="settings" aria-label="Settings" title="Settings">⚙️</button>
    `;
    hudEl.querySelector<HTMLElement>('[data-hud="mute"]')?.addEventListener('click', () => {
      const current = getState().settings.muted;
      applySettings({ muted: !current });
      audio.sfx('click');
    });
    hudEl.querySelector<HTMLElement>('[data-hud="settings"]')?.addEventListener('click', () => getApp().go('settings'));
    hudEl.querySelector<HTMLElement>('[data-hud="gems"]')?.addEventListener('click', () => {
      getApp().toast('Gems are earned from 3-star cases, S-ranks and missions.', 'info');
      audio.sfx('gem');
    });
  }

  function toast(message: string, tone: 'info' | 'success' | 'error' | 'reward' = 'info'): void {
    let el = document.querySelector<HTMLElement>('.toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'toast';
      overlays?.appendChild(el);
    }
    el.className = `toast toast--${tone} toast--show`;
    el.setAttribute('role', 'status');
    el.textContent = message;
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => el?.classList.remove('toast--show'), 3400);
    if (tone === 'error') audio.sfx('error');
    else if (tone === 'reward') audio.sfx('coin');
  }

  function openSettings(): void {
    go('settings');
  }

  app = { root, overlays, go, refreshHud, toast, openSettings, currentCase: null };
  subscribe(() => refreshHud());
  go('title');
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeLearn();
  });
}

export function setCurrentCase(value: unknown): void {
  if (app) app.currentCase = value;
}

