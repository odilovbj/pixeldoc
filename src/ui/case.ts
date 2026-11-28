import { getApp } from './app';
import { audio } from '../core/audio';
import { TRACKS } from '../core/tracks';
import { buildCase } from '../systems/caseBuilder';
import { computeReward, computeScore, gradeCare } from '../systems/scoring';
import { applyCaseToRun } from '../systems/missions';
import {
  discoverWords, getRank, getState, recordCaseResult, setEndlessRun, spendCoins, rankAtLeast,
} from '../core/store';
import type {
  CaseStats, Confidence, EndlessRun, Mission, ToolId, ToolResult,
} from '../types';
import { getIllness } from '../data/kb';
import { NORMAL_VITALS } from '../data/vitals';
import { getAction } from '../data/actions';
import { PatientScene, HOTSPOT_POS } from '../render/patient';
import { openLearn, prepareLearn, setLearnContext } from './learnPanel';
import { burst, shake } from './fx';

type Step = 'observe' | 'interview' | 'examine' | 'diagnose' | 'care';

interface CaseSnapshot {
  caseId: string;
  found: string[];
  toolsUsed: ToolId[];
  toolResults: ToolResult[];
  asked: string[];
  empathy: string[];
  hints: number;
  step: Step;
  diagnosisId: string | null;
  diagnosisSubmitted: boolean;
  attempts: number;
  confidence: Confidence;
  carePicks: string[];
}

export const TOOLS: { id: ToolId; icon: string; label: string; hint: string; minRank?: 'resident' }[] = [
  { id: 'thermometer', icon: '🌡️', label: 'Thermometer', hint: 'Temperature' },
  { id: 'stethoscope', icon: '🩺', label: 'Stethoscope', hint: 'Heart & lungs' },
  { id: 'pulse', icon: '💓', label: 'Pulse check', hint: 'Heart rate' },
  { id: 'breathing', icon: '🫁', label: 'Breathing count', hint: 'Breaths/min' },
  { id: 'penlight', icon: '🔦', label: 'Penlight', hint: 'Throat, eyes, pupils' },
  { id: 'pulseox', icon: '🩸', label: 'Pulse oximeter', hint: 'SpO₂ — Resident+', minRank: 'resident' },
];

export const EMPATHY = [
  { id: 'introduce', label: 'Introduce yourself', icon: '👋' },
  { id: 'reassure', label: 'Reassure the patient', icon: '🤝' },
  { id: 'ask_permission', label: 'Ask permission to examine', icon: '🫱' },
  { id: 'wash_hands', label: 'Wash your hands', icon: '🧼' },
];

const SNAP_KEY = 'pixel-doc.case-snapshot';

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch));
}

export function stepTab(step: Step, icon: string, label: string): string {
  return `<button role="tab" class="step-tab" data-step="${step}"><span>${icon}</span>${label}</button>`;
}

