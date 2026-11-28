import { getApp } from './app';
import { audio } from '../core/audio';
import { HospitalRooms } from '../render/roomScene';
import { ROOMS } from '../data/rooms';
import { getState, getRank, setEndlessRun } from '../core/store';
import { generateMission, generateMissionChoices, startRun } from '../systems/missions';
import type { Mission, RankId, RoomDef } from '../types';
import { createRng, pick } from '../core/rng';
import { sparkle } from './fx';
import { academyMission, daySeed, DR_BYTE_TIPS, erMission } from './hubContent';
import {
  departmentsModalHtml, hubBoardHtml, hubHeaderHtml, hubHospitalHtml, hubPanesHtml, hubShiftHtml, rewardModalHtml,
} from './hubMarkup';

const RANK_ORDER: RankId[] = ['intern', 'resident', 'attending', 'specialist', 'chief'];

export function renderHub(params: Record<string, unknown>): () => void {
  const body = params.__body as HTMLElement;
  const app = getApp();
  const save = getState();
  const rank = getRank();
  const seed = daySeed();
  const weak = Object.entries(save.mastery).filter(([, v]) => v < 3).map(([id]) => id);
  const missions = generateMissionChoices(seed, weak);
  const daily = generateMission(seed + 777, { runLength: 3, difficulty: 2, typeId: 'differential_detective' });
  const missionMap = new Map<string, Mission>();
  missions.forEach((m) => missionMap.set(m.id, m));
  missionMap.set(daily.id, daily);

  body.innerHTML = `
    <div class="hub-wrap" data-hub-pane="map">
      ${hubHeaderHtml(rank.name, save, rank.nextXp)}
      ${hubPanesHtml()}
      <div class="hub-grid">
        <div class="hub-map-col">
          ${hubHospitalHtml(2)}
          ${hubShiftHtml(save, daily, seed)}
        </div>
        ${hubBoardHtml(missions, daily, seed)}
      </div>
    </div>
  `;

  const wrap = body.querySelector<HTMLElement>('.hub-wrap');
  const rooms = new HospitalRooms(save.settings.reduceMotion);

  const startMission = (mission: Mission): void => {
    audio.sfx('whoosh');
    let run = null;
    if (mission.caseRequests.length > 1) {
      run = startRun(mission);
      setEndlessRun(run);
    }
    app.go('case', { mission, encounterIndex: 0, run });
  };

  /** Bottom-sheet style panes: on narrow screens only one column is visible. */
  const setPane = (pane: 'map' | 'board', silent = false): void => {
    if (!wrap || wrap.dataset.hubPane === pane) return;
    wrap.dataset.hubPane = pane;
    if (!silent) audio.sfx('click');
    body.querySelectorAll<HTMLElement>('[data-hub-pane]').forEach((b) => {
      const on = b.dataset.hubPane === pane;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
    const target = body.querySelector<HTMLElement>(`[data-pane="${pane}"]`);
    if (target) {
      target.classList.remove('panel-pop');
      void target.offsetWidth;
      target.classList.add('panel-pop');
    }
  };

  /** Elevator buttons: one floor at a time keeps the map readable on any screen. */
  const setFloor = (floor: number): void => {
    audio.sfx('click');
    body.querySelectorAll<HTMLElement>('[data-floor-tab]').forEach((b) => {
      const on = Number(b.dataset.floorTab) === floor;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
    body.querySelectorAll<HTMLElement>('[data-floor-pane]').forEach((el) => {
      const on = Number(el.dataset.floorPane) === floor;
      el.classList.toggle('is-active', on);
      if (on) {
        el.classList.remove('floor-in');
        void el.offsetWidth;
        el.classList.add('floor-in');
      }
    });
  };

  /** Open a modal in the overlay layer, never inside the scrolling shell. */
  const openLayer = (html: string): HTMLElement | null => {
    const host = document.createElement('div');
    host.innerHTML = html;
    const layer = host.firstElementChild as HTMLElement | null;
    if (!layer) return null;
    document.getElementById('overlays')?.appendChild(layer);
    layer.querySelector<HTMLElement>('.modal__close')?.addEventListener('click', () => {
      audio.sfx('back');
      layer.remove();
    });
    layer.addEventListener('click', (e) => {
      if (e.target === layer) layer.remove();
    });
    return layer;
  };

  const highlightBoard = (): void => {
    setPane('board');
    const board = body.querySelector<HTMLElement>('#mission-board');
    if (!board) return;
    board.classList.remove('is-highlight');
    void board.offsetWidth;
    board.classList.add('is-highlight');
  };

  const openRoom = (room: RoomDef, el: HTMLElement): void => {
    const rect = el.getBoundingClientRect();
    sparkle(rect.left + rect.width / 2, rect.top + rect.height / 2);
    switch (room.id) {
      case 'reception':
        highlightBoard();
        break;
      case 'exam':
        startMission(generateMission(seed + 11, { runLength: 1, difficulty: 1, typeId: 'quick_check' }));
        break;
      case 'er':
        startMission(erMission());
        break;
      case 'academy':
        startMission(academyMission());
        break;
      case 'cpr':
        app.go('cpr');
        break;
      case 'library':
        app.go('library');
        break;
      case 'shop':
        app.go('shop');
        break;
      case 'ward':
        app.go('ward');
        break;
    }
  };

  for (const room of ROOMS) {
    const floorEl = body.querySelector<HTMLElement>(`#floor-${room.floor}`);
    if (!floorEl) continue;
    const locked = rank.index < RANK_ORDER.indexOf(room.rankRequired);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `roomcard roomcard--${room.accent}${locked ? ' is-locked' : ''}`;
    btn.dataset.room = room.id;
    btn.setAttribute(
      'aria-label',
      `${room.name}. ${locked ? `Locked until ${room.rankRequired}.` : room.blurb}`,
    );
    btn.innerHTML = `
      <span class="roomcard__artwrap">
        <canvas class="roomcard__art" aria-hidden="true"></canvas>
        ${locked ? '<span class="roomcard__lock" aria-hidden="true">🔒</span>' : ''}
      </span>
      <span class="roomcard__plate">
        <span class="roomcard__name"><span class="roomcard__icon" aria-hidden="true">${room.icon}</span>${room.name}</span>
        <span class="roomcard__blurb">${locked ? `Unlocks at ${room.rankRequired}` : room.blurb}</span>
      </span>
      <span class="roomcard__cta" aria-hidden="true">${locked ? 'LOCKED' : 'ENTER →'}</span>
    `;
    const canvas = btn.querySelector<HTMLCanvasElement>('canvas');
    if (canvas) rooms.add(room.id, canvas);
    btn.addEventListener('mouseenter', () => audio.sfx('hover'));
    btn.addEventListener('click', () => {
      if (locked) {
        audio.sfx('error');
        app.toast(`Locked: reach ${room.rankRequired} to open ${room.name}. Keep completing cases to earn XP.`, 'error');
        return;
      }
      audio.sfx('confirm');
      openRoom(room, btn);
    });
    floorEl.appendChild(btn);
  }

  // Decorative lift on the lobby floor completes the cross-section.
  const lobby = body.querySelector<HTMLElement>('#floor-1');
  if (lobby) {
    const lift = document.createElement('div');
    lift.className = 'roomcard roomcard--decor';
    lift.setAttribute('aria-hidden', 'true');
    lift.innerHTML = `
      <span class="roomcard__artwrap roomcard__artwrap--lift">
        <span class="lift"><i></i></span>
      </span>
      <span class="roomcard__plate">
        <span class="roomcard__name"><span class="roomcard__icon">🛗</span>Lift</span>
        <span class="roomcard__blurb">Floors 1–3</span>
      </span>
    `;
    lobby.appendChild(lift);
  }

  rooms.start();

  body.querySelectorAll<HTMLElement>('[data-hub-pane]').forEach((btn) => {
    btn.addEventListener('click', () => setPane(btn.dataset.hubPane === 'board' ? 'board' : 'map'));
  });
  body.querySelectorAll<HTMLElement>('[data-floor-tab]').forEach((btn) => {
    btn.addEventListener('click', () => setFloor(Number(btn.dataset.floorTab)));
  });

  body.querySelectorAll<HTMLElement>('[data-mission]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mission = missionMap.get(btn.dataset.mission ?? '');
      if (mission) startMission(mission);
    });
  });

  const openDepartments = (): void => {
    audio.sfx('click');
    const layer = openLayer(departmentsModalHtml());
    if (!layer) return;
    layer.querySelectorAll<HTMLElement>('[data-dept-start]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dept = btn.dataset.deptStart;
        audio.sfx('click');
        layer.remove();
        const rng = createRng(seed + (dept?.length ?? 0) * 13);
        const m = generateMission(seed + 5 + pick(rng, [1, 2, 3, 4]), {
          runLength: 2,
          difficulty: 2,
          typeId: 'tool_expert',
        });
        if (dept === 'firstaid') {
          m.caseRequests = [
            { seed: seed + 31, difficulty: 1, mode: 'normal', forcedIllnessId: 'minor_cut' },
            { seed: seed + 32, difficulty: 1, mode: 'normal', forcedIllnessId: 'sunburn' },
          ];
        }
        startMission(m);
      });
    });
    layer.querySelector<HTMLElement>('.modal__close')?.focus();
  };

  body.querySelector<HTMLElement>('[data-open-depts]')?.addEventListener('click', openDepartments);
  body.querySelector<HTMLElement>('[data-hub-note="reward"]')?.addEventListener('click', () => {
    audio.sfx('click');
    openLayer(rewardModalHtml(getState()));
  });

  let tipIndex = Math.floor(Math.random() * DR_BYTE_TIPS.length);
  body.querySelector<HTMLElement>('#drbyte-next')?.addEventListener('click', () => {
    tipIndex = (tipIndex + 1) % DR_BYTE_TIPS.length;
    const line = body.querySelector<HTMLElement>('#drbyte-line');
    if (line) {
      line.textContent = DR_BYTE_TIPS[tipIndex] ?? DR_BYTE_TIPS[0]!;
      line.classList.remove('is-typing');
      void line.offsetWidth;
      line.classList.add('is-typing');
    }
    audio.sfx('blip');
  });

  return () => {
    rooms.stop();
  };
}
