import type { EndlessRun, Mission, PlayerSave } from '../types';
import { missionCard } from './hubContent';
import { missionWithDraft } from '../systems/missions';

export const MODIFIER_INFO: Record<string, { name: string; detail: string }> = {
  kindness_first: { name: 'Kindness First', detail: 'Bedside manner counts extra. The medical truth is unchanged.' },
  mystery_notes: { name: 'Mystery Notes', detail: 'Clues arrive as collectible evidence cards. The medicine is unchanged.' },
  foggy_chart: { name: 'Foggy Chart', detail: 'One non-critical history detail stays hidden until you ask the right question.' },
};

export function wardHtml(
  save: PlayerSave,
  missions: Mission[],
  run: EndlessRun | null,
  resumeMission: Mission | null,
  seed: number,
  rankName: string,
): string {
  return `
    <div class="ward-wrap">
      <header class="page-head">
        <div>
          <p class="eyebrow">ENDLESS WARD</p>
          <h1>A fresh shift, every time</h1>
          <p>Seeded missions with clear objectives, safe modifiers and transparent rewards. Same seed, same run. Pause and resume whenever you like.</p>
        </div>
        <div class="page-head__stats">
          <span class="chip chip--violet">🎲 seed ${seed}</span>
          <span class="chip chip--gold">${rankName}</span>
          ${save.endless ? '<span class="chip chip--teal">run saved</span>' : ''}
        </div>
      </header>

      <div class="ward-scroll">
      ${run ? `
        <section class="pxpanel resume-card ${run.completed ? 'resume-card--done' : ''}">
          <div class="resume-card__icon">${run.completed ? '🏁' : '⏸️'}</div>
          <div class="resume-card__main">
            <p class="eyebrow">${run.completed ? 'RUN COMPLETE' : 'RUN IN PROGRESS'}</p>
            <h2>${run.title}</h2>
            <p>${run.completed ? 'Every encounter is finished. Claim your run reward and start a new shift.' : `Encounter ${Math.min(run.encounterIndex + 1, run.encounterCount)} of ${run.encounterCount}. Your objectives are saved.`}</p>
            <div class="resume-card__objectives">
              ${(resumeMission?.objectives ?? []).map((o) => {
                const val = run.objectiveProgress[o.id] ?? 0;
                return `<span class="objective ${val >= o.target ? 'is-done' : ''}">${o.icon} ${o.label} <b>${Math.min(val, o.target)}/${o.target}</b></span>`;
              }).join('')}
            </div>
          </div>
          <div class="resume-card__actions">
            ${run.completed
              ? `<button class="btn btn--primary" id="claim-run">${run.rewarded ? 'Start a new shift' : 'Claim reward →'}</button>`
              : `<button class="btn btn--primary" id="resume-run">Resume encounter ${Math.min(run.encounterIndex + 1, run.encounterCount)} →</button>`}
            <button class="btn btn--ghost btn--small" id="abandon-run">Abandon run</button>
          </div>
        </section>
      ` : ''}

      <h2 class="section-title">Choose a mission</h2>
      <div class="mission-list mission-list--ward">
        ${missions.map((m) => missionCard(m)).join('')}
      </div>

      ${save.publishedDrafts.length > 0 ? `
        <section class="pxpanel studio-drafts">
          <div class="panel-head"><div><p class="eyebrow">REVIEWED CONTENT</p><h2>Case Studio drafts</h2></div><span class="chip chip--teal">human-approved</span></div>
          <div class="mission-list">
            ${save.publishedDrafts.map((d) => {
              const m = missionWithDraft(seed + d.id.length, d);
              return `<div class="draft-mini">
                <div><b>${d.title}</b><small>Reviewed by ${d.reviewedBy} · ${new Date(d.publishedAt).toLocaleDateString()}</small></div>
                <button class="btn btn--tiny btn--primary" data-draft-mission="${m.id}" data-draft-id="${d.id}">Play →</button>
              </div>`;
            }).join('')}
          </div>
        </section>
      ` : ''}

      <section class="pxpanel modifiers">
        <h2>Mission modifiers</h2>
        <p class="fineprint">Modifiers change the challenge, never the medical truth. A harmful action can never become correct.</p>
        <div class="modifier-grid">
          ${Object.entries(MODIFIER_INFO).map(([, m]) => `<div class="modifier"><b>${m.name}</b><p>${m.detail}</p></div>`).join('')}
        </div>
      </section>
      </div>
    </div>
  `;
}