export function renderCase(params: Record<string, unknown>): () => void {
  const body = params.__body as HTMLElement;
  const app = getApp();
  const mission = params.mission as Mission;
  const encounterIndex = Number(params.encounterIndex ?? 0);
  const run = (params.run as EndlessRun | null) ?? null;
  const req = mission.caseRequests[encounterIndex];
  if (!req) {
    app.go('hub');
    return () => undefined;
  }
  const patientCase = buildCase(req);
  const illness = getIllness(patientCase.illnessId);

  const state = {
    step: 'observe' as Step,
    found: new Set<string>(),
    toolsUsed: new Set<ToolId>(),
    toolResults: [] as ToolResult[],
    asked: new Set<string>(),
    answers: [] as { category: string; answer: string }[],
    empathy: new Set<string>(),
    hints: 0,
    diagnosisId: null as string | null,
    diagnosisSubmitted: false,
    confidence: 'fairly' as Confidence,
    attempts: 0,
    eliminated: new Set<string>(),
    clueLinks: {} as Record<string, string[]>,
    selectedClue: null as string | null,
    carePicks: [] as string[],
    harmfulPicks: 0,
    unnecessaryPicks: 0,
    finished: false,
  };

  try {
    const raw = sessionStorage.getItem(SNAP_KEY);
    if (raw) {
      const snap = JSON.parse(raw) as CaseSnapshot;
      if (snap.caseId === patientCase.id) {
        snap.found.forEach((id) => state.found.add(id));
        snap.toolsUsed.forEach((id) => state.toolsUsed.add(id));
        state.toolResults = snap.toolResults;
        snap.asked.forEach((id) => state.asked.add(id));
        snap.empathy.forEach((id) => state.empathy.add(id));
        state.hints = snap.hints;
        state.step = snap.step;
        state.diagnosisId = snap.diagnosisId ?? null;
        state.diagnosisSubmitted = Boolean(snap.diagnosisSubmitted);
        state.attempts = snap.attempts ?? 0;
        state.confidence = snap.confidence ?? 'fairly';
        state.carePicks = Array.isArray(snap.carePicks) ? snap.carePicks : [];
      }
    }
  } catch {
    // ignore corrupt snapshots
  }

  const saveSnapshot = (): void => {
    try {
      sessionStorage.setItem(SNAP_KEY, JSON.stringify({
        caseId: patientCase.id,
        found: [...state.found],
        toolsUsed: [...state.toolsUsed],
        toolResults: state.toolResults,
        asked: [...state.asked],
        empathy: [...state.empathy],
        hints: state.hints,
        step: state.step,
        diagnosisId: state.diagnosisId,
        diagnosisSubmitted: state.diagnosisSubmitted,
        attempts: state.attempts,
        confidence: state.confidence,
        carePicks: state.carePicks,
      } satisfies CaseSnapshot));
    } catch {
      // session storage may be unavailable
    }
  };

  const allClues = patientCase.clues;
  const observationClues = patientCase.clues.filter((c) => c.source === 'observation');
  const hotspots = [...new Set(observationClues.map((c) => c.region))];

  let renderedStep: Step | null = null;

  body.innerHTML = `
    <div class="case-wrap">
      <div class="case-top">
        <div class="case-top__id">
          <p class="eyebrow">${mission.title.toUpperCase()} · PATIENT ${encounterIndex + 1}/${mission.caseRequests.length}</p>
          <div class="case-top__name">
            <h1>${escapeHtml(patientCase.patient.name)}, ${patientCase.patient.age}</h1>
            <p class="case-head__complaint">“${escapeHtml(patientCase.patient.complaint)}”</p>
          </div>
        </div>
        <div class="case-top__chips">
          <span class="chip chip--${patientCase.severity === 'severe' ? 'red' : patientCase.severity === 'moderate' ? 'gold' : 'teal'}">${patientCase.severity} case</span>
          <span class="chip">${patientCase.department}</span>
          ${run ? `<span class="chip chip--violet">Run ${Math.min(run.encounterIndex + 1, run.encounterCount)}/${run.encounterCount}</span>` : ''}
          <button class="btn btn--tiny btn--ghost chart-btn" id="chart-toggle" aria-expanded="false" aria-controls="chart">
            📋 Chart <b id="chart-count">0</b>
          </button>
        </div>
      </div>
      ${mission.caseRequests.length > 1 ? `<div class="run-tracker pxpanel" id="run-tracker"></div>` : ''}
      <div class="case-grid">
        <section class="case-scene-col">
          <div class="patient-stage pxpanel">
            <div class="patient-stage__top">
              <span class="chip chip--gold" id="mood-chip">Mood: ${patientCase.patient.mood}</span>
              <span class="chip" id="clue-count">0/${patientCase.keyClueIds.length} key clues</span>
              <span class="chip">💡 tap clues to learn</span>
            </div>
            <div class="patient-scene" id="scene-wrap">
              <canvas id="case-canvas" width="320" height="180" aria-label="Fictional pixel-art patient in an exam room"></canvas>
              <div class="hotspots" id="hotspots"></div>
              <div class="tool-fx" id="tool-fx" aria-hidden="true"></div>
            </div>
            <div class="patient-stage__foot">
              <div class="bedside">
                <span>🤝 Bedside manner</span>
                <div class="bedside__bar"><i id="bedside-bar" style="width:40%"></i></div>
                <b id="bedside-val">40</b>
              </div>
              <span class="patient-stage__note">Fictional patient · not medical advice</span>
            </div>
          </div>

          <aside class="chart pxpanel" id="chart">
            <div class="chart__head">
              <h2>Patient chart</h2>
              <div class="chart__tools">
                <button class="btn btn--tiny btn--ghost" id="hint-btn" title="Spend coins for a hint">💡 Hint</button>
                <button class="chart__close" id="chart-close" aria-label="Close chart">✕</button>
              </div>
            </div>
            <div class="chart__body" id="chart-body"></div>
          </aside>
        </section>

        <section class="case-play pxpanel">
          <div class="step-tabs" role="tablist" aria-label="Case steps">
            ${stepTab('observe', '👀', 'Observe')}
            ${stepTab('interview', '💬', 'Interview')}
            ${stepTab('examine', '🩺', 'Examine')}
            ${stepTab('diagnose', '🧠', 'Diagnose')}
            ${stepTab('care', '💚', 'Care')}
          </div>
          <div class="stage" id="stage"></div>
        </section>
      </div>
    </div>
  `;

  const scene = new PatientScene(
    body.querySelector<HTMLCanvasElement>('#case-canvas')!,
    patientCase.patient,
    illness?.core ?? [],
    getState().settings.reduceMotion,
  );
  scene.start();
  audio.playTrack(TRACKS.exam);

  // The chart is a side column on wide screens and a slide-up sheet on small
  // ones. One toggle, same content — no duplicated markup.
  const chartEl = body.querySelector<HTMLElement>('#chart');
  const chartToggle = body.querySelector<HTMLElement>('#chart-toggle');
  const setChart = (open: boolean): void => {
    chartEl?.classList.toggle('is-open', open);
    chartToggle?.setAttribute('aria-expanded', String(open));
    audio.sfx(open ? 'click' : 'back');
  };
  chartToggle?.addEventListener('click', () => setChart(!chartEl?.classList.contains('is-open')));
  body.querySelector<HTMLElement>('#chart-close')?.addEventListener('click', () => setChart(false));

  const hotspotLayer = body.querySelector<HTMLElement>('#hotspots');
  if (hotspotLayer) {
    for (const region of hotspots) {
      const pos = HOTSPOT_POS[region];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'hotspot';
      b.style.left = `${pos.x}%`;
      b.style.top = `${pos.y}%`;
      b.dataset.region = region;
      b.setAttribute('aria-label', `Observe ${region.replaceAll('_', ' ')}`);
      b.innerHTML = '<span>🔍</span>';
      b.addEventListener('mouseenter', () => audio.sfx('hover'));
      b.addEventListener('click', () => revealRegion(region, b));
      hotspotLayer.appendChild(b);
    }
  }

  setActiveStep(state.step);
  renderChart();
  renderStage();
  renderRunTracker();


  function revealRegion(region: string, btn: HTMLElement): void {
    const clues = observationClues.filter((c) => c.region === region && !state.found.has(c.id));
    if (clues.length === 0) {
      const already = allClues.find((c) => c.region === region);
      if (already) openLearn({ kind: 'symptom', id: already.symptomId });
      app.toast('You already recorded this observation.', 'info');
      return;
    }
    for (const c of clues) state.found.add(c.id);
    btn.classList.add('is-found');
    btn.setAttribute('aria-label', 'Observed');
    const rect = btn.getBoundingClientRect();
    burst(rect.left + rect.width / 2, rect.top + rect.height / 2, { symbols: ['✦', '🔍'], count: 8 });
    audio.sfx('camera');
    const first = clues[0];
    if (first) {
      prepareLearn({ kind: 'symptom', id: first.symptomId });
      setLearnContext(
        [...new Set(patientCase.clues.filter((c) => state.found.has(c.id)).map((c) => c.symptomId))],
        [...state.found].map((id) => patientCase.clues.find((c) => c.id === id)?.label ?? '').filter(Boolean),
      );
      app.toast(`Clue recorded: ${first.label} — tap 💡 to read about it.`, 'success');
    }
    renderChart();
    if (state.step === 'observe') renderStage();
    saveSnapshot();
  }

  function setActiveStep(step: Step): void {
    state.step = step;
    body.querySelectorAll<HTMLElement>('[data-step]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.step === step);
      b.setAttribute('aria-selected', String(b.dataset.step === step));
    });
    saveSnapshot();
  }

  function keyCluesFound(): number {
    return [...state.found].filter((id) => patientCase.keyClueIds.includes(id)).length;
  }

  function bedsideScore(): number {
    const keyInterviews = patientCase.interview.filter((i) => state.asked.has(i.category) && i.key).length;
    return Math.min(100, 35 + state.empathy.size * 15 + keyInterviews * 5);
  }


  function normalFor(ageGroup: keyof typeof NORMAL_VITALS) {
    return NORMAL_VITALS[ageGroup];
  }

  function renderChart(): void {
    const chart = body.querySelector<HTMLElement>('#chart-body');
    if (!chart) return;
    const rank = getRank();
    const normal = normalFor(patientCase.patient.ageGroup);
    const vitals: string[] = [];
    if (state.toolsUsed.has('thermometer')) {
      const temp = patientCase.vitals.temp[0] ?? 36.8;
      const abnormal = temp >= 38;
      vitals.push(vitalRow('🌡️ Temperature', `${temp.toFixed(1)} °C`, abnormal ? (temp >= 39 ? 'abnormal' : 'borderline') : 'ok'));
    }
    if (state.toolsUsed.has('pulse')) {
      const hr = patientCase.vitals.hr[0] ?? 80;
      const abnormal = hr < normal.hr[0] || hr > normal.hr[1];
      vitals.push(vitalRow('💓 Pulse', `${hr} bpm`, abnormal ? 'borderline' : 'ok'));
    }
    if (state.toolsUsed.has('breathing')) {
      const rr = patientCase.vitals.rr[0] ?? 16;
      const abnormal = rr < normal.rr[0] || rr > normal.rr[1];
      vitals.push(vitalRow('🫁 Breathing', `${rr}/min`, abnormal ? 'abnormal' : 'ok'));
    }
    if (state.toolsUsed.has('pulseox')) {
      const spo2 = patientCase.vitals.spo2[0] ?? 98;
      vitals.push(vitalRow('🩸 SpO₂', `${spo2}%`, spo2 < 94 ? 'abnormal' : spo2 < 96 ? 'borderline' : 'ok'));
    }

    const foundClues = patientCase.clues.filter((c) => state.found.has(c.id));
    chart.innerHTML = `
      <div class="chart__section">
        <h3>Vitals</h3>
        ${vitals.length ? `<div class="vital-list">${vitals.join('')}</div>` : '<p class="chart__empty">Use examination tools to measure vitals.</p>'}
      </div>
      <div class="chart__section">
        <h3>Clues <span class="chart__count">${keyCluesFound()}/${patientCase.keyClueIds.length} key</span></h3>
        ${foundClues.length ? `<ul class="cluelist">${foundClues.map((c) => `
          <li class="clue ${c.key ? 'clue--key' : ''}" data-clue-id="${c.id}">
            <button class="clue__btn" data-learn-clue="${c.id}" title="Open Learn Panel">
              <span class="clue__star">${c.key ? '★' : '•'}</span>
              <span>${escapeHtml(c.label)}</span>
            </button>
            <small>${escapeHtml(c.source)}</small>
          </li>`).join('')}</ul>` : '<p class="chart__empty">No clues yet. Tap the glowing spots on the patient.</p>'}
      </div>
      <div class="chart__section">
        <h3>Interview</h3>
        ${state.answers.length ? `<ul class="answerlist">${state.answers.map((a) => `<li><b>${a.category}</b> ${escapeHtml(a.answer)}</li>`).join('')}</ul>` : '<p class="chart__empty">No questions asked yet.</p>'}
      </div>
      ${state.empathy.size > 0 ? `<div class="chart__section"><h3>Care & trust</h3><div class="empathychips">${[...state.empathy].map((e) => `<span class="chip chip--teal">${EMPATHY.find((x) => x.id === e)?.icon ?? '🤝'} ${escapeHtml(getAction(e).label)}</span>`).join('')}</div></div>` : ''}
      <div class="chart__section chart__section--meta">
        <span>${rank.name} · ${getState().settings.reduceMotion ? 'reduced motion' : 'full motion'}</span>
      </div>
    `;
    chart.querySelectorAll<HTMLElement>('[data-learn-clue]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const clue = patientCase.clues.find((c) => c.id === btn.dataset.learnClue);
        if (clue) openLearn({ kind: 'symptom', id: clue.symptomId });
      });
    });
    const mood = body.querySelector<HTMLElement>('#mood-chip');
    if (mood && state.diagnosisSubmitted) mood.textContent = 'Mood: relieved';
    const cluesCounter = body.querySelector<HTMLElement>('#clue-count');
    if (cluesCounter) cluesCounter.textContent = `${keyCluesFound()}/${patientCase.keyClueIds.length} key clues`;
    const chartCount = body.querySelector<HTMLElement>('#chart-count');
    if (chartCount) chartCount.textContent = String(state.found.size);
    const bar = body.querySelector<HTMLElement>('#bedside-bar');
    const val = body.querySelector<HTMLElement>('#bedside-val');
    if (bar) bar.style.width = `${bedsideScore()}%`;
    if (val) val.textContent = String(bedsideScore());
  }

  function vitalRow(label: string, value: string, status: 'ok' | 'borderline' | 'abnormal'): string {
    const icon = status === 'ok' ? '✅' : status === 'borderline' ? '⚠️' : '❗';
    return `<div class="vital vital--${status}"><span>${icon} ${label}</span><b>${escapeHtml(value)}</b></div>`;
  }

  function renderRunTracker(): void {
    const el = body.querySelector<HTMLElement>('#run-tracker');
    if (!el || !run) return;
    el.innerHTML = `
      <div class="run-tracker__left">
        <span class="chip chip--violet">♾️ ${escapeHtml(mission.title)}</span>
        <span class="run-tracker__obj">${mission.objectives.map((o) => `
          <span class="objective ${(run.objectiveProgress[o.id] ?? 0) >= o.target ? 'is-done' : ''}">
            ${o.icon} ${escapeHtml(o.label)} <b>${Math.min(run.objectiveProgress[o.id] ?? 0, o.target)}/${o.target}</b>
          </span>`).join('')}
        </span>
      </div>
      <span class="run-tracker__enc">Encounter ${Math.min(run.encounterIndex + 1, run.encounterCount)} / ${run.encounterCount}</span>
    `;
  }


  function renderStage(): void {
    const stage = body.querySelector<HTMLElement>('#stage');
    if (!stage) return;
    const changedStep = renderedStep !== state.step;
    renderedStep = state.step;
    // Clear the action bar from the previous render before rebuilding the stage.
    body.querySelectorAll<HTMLElement>('.case-play > .stage-actions').forEach((el) => el.remove());
    stage.innerHTML = stageHtml();
    wireStage(stage);
    // Move the primary actions out of the scrolling area: they stay visible and
    // can never sit on top of a card the player needs to tap.
    const actions = stage.querySelector<HTMLElement>('.stage-actions');
    if (actions) stage.after(actions);
    if (changedStep) stage.scrollTop = 0;
  }

  function stageHtml(): string {
    switch (state.step) {
      case 'observe': return observeHtml();
      case 'interview': return interviewHtml();
      case 'examine': return examineHtml();
      case 'diagnose': return diagnoseHtml();
      case 'care': return careHtml();
    }
  }

  function observeHtml(): string {
    const found = patientCase.clues.filter((c) => c.source === 'observation' && state.found.has(c.id));
    return `
      <div class="stage-head">
        <div><p class="eyebrow">STEP 1 · OBSERVE</p><h2>Look before you touch</h2></div>
        <span class="stage-progress">${found.length}/${observationClues.length} observations</span>
      </div>
      <p class="stage-lede">${escapeHtml(patientCase.patient.name)} says: “${escapeHtml(patientCase.patient.backstory)}” Tap the glowing spots on the patient to record what you see.</p>
      <div class="observe-grid">
        ${found.length ? found.map((c) => `
          <button class="observe-card" data-learn-clue="${c.id}">
            <span class="observe-card__icon">${getSymptomIcon(c.symptomId)}</span>
            <b>${escapeHtml(c.label)}</b>
            <small>${escapeHtml(c.detail)}</small>
            <i>Tap to learn →</i>
          </button>`).join('') : '<div class="stage-empty">🔍 The patient is waiting. Try the face, chest, hands and skin.</div>'}
      </div>
      <div class="stage-actions">
        <button class="btn btn--ghost" data-goto="interview">Ask questions →</button>
        <button class="btn btn--primary" data-goto="examine">Use a tool →</button>
      </div>
    `;
  }

  function interviewHtml(): string {
    const icons: Record<string, string> = { onset: '⏱️', history: '📜', habits: '🏃', allergies: '🌾', feelings: '💬' };
    return `
      <div class="stage-head">
        <div><p class="eyebrow">STEP 2 · INTERVIEW</p><h2>Ask, listen, respect</h2></div>
        <span class="stage-progress">${state.asked.size}/5 questions</span>
      </div>
      <p class="stage-lede">Ask one question at a time. Relevant answers add clues to the chart. Bedside actions build trust — and they are scored.</p>
      <div class="interview-grid">
        ${patientCase.interview.map((entry) => `
          <button class="interview-card ${state.asked.has(entry.category) ? 'is-asked' : ''}" data-ask="${entry.category}" ${state.asked.has(entry.category) ? 'disabled' : ''}>
            <span class="interview-card__icon">${icons[entry.category] ?? '💬'}</span>
            <b>${entry.category}</b>
            <p>${escapeHtml(entry.question)}</p>
            ${state.asked.has(entry.category) ? `<div class="interview-card__answer">“${escapeHtml(entry.answer)}”</div>` : '<i>Ask this question →</i>'}
          </button>`).join('')}
      </div>
      <div class="empathy-row">
        <span class="empathy-row__label">🤝 Bedside actions</span>
        ${EMPATHY.map((e) => `<button class="empathy-btn ${state.empathy.has(e.id) ? 'is-done' : ''}" data-empathy="${e.id}" ${state.empathy.has(e.id) ? 'disabled' : ''}>${e.icon} ${e.label}${state.empathy.has(e.id) ? ' ✓' : ''}</button>`).join('')}
      </div>
      <div class="stage-actions">
        <button class="btn btn--primary" data-goto="examine">Use a tool →</button>
      </div>
    `;
  }

  function askCategory(category: string): void {
    const entry = patientCase.interview.find((i) => i.category === category);
    if (!entry || state.asked.has(category)) return;
    state.asked.add(category);
    state.answers.push({ category, answer: entry.answer });
    if (entry.key) state.found.add(`int_${category}`);
    audio.sfx(entry.key ? 'success' : 'confirm');
    setLearnContext(patientCase.clues.filter((c) => state.found.has(c.id)).map((c) => c.symptomId), state.answers.map((a) => a.answer));
    renderChart();
    renderStage();
    saveSnapshot();
    if (entry.key) {
      app.toast('That answer revealed a key clue.', 'success');
      burst(window.innerWidth / 2, window.innerHeight / 2, { count: 8, symbols: ['✦'] });
    }
  }

  function useEmpathy(id: string): void {
    if (state.empathy.has(id)) return;
    state.empathy.add(id);
    audio.sfx('success');
    app.toast('Trust strengthened. Kindness is part of clinical care.', 'success');
    renderChart();
    renderStage();
    saveSnapshot();
  }

  function getSymptomIcon(id: string): string {
    const icons: Record<string, string> = {
      runny_nose: '🤧', sneezing: '🤧', sore_throat: '😣', cough: '😷', fever: '🌡️',
      body_aches: '💪', tiredness: '😴', ear_pain: '👂', itchy_eyes: '👁️', vomiting: '🤢',
      diarrhea: '🚽', stomach_cramps: '😖', thirst: '💧', dry_mouth: '👄', dizziness: '💫',
      headache: '🤕', neck_tightness: '🧣', light_sensitivity: '💡', nausea: '🤢',
      bleeding: '🩹', tenderness: '🫱', redness: '🔴', wheeze: '🫁', chest_tightness: '😮‍💨',
      breathless: '😮‍💨', fast_breathing: '💨', chest_pain: '💔', phlegm: '🫧',
      burning_urination: '🔥', frequent_urination: '🚻', belly_button_pain: '🤰',
      lower_right_pain: '📍', fruity_breath: '🍬', shaky: '🫨', sweating: '💦',
      pale_skin: '🫥', hunger: '🍽️', confusion: '❓', fast_heartbeat: '💓',
      rash: '🔴', blisters: '🫧', red_eye: '👁️', sticky_eye: '👁️', mouth_sores: '👄',
      hand_foot_rash: '🖐️', swollen_glands: '🫘', blurred_vision: '🌫️', irritable: '😤',
      swelling: '🧊', runny_eyes: '💧', sunburned_skin: '☀️',
    };
    return icons[id] ?? '🔎';
  }


  function examineHtml(): string {
    const unlocked = rankAtLeast('resident');
    return `
      <div class="stage-head">
        <div><p class="eyebrow">STEP 3 · EXAMINE</p><h2>Tools reveal what eyes miss</h2></div>
        <span class="stage-progress">${state.toolsUsed.size}/${TOOLS.filter((t) => !t.minRank || unlocked).length} tools used</span>
      </div>
      <p class="stage-lede">Tap a tool to examine the patient. Every result is written to the chart. You do not need to use every tool — but the right ones matter.</p>
      <div class="tool-tray">
        ${TOOLS.map((tool) => {
          const locked = tool.minRank === 'resident' && !unlocked;
          const used = state.toolsUsed.has(tool.id);
          return `<button class="tool ${used ? 'is-used' : ''} ${locked ? 'is-locked' : ''}" data-tool="${tool.id}" ${locked ? 'aria-disabled="true"' : ''}>
            <span class="tool__icon">${locked ? '🔒' : tool.icon}</span>
            <b>${tool.label}</b>
            <small>${locked ? 'Reach Resident' : used ? 'Recorded ✓' : tool.hint}</small>
          </button>`;
        }).join('')}
      </div>
      <div class="tool-results">
        ${state.toolResults.length ? state.toolResults.map((r) => `
          <div class="tool-result ${r.relevant ? 'tool-result--relevant' : ''}">
            <span class="tool-result__icon">${TOOLS.find((t) => t.id === r.tool)?.icon ?? '🩺'}</span>
            <div class="tool-result__main">
              <div class="tool-result__title"><b>${escapeHtml(r.title)}</b>${r.readout ? `<span class="readout">${escapeHtml(r.readout)}</span>` : ''}</div>
              <p>${escapeHtml(r.detail)}</p>
              ${r.relevant ? '<span class="chip chip--teal">relevant finding</span>' : '<span class="chip">no specific finding</span>'}
              ${r.clueId ? `<button class="btn btn--tiny btn--ghost" data-learn-symptom="${escapeHtml(patientCase.clues.find((c) => c.id === r.clueId)?.symptomId ?? '')}">Learn this clue →</button>` : ''}
            </div>
          </div>`).join('') : '<div class="stage-empty">🩺 Your tool results will appear here.</div>'}
      </div>
      <div class="stage-actions">
        <button class="btn btn--primary" data-goto="diagnose">Diagnose →</button>
      </div>
    `;
  }

  function useTool(tool: ToolId): void {
    const meta = TOOLS.find((t) => t.id === tool);
    if (!meta) return;
    if (meta.minRank === 'resident' && !rankAtLeast('resident')) {
      audio.sfx('error');
      app.toast('The pulse oximeter unlocks at Resident rank. Keep learning to earn XP.', 'error');
      return;
    }
    if (state.toolsUsed.has(tool)) {
      app.toast('You have already recorded this tool’s result.', 'info');
      audio.sfx('click');
      return;
    }
    state.toolsUsed.add(tool);
    const findings = patientCase.examFindings.filter((f) => f.tool === tool);
    const relevant = findings.length > 0;
    // Vitals read straight from the generated case so the chart and the tool
    // result can never disagree (the KB text is a label, the case is the truth).
    const vitalsReadout: Partial<Record<ToolId, string>> = {
      thermometer: `${(patientCase.vitals.temp[0] ?? 36.8).toFixed(1)} °C`,
      pulse: `${patientCase.vitals.hr[0] ?? 80} bpm`,
      breathing: `${patientCase.vitals.rr[0] ?? 16}/min`,
      pulseox: `${patientCase.vitals.spo2[0] ?? 98}%`,
    };
    // Vital tools get a stable title; the measured value lives in the readout chip
    // so the KB text and the generated case can never disagree.
    const vitalsTitle: Partial<Record<ToolId, string>> = {
      thermometer: 'Temperature',
      pulse: 'Pulse',
      breathing: 'Breathing rate',
      pulseox: 'Oxygen saturation',
    };
    const results: ToolResult[] = findings.length > 0 ? findings.map((f) => {
      const clue = patientCase.clues.find((c) => c.source === 'tool' && c.tool === tool && c.symptomId === f.symptomId);
      if (clue) state.found.add(clue.id);
      return {
        tool,
        title: vitalsTitle[tool] ?? f.label,
        detail: f.detail,
        readout: vitalsReadout[tool] ?? f.readout,
        relevant: true,
        clueId: clue?.id,
      };
    }) : [{
      tool,
      title: `${meta.label}: no specific finding`,
      detail: noFindingText(tool),
      readout: vitalsReadout[tool],
      relevant: false,
    }];

    // Vitals are represented as findings too; make sure the chart can read them.
    state.toolResults.push(...results);
    audio.sfx('tool');
    showToolFx(meta.icon, meta.label);
    app.toast(`${meta.label} recorded.`, 'success');
    renderChart();
    renderStage();
    saveSnapshot();
    if (relevant) {
      const firstClue = results.find((r) => r.clueId);
      const clue = patientCase.clues.find((c) => c.id === firstClue?.clueId);
      if (clue) prepareLearn({ kind: 'symptom', id: clue.symptomId });
    }
  }

  function showToolFx(icon: string, label: string): void {
    const fx = body.querySelector<HTMLElement>('#tool-fx');
    if (!fx) return;
    fx.innerHTML = `<span class="tool-fx__badge">${icon} ${escapeHtml(label)}</span>`;
    fx.classList.add('is-active');
    window.setTimeout(() => {
      fx.classList.remove('is-active');
      fx.innerHTML = '';
    }, 1100);
  }

  function noFindingText(tool: ToolId): string {
    switch (tool) {
      case 'thermometer': return 'Temperature is within the usual range for this age group.';
      case 'stethoscope': return 'Breath sounds are clear and heart sounds are regular.';
      case 'pulse': return 'The pulse feels regular and within the expected range.';
      case 'breathing': return 'Breathing rate is within the expected range for this age.';
      case 'penlight': return 'Throat, eyes and pupils look normal for this fictional patient.';
      case 'pulseox': return 'Oxygen saturation is normal.';
    }
  }


  function diagnoseHtml(): string {
    const found = patientCase.clues.filter((c) => state.found.has(c.id));
    const correctPicked = state.diagnosisId === patientCase.illnessId;
    return `
      <div class="stage-head">
        <div><p class="eyebrow">STEP 4 · DIAGNOSE</p><h2>Which story fits the clues?</h2></div>
        <span class="stage-progress">${found.length} clues · ${state.attempts} attempt${state.attempts === 1 ? '' : 's'}</span>
      </div>
      <p class="stage-lede">Choose a clue chip, then tap a diagnosis card to connect them. Tap a card directly to select your diagnosis. Confidence changes the reward — calibration matters.</p>
      <div class="clue-chips">
        ${found.length ? found.map((c) => `<button class="clue-chip ${state.selectedClue === c.id ? 'is-selected' : ''}" data-clue-link="${c.id}">${c.key ? '★' : '•'} ${escapeHtml(c.label)} ${(state.clueLinks[c.id]?.length ?? 0) ? `<em>${state.clueLinks[c.id]?.length}</em>` : ''}</button>`).join('') : '<span class="stage-empty">No clues found yet — go back and observe.</span>'}
      </div>
      <div class="diagnosis-board">
        ${patientCase.diagnosisOptions.filter((id) => !state.eliminated.has(id)).map((id) => {
          const ill = getIllness(id);
          const match = found.filter((c) => ill?.core.includes(c.symptomId)).length;
          const linked = Object.values(state.clueLinks).filter((arr) => arr.includes(id)).length;
          const selected = state.diagnosisId === id;
          return `<button class="diagnosis-card ${selected ? 'is-selected' : ''}" data-diagnose="${id}">
            <span class="diagnosis-card__radio">${selected ? '◉' : '○'}</span>
            <b>${escapeHtml(ill?.name ?? id)}</b>
            <small>${escapeHtml(ill?.department ?? '')} · difficulty ${ill?.difficulty ?? '?'}</small>
            <span class="match-meter"><i style="width:${Math.min(100, (match / Math.max(1, found.length)) * 100)}%"></i></span>
            <span class="match-label">fits ${match} clue${match === 1 ? '' : 's'}${linked ? ` · ${linked} connected` : ''}</span>
          </button>`;
        }).join('')}
      </div>
      <div class="confidence">
        <span>How sure are you?</span>
        ${(['unsure', 'fairly', 'certain'] as Confidence[]).map((c) => `<button class="confidence__btn ${state.confidence === c ? 'is-active' : ''}" data-confidence="${c}">${c === 'unsure' ? '🤔 Unsure' : c === 'fairly' ? '🙂 Fairly sure' : '😎 Certain'}</button>`).join('')}
      </div>
      ${state.attempts > 0 && !correctPicked ? `<div class="feedback feedback--warn">Not quite. Compare the clues that do not fit. You can retry once${state.attempts >= 2 ? ' — the correct diagnosis is shown after this attempt.' : ''}.</div>` : ''}
      ${state.attempts >= 2 && !correctPicked ? `<div class="feedback feedback--info">The correct diagnosis is <b>${escapeHtml(patientCase.illnessName)}</b>. Why? ${escapeHtml(illness?.teaching.simple ?? '')}</div>` : ''}
      ${state.diagnosisSubmitted && correctPicked ? `<div class="feedback feedback--good">Correct! <b>${escapeHtml(patientCase.illnessName)}</b>. ${escapeHtml(illness?.teaching.simple ?? '')}</div>` : ''}
      <div class="stage-actions">
        <button class="btn btn--ghost" data-goto="examine">← Examine</button>
        ${state.diagnosisSubmitted
          ? '<button class="btn btn--primary" data-goto="care">Care →</button>'
          : `<button class="btn btn--primary" data-submit-dx ${state.diagnosisId ? '' : 'disabled'}>Submit diagnosis</button>`}
      </div>
    `;
  }

  function submitDiagnosis(): void {
    if (!state.diagnosisId) {
      app.toast('Select a diagnosis first.', 'error');
      return;
    }
    state.attempts += 1;
    const correct = state.diagnosisId === patientCase.illnessId;
    if (correct) {
      state.diagnosisSubmitted = true;
      audio.sfx('levelup');
      burst(window.innerWidth / 2, window.innerHeight / 2, { count: 18, symbols: ['⭐', '✦'] });
      app.toast('Diagnosis confirmed! Now choose safe care.', 'success');
      if (illness) openLearn({ kind: 'illness', id: illness.id });
    } else if (state.attempts >= 2) {
      state.diagnosisSubmitted = true;
      state.diagnosisId = patientCase.illnessId;
      audio.sfx('fail');
      app.toast('It is a learning case: the correct diagnosis is now shown. Read why before choosing care.', 'error');
      if (illness) openLearn({ kind: 'illness', id: illness.id });
    } else {
      audio.sfx('fail');
      app.toast('Not quite — check which clues do not fit, then try once more.', 'error');
      const stage = body.querySelector<HTMLElement>('#stage');
      if (stage) shake(stage);
    }
    renderChart();
    renderStage();
    saveSnapshot();
  }

  function linkClueToDiagnosis(clueId: string, diagnosisId: string): void {
    const existing = state.clueLinks[clueId] ?? [];
    state.clueLinks[clueId] = existing.includes(diagnosisId) ? existing : [...existing, diagnosisId];
    state.selectedClue = null;
    audio.sfx('confirm');
    app.toast('Clue connected. This is your reasoning trail.', 'info');
    renderStage();
  }


  function careHtml(): string {
    const kinds: { id: string; label: string; icon: string }[] = [
      { id: 'immediate', label: 'Immediate care', icon: '⚡' },
      { id: 'medicine', label: 'Medicine (conceptual)', icon: '💊' },
      { id: 'advice', label: 'Advice & self-care', icon: '🏠' },
      { id: 'referral', label: 'Referral & escalation', icon: '🏥' },
    ];
    return `
      <div class="stage-head">
        <div><p class="eyebrow">STEP 5 · CARE</p><h2>Choose up to three safe steps</h2></div>
        <span class="stage-progress">${state.carePicks.length}/3 chosen</span>
      </div>
      <p class="stage-lede">Pick steps in the order you would do them. Harmful choices trigger a gentle safety pause. The game teaches the concept — never a real dose or prescription.</p>
      ${!state.diagnosisSubmitted ? '<div class="feedback feedback--warn">Submit a diagnosis before choosing care. The care plan depends on what you think is happening.</div>' : ''}
      <div class="care-groups">
        ${kinds.map((kind) => {
          const actions = patientCase.careOptions.filter((id) => getAction(id).kind === kind.id);
          if (actions.length === 0) return '';
          return `<div class="care-group">
            <h4>${kind.icon} ${kind.label}</h4>
            <div class="care-list">
              ${actions.map((id) => {
                const a = getAction(id);
                const idx = state.carePicks.indexOf(id);
                return `<button class="care-btn ${idx >= 0 ? 'is-selected' : ''}" data-care="${id}" ${!state.diagnosisSubmitted ? 'disabled' : ''}>
                  <span class="care-btn__icon">${a.icon}</span>
                  <span class="care-btn__main"><b>${escapeHtml(a.label)}</b><small>${escapeHtml(a.detail)}</small></span>
                  <span class="care-btn__order">${idx >= 0 ? idx + 1 : '＋'}</span>
                </button>`;
              }).join('')}
            </div>
          </div>`;
        }).join('')}
      </div>
      ${state.carePicks.length > 0 ? `<div class="care-summary"><b>Your plan:</b> ${state.carePicks.map((id, i) => `<span class="chip chip--teal">${i + 1}. ${escapeHtml(getAction(id).label)}</span>`).join(' ')}</div>` : ''}
      <div class="stage-actions">
        <button class="btn btn--ghost" data-clear-care ${!state.diagnosisSubmitted ? 'disabled' : ''}>Clear</button>
        <button class="btn btn--primary" data-confirm-care ${state.carePicks.length === 0 || !state.diagnosisSubmitted ? 'disabled' : ''}>Finish case →</button>
      </div>
      <p class="fineprint">In a real emergency, call your local emergency number first. This game is educational fiction.</p>
    `;
  }

  function toggleCare(id: string): void {
    if (!state.diagnosisSubmitted) {
      app.toast('Submit a diagnosis first.', 'error');
      return;
    }
    const idx = state.carePicks.indexOf(id);
    if (idx >= 0) {
      state.carePicks.splice(idx, 1);
      audio.sfx('back');
    } else if (state.carePicks.length >= 3) {
      app.toast('You can choose up to three care steps. Remove one to swap it.', 'error');
      audio.sfx('error');
      return;
    } else {
      state.carePicks.push(id);
      audio.sfx('confirm');
    }
    renderStage();
    saveSnapshot();
  }


  function askSafetyGate(harmful: string[]): Promise<boolean> {
    return new Promise((resolve) => {
      const layer = document.createElement('div');
      layer.className = 'modal-layer';
      layer.innerHTML = `
        <div class="modal modal--safety pxpanel" role="dialog" aria-modal="true" aria-labelledby="safety-title">
          <div class="safety-icon">⚠️</div>
          <h2 id="safety-title">Pause — that could make things worse</h2>
          <p>Dr. Byte is worried about this step:</p>
          <ul>${harmful.map((id) => `<li><b>${escapeHtml(getAction(id).label)}</b> — ${escapeHtml(getAction(id).detail)}</li>`).join('')}</ul>
          <p class="fineprint">This is a fictional educational case. In real life, unsafe actions can cause harm.</p>
          <div class="modal__actions">
            <button class="btn btn--primary" data-safety="rethink">Let me rethink ✓</button>
            <button class="btn btn--ghost" data-safety="proceed">Use it anyway (teaching penalty)</button>
          </div>
        </div>
      `;
      document.getElementById('overlays')?.appendChild(layer);
      const finish = (ok: boolean): void => {
        layer.remove();
        resolve(ok);
      };
      layer.querySelector<HTMLElement>('[data-safety="rethink"]')?.addEventListener('click', () => {
        audio.sfx('back');
        finish(false);
      });
      layer.querySelector<HTMLElement>('[data-safety="proceed"]')?.addEventListener('click', () => {
        audio.sfx('error');
        finish(true);
      });
      layer.addEventListener('click', (e) => {
        if (e.target === layer) finish(false);
      });
    });
  }

  async function confirmCare(): Promise<void> {
    if (state.carePicks.length === 0) {
      app.toast('Choose at least one care step.', 'error');
      return;
    }
    const grade = gradeCare(patientCase, state.carePicks);
    if (grade.harmful.length > 0) {
      const proceed = await askSafetyGate(grade.harmful);
      if (!proceed) {
        const harmfulIds = new Set(grade.harmful);
        state.carePicks = state.carePicks.filter((id) => !harmfulIds.has(id));
        renderStage();
        app.toast('Good catch. Replace that step with a safer option.', 'success');
        return;
      }
      state.harmfulPicks = grade.harmful.length;
      audio.sfx('fail');
      shake(body.querySelector<HTMLElement>('#stage') ?? body);
    }
    state.unnecessaryPicks = grade.unnecessary.length;
    finishCase();
  }


  function finishCase(): void {
    if (state.finished) return;
    state.finished = true;
    const stats: CaseStats = computeScore({
      patientCase,
      foundClueIds: [...state.found],
      toolsUsed: [...state.toolsUsed],
      toolCluesFound: [...state.found].filter((id) => patientCase.clues.find((c) => c.id === id)?.source === 'tool'),
      diagnosisId: state.diagnosisId,
      attempts: state.attempts,
      confidence: state.confidence,
      treatmentPicks: state.carePicks,
      empathyActions: [...state.empathy],
      hintsUsed: state.hints,
      harmfulPicks: state.harmfulPicks,
      unnecessaryPicks: state.unnecessaryPicks,
      interviewClues: patientCase.interview.filter((i) => state.asked.has(i.category) && i.key).length,
    });
    const firstTime = !getState().discovered.includes(patientCase.illnessId);
    const reward = computeReward(patientCase.difficulty, stats, { retry: state.attempts > 1, firstTime });
    const freshWords = discoverWords(illness?.vocabulary ?? []);
    recordCaseResult(patientCase.illnessId, stats, reward, firstTime);
    let updatedRun = run;
    if (updatedRun) {
      updatedRun = applyCaseToRun(updatedRun, stats, {
        toolsUsed: [...state.toolsUsed],
        careSafe: state.harmfulPicks === 0 && stats.treatmentScore >= 50,
      });
      setEndlessRun(updatedRun);
    }
    try {
      sessionStorage.removeItem(SNAP_KEY);
    } catch {
      // ignore
    }
    scene.setRecovered();
    audio.sfx('success');
    burst(window.innerWidth / 2, window.innerHeight / 2 - 80, { count: 20, symbols: ['❤️', '✦', '⭐'], spread: 120 });
    app.toast('Case complete! Writing your learning report…', 'reward');
    window.setTimeout(() => {
      app.go('results', {
        patientCase,
        stats,
        reward,
        mission,
        run: updatedRun,
        encounterIndex,
        freshWords,
        firstTime,
      });
    }, 900);
  }


  function wireStage(stage: HTMLElement): void {
    stage.querySelectorAll<HTMLElement>('[data-goto]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.goto as Step;
        if (next === 'care' && !state.diagnosisSubmitted) {
          app.toast('Submit a diagnosis before choosing care.', 'error');
          return;
        }
        audio.sfx('click');
        setActiveStep(next);
        renderStage();
      });
    });
    stage.querySelectorAll<HTMLElement>('[data-ask]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cat = btn.dataset.ask;
        if (cat) askCategory(cat);
      });
    });
    stage.querySelectorAll<HTMLElement>('[data-empathy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.empathy;
        if (id) useEmpathy(id);
      });
    });
    stage.querySelectorAll<HTMLElement>('[data-tool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tool = btn.dataset.tool as ToolId | undefined;
        if (tool) useTool(tool);
      });
    });
    stage.querySelector<HTMLElement>('[data-submit-dx]')?.addEventListener('click', submitDiagnosis);
    stage.querySelectorAll<HTMLElement>('[data-confidence]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.confidence = (btn.dataset.confidence as Confidence) ?? 'fairly';
        audio.sfx('click');
        renderStage();
      });
    });
    stage.querySelectorAll<HTMLElement>('[data-diagnose]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.diagnose;
        if (!id) return;
        if (state.selectedClue) {
          linkClueToDiagnosis(state.selectedClue, id);
          return;
        }
        state.diagnosisId = id;
        audio.sfx('confirm');
        renderStage();
      });
    });
    stage.querySelectorAll<HTMLElement>('[data-clue-link]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.clueLink;
        if (!id) return;
        state.selectedClue = state.selectedClue === id ? null : id;
        audio.sfx('click');
        renderStage();
        if (state.selectedClue) app.toast('Now tap a diagnosis card to connect this clue.', 'info');
      });
    });
    stage.querySelectorAll<HTMLElement>('[data-care]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.care;
        if (id) toggleCare(id);
      });
    });
    stage.querySelector<HTMLElement>('[data-clear-care]')?.addEventListener('click', () => {
      state.carePicks = [];
      audio.sfx('back');
      renderStage();
    });
    stage.querySelector<HTMLElement>('[data-confirm-care]')?.addEventListener('click', () => {
      void confirmCare();
    });
    stage.querySelectorAll<HTMLElement>('[data-learn-clue]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const clue = patientCase.clues.find((c) => c.id === btn.dataset.learnClue);
        if (clue) openLearn({ kind: 'symptom', id: clue.symptomId });
      });
    });
    stage.querySelectorAll<HTMLElement>('[data-learn-symptom]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.learnSymptom;
        if (id) openLearn({ kind: 'symptom', id });
      });
    });
  }

  function useHint(): void {
    const costs = [5, 10, 15];
    const level = state.hints + 1;
    if (level > 3) {
      app.toast('No more hints for this case. You have all three levels already.', 'info');
      return;
    }
    const cost = costs[level - 1] ?? 15;
    if (!spendCoins(cost)) {
      app.toast(`Hints cost coins. You need ${cost} 🪙 for this hint.`, 'error');
      return;
    }
    state.hints = level;
    audio.sfx('coin');
    if (level === 1) {
      const system = illness?.bodySystem ?? patientCase.bodySystem;
      openLearn({
        kind: 'custom',
        title: 'Hint 1: Which body system?',
        simple: `This case is mostly about the ${system} system.`,
        detailed: `Focus your examination on the ${system} system. Which clues there fit more than one illness?`,
        tip: 'A body-system hint narrows the differential without giving away the answer.',
      });
    } else if (level === 2) {
      const wrong = patientCase.diagnosisOptions.filter((id) => id !== patientCase.illnessId && !state.eliminated.has(id));
      const remove = wrong[0];
      if (remove) {
        state.eliminated.add(remove);
        const ill = getIllness(remove);
        app.toast(`Removed one wrong option: ${ill?.name ?? remove}.`, 'success');
      } else {
        app.toast('No wrong options left to remove.', 'info');
      }
      renderStage();
    } else {
      const missing = patientCase.keyClueIds.find((id) => !state.found.has(id));
      if (missing) {
        state.found.add(missing);
        const clue = patientCase.clues.find((c) => c.id === missing);
        app.toast(`Revealed a missed clue: ${clue?.label ?? 'clue'}.`, 'success');
        if (clue) openLearn({ kind: 'symptom', id: clue.symptomId });
      } else {
        app.toast('You have already found every key clue. Trust your reasoning.', 'success');
      }
      renderChart();
      renderStage();
    }
    saveSnapshot();
  }

  body.querySelectorAll<HTMLElement>('[data-step]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.step as Step;
      if (next === 'care' && !state.diagnosisSubmitted) {
        app.toast('Submit a diagnosis before choosing care.', 'error');
        return;
      }
      audio.sfx('click');
      setActiveStep(next);
      renderStage();
    });
  });
  body.querySelector<HTMLElement>('#hint-btn')?.addEventListener('click', useHint);

  return () => {
    scene.stop();
  };
}

