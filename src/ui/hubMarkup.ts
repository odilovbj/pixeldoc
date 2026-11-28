import { DEPARTMENTS, DEPARTMENT_LABEL } from '../data/kb';
import { FLOOR_LABEL } from '../data/rooms';
import type { Mission, PlayerSave } from '../types';
import { missionCard, nextMilestone } from './hubContent';

export function hubHeaderHtml(rankName: string, save: PlayerSave, xpToNext: number | null): string {
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
  const thresholds = [0, 250, 750, 1600, 2800];
  const rankIndex = thresholds.filter((t) => save.xp >= t).length - 1;
  const prev = thresholds[Math.max(0, rankIndex)] ?? 0;
  const next = xpToNext ?? prev;
  const pct = xpToNext ? Math.max(4, Math.min(100, ((save.xp - prev) / Math.max(1, next - prev)) * 100)) : 100;
  const toReward = (Math.floor(save.casesCompleted / 5) + 1) * 5 - save.casesCompleted;
  return `
    <header class="hub-head">
      <div class="hub-head__id">
        <p class="eyebrow">PIXEL GENERAL HOSPITAL</p>
        <h1>Good ${greeting}, Doctor!</h1>
      </div>
      <div class="hub-head__side">
        <div class="hub-chip hub-chip--rank">
          <span aria-hidden="true">🎓</span>
          <div><b>${rankName}</b><small>${xpToNext ? `${Math.max(0, xpToNext - save.xp)} XP to next rank` : 'Top rank reached'}</small></div>
          <span class="hub-chip__bar" aria-hidden="true"><i style="width:${pct}%"></i></span>
        </div>
        <div class="hub-chip"><span aria-hidden="true">🩺</span><div><b>${save.casesCompleted}</b><small>cases</small></div></div>
        <div class="hub-chip"><span aria-hidden="true">📖</span><div><b>${save.words.length}</b><small>words</small></div></div>
        <button class="hub-chip hub-chip--action" data-hub-note="reward" title="See your next reward"><span aria-hidden="true">🎁</span><div><b>${toReward}</b><small>to reward</small></div></button>
      </div>
    </header>
  `;
}

/** The hospital cross-section: three floors with an elevator-style floor switch. */
export function hubHospitalHtml(activeFloor: 1 | 2 | 3 = 2): string {
  const floors: (1 | 2 | 3)[] = [3, 2, 1];
  return `
    <section class="pxpanel hospital" data-pane="map" aria-label="Pixel General Hospital map">
      <div class="hospital__bar">
        <span class="chip chip--gold">🏥 Live hospital map</span>
        <div class="floors" role="tablist" aria-label="Hospital floors">
          ${floors.map((floor) => `
            <button class="floor-btn${floor === activeFloor ? ' is-active' : ''}" role="tab"
              aria-selected="${floor === activeFloor}" data-floor-tab="${floor}"
              title="${FLOOR_LABEL[floor]}">${floor}F</button>`).join('')}
        </div>
      </div>
      <div class="hospital__body">
        <div class="hospital__roof" aria-hidden="true">
          <span class="hospital__sign">PIXEL GENERAL HOSPITAL</span>
          <span class="hospital__cross">＋</span>
        </div>
        <div class="hospital__stack">
          ${floors.map((floor) => `
            <div class="hospital__floor${floor === activeFloor ? ' is-active' : ''}" data-floor="${floor}" data-floor-pane="${floor}">
              <span class="hospital__floorlabel">${FLOOR_LABEL[floor]}</span>
              <div class="hospital__rooms" id="floor-${floor}"></div>
            </div>
          `).join('')}
        </div>
        <div class="hospital__ground" aria-hidden="true">
          <span class="hospital__tree"></span>
          <span class="hospital__door">EMERGENCY</span>
          <span class="hospital__tree hospital__tree--small"></span>
        </div>
      </div>
    </section>
  `;
}

/** The daily featured case. Rendered in the shift panel on wide screens and in
 *  the mission pane on small ones, so the CTA always sits with related content. */
export function dailyCardHtml(daily: Mission, seed: number, where: 'shift' | 'board'): string {
  return `
    <div class="daily-card daily-card--${where}">
      <div>
        <p class="eyebrow">TODAY’S FEATURED CASE</p>
        <h3>${daily.title}</h3>
        <p>${daily.description}</p>
        <p class="daily-card__note">Same case for everyone today · seed ${seed}</p>
      </div>
      <button class="btn btn--primary" data-mission="${daily.id}">Play today’s shift →</button>
    </div>
  `;
}

