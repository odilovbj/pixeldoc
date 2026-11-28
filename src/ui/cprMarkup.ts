import type { PlayerSave } from '../types';

export function cprHtml(save: PlayerSave): string {
  return `
    <div class="cpr-wrap">
      <header class="page-head">
        <div>
          <p class="eyebrow">CPR DOJO</p>
          <h1>Keep the beat</h1>
          <p>Press the beat at 100–120 per minute on a fictional manikin.</p>
        </div>
        <div class="page-head__stats" id="cpr-stats">
          <span class="chip chip--gold">🏅 Best ${save.cprBest}</span>
          <span class="chip">${save.cprSessions} sessions</span>
        </div>
      </header>

      <div class="cpr-disclaimer pxpanel">
        <span aria-hidden="true">⚠️</span>
        <p><b>Educational practice only.</b> In a real emergency, call your local emergency number first and follow dispatcher instructions. Not a substitute for certified CPR training.</p>
      </div>

      <div class="cpr-main">
        <section class="pxpanel cpr-stage-card">
          <div class="cpr-stage" id="cpr-stage">
            <canvas id="cpr-canvas" width="320" height="180" aria-label="Pixel-art CPR manikin"></canvas>
            <div class="cpr-overlay" id="cpr-overlay">
              <div class="cpr-intro" id="cpr-intro">
                <div class="cpr-intro__heart" aria-hidden="true">❤️‍🔥</div>
                <h2>25-second rhythm check</h2>
                <p>Tap the big button or press <kbd>Space</kbd> to the beat. Aim for <b>100–120 BPM</b>.</p>
                <button class="btn btn--primary btn--big" id="cpr-start">Start the beat →</button>
              </div>
            </div>
          </div>
          <div class="cpr-controls">
            <div class="cpr-stat"><small>Live rate</small><b id="cpr-bpm">--</b><span>bpm</span></div>
            <div class="cpr-stat"><small>In target</small><b id="cpr-target">--</b><span>%</span></div>
            <div class="cpr-stat"><small>Combo</small><b id="cpr-combo">0</b><span>×</span></div>
            <button class="compress-btn" id="compress" aria-label="Compress chest">COMPRESS<small>tap or Space</small></button>
          </div>
          <div class="cpr-progress"><div class="cpr-progress__ring"><i id="cpr-timebar"></i></div><span id="cpr-time">25.0s</span></div>
          <p class="cpr-coach" id="cpr-coach">Start the beat when you are ready. No timer pressure — this is practice.</p>
        </section>

        <aside class="cpr-side">
          <section class="pxpanel">
            <h2>How to practise</h2>
            <ol class="cpr-steps">
              <li><b>Position:</b> heel of one hand in the centre of the chest, other hand on top.</li>
              <li><b>Push:</b> straight arms, push down about one third of the chest depth.</li>
              <li><b>Rhythm:</b> 100–120 per minute, letting the chest come back up between pushes.</li>
              <li><b>Help:</b> call emergency services and use an AED if one is available and you are trained.</li>
            </ol>
            <button class="btn btn--tiny btn--ghost" id="cpr-learn">Open CPR words →</button>
          </section>
          <section class="pxpanel">
            <h2>Your report</h2>
            <div id="cpr-report" class="cpr-report cpr-report--empty">Your report will appear here after the session.</div>
          </section>
        </aside>
      </div>
    </div>
  `;
}