/** Shift notes: Dr. Byte, the next reward, and today's featured case. */
export function hubShiftHtml(save: PlayerSave, daily: Mission, seed: number): string {
  const toReward = (Math.floor(save.casesCompleted / 5) + 1) * 5 - save.casesCompleted;
  return `
    <section class="pxpanel hub-shift" data-pane="map">
      <div class="drbyte" id="drbyte">
        <div class="drbyte__avatar" aria-hidden="true">🤖</div>
        <div class="drbyte__bubble">
          <p class="eyebrow">DR. BYTE SAYS</p>
          <p id="drbyte-line">“Start with what you can see. Then ask the patient what you cannot.”</p>
        </div>
        <button class="drbyte__next" id="drbyte-next" aria-label="Another tip" title="Another tip">↻</button>
      </div>

      <div class="hub-shift__reward">
        <div class="hub-shift__row">
          <span class="eyebrow">YOUR NEXT REWARD</span>
          <span class="chip chip--gold">🎁 ${toReward} case${toReward === 1 ? '' : 's'} to go</span>
        </div>
        <div class="progress-card__bar"><i style="width:${Math.min(100, (save.casesCompleted % 5) * 20)}%"></i></div>
        <p class="fineprint">No streaks to lose. No timers. Play when you want to learn.</p>
      </div>

      ${dailyCardHtml(daily, seed, 'shift')}
    </section>
  `;
}

export function hubPanesHtml(): string {
  return `
    <div class="hub-panes" role="tablist" aria-label="Hub sections">
      <button class="hub-pane-btn is-active" role="tab" aria-selected="true" data-hub-pane="map">🏥 Rooms</button>
      <button class="hub-pane-btn" role="tab" aria-selected="false" data-hub-pane="board">📋 Missions</button>
    </div>
  `;
}

export function hubBoardHtml(missions: Mission[], daily: Mission, seed: number): string {
  return `
    <section class="pxpanel hub-board" id="mission-board" data-pane="board">
      <div class="panel-head hub-board__head">
        <div><p class="eyebrow">RECEPTION</p><h2>Mission board</h2></div>
        <button class="btn btn--tiny btn--ghost" data-open-depts>🧭 Departments</button>
      </div>
      <div class="hub-board__scroll">
        <div class="mission-list">
          ${missions.map((m) => missionCard(m)).join('')}
        </div>
        ${dailyCardHtml(daily, seed, 'board')}
        <p class="fineprint hub-board__seed">Same seed, same shift</p>
      </div>
    </section>
  `;
}

export function departmentsModalHtml(): string {
  return `
    <div class="modal-layer" id="dept-modal">
      <div class="modal modal--depts pxpanel" role="dialog" aria-modal="true" aria-labelledby="dept-title">
        <div class="modal__head"><div><p class="eyebrow">QUICK START</p><h2 id="dept-title">🧭 Browse by department</h2></div><button class="modal__close" aria-label="Close">✕</button></div>
        <p class="modal__note">Two-patient shifts built from the curated knowledge base.</p>
        <div class="deptlist">
          ${DEPARTMENTS.slice(0, 6).map((d) => `<button class="dept" data-dept-start="${d}"><span aria-hidden="true">${iconFor(d)}</span>${DEPARTMENT_LABEL[d] ?? d}</button>`).join('')}
        </div>
        <p class="fineprint">Cases are generated from a curated, review-gated knowledge base. AI never changes medical truth.</p>
      </div>
    </div>
  `;
}

export function rewardModalHtml(save: PlayerSave): string {
  return `
    <div class="modal-layer" id="reward-modal">
      <div class="modal modal--reward pxpanel" role="dialog" aria-modal="true" aria-labelledby="reward-title">
        <div class="modal__head"><div><p class="eyebrow">YOUR NEXT REWARD</p><h2 id="reward-title">🎁 Clinic decoration token</h2></div><button class="modal__close" aria-label="Close">✕</button></div>
        ${nextMilestone(save.casesCompleted)}
        <div class="progress-card__bar"><i style="width:${Math.min(100, (save.casesCompleted % 5) * 20)}%"></i></div>
        <p class="fineprint">No streaks to lose. No timers. Play when you want to learn.</p>
      </div>
    </div>
  `;
}

function iconFor(d: string): string {
  const map: Record<string, string> = {
    general: '🩺', respiratory: '🫁', endocrine: '🧪', ent: '👂', allergy: '🌾',
    gi: '🍽️', surgery: '🏥', firstaid: '🩹', skin: '🧴', pediatrics: '🧒',
    neuro: '🧠', eye: '👁️', cardiac: '❤️',
  };
  return map[d] ?? '🩺';
}

export function hubFootHtml(): string {
  return `
    <footer class="hub-foot">
      <span>Educational fiction · content marked <b>DRAFT</b> awaits clinician review</span>
      <button class="linkbtn" id="admin-link">🛠️ Admin Case Studio</button>
    </footer>
  `;
}
