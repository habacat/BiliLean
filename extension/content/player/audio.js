// Create the Web Audio graph only after explicit opt-in and a running
// context. A disabled EQ always uses a direct source-to-output connection.
function blEqualizer({ prefs, mainVideo, on, signal }) {
  let ctx,
    current,
    measured = 0;
  const active = () => prefs.equalizer || prefs.leveling === 'night' || prefs.leveling === 'normal';
  const graphs = new WeakMap();
  const clamp = (n) => (Number.isFinite(n) ? Math.max(-12, Math.min(12, n)) : 0);
  function wire(v) {
    if (!v || !active() || signal.aborted || !v.currentSrc.startsWith('blob:')) return;
    if (ctx?.state !== 'running') return;
    let graph = graphs.get(v);
    if (!graph) {
      const source = ctx.createMediaElementSource(v);
      const gain = ctx.createGain();
      const bands = blFrequencies.map((hz, i) => {
        const filter = ctx.createBiquadFilter();
        filter.type = i === 0 ? 'lowshelf' : i === 9 ? 'highshelf' : 'peaking';
        filter.frequency.value = Math.min(hz, ctx.sampleRate * 0.48);
        filter.Q.value = 1.4;
        return filter;
      });
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -2;
      limiter.knee.value = 2;
      limiter.ratio.value = 12;
      let node = gain;
      for (const filter of bands) node = node.connect(filter);
      node.connect(limiter).connect(ctx.destination);
      graph = { source, gain, bands, limiter, wet: false };
      graphs.set(v, graph);
    }
    if (current !== graph) bypass();
    current = graph;
    const { source, gain, bands } = graph;
    if (!graph.wet) {
      source.disconnect();
      source.connect(gain);
      graph.wet = true;
    }
    const night = prefs.leveling === 'night',
      balanced = night || prefs.leveling === 'normal';
    const correction =
      balanced && measured < 0 ? Math.max(-9, Math.min(9, (night ? -21 : -16) - measured)) : 0;
    const amount = clamp((prefs.equalizer ? clamp(prefs.eqPreamp) : 0) + correction);
    gain.gain.setTargetAtTime(10 ** (amount / 20), ctx.currentTime, 0.03);
    const { limiter } = graph;
    limiter.threshold.setTargetAtTime(night ? -26 : balanced ? -15 : -2, ctx.currentTime, 0.03);
    limiter.knee.setTargetAtTime(balanced ? 12 : 2, ctx.currentTime, 0.03);
    limiter.ratio.setTargetAtTime(night ? 6 : balanced ? 3 : 12, ctx.currentTime, 0.03);
    bands.forEach((band, i) =>
      band.gain.setTargetAtTime(prefs.equalizer ? clamp(prefs.eqBands?.[i]) : 0, ctx.currentTime, 0.015)
    );
  }
  function bypass() {
    if (!current?.wet) return;
    current.source.disconnect();
    current.source.connect(ctx.destination);
    current.wet = false;
  }
  function update() {
    if (!active() || signal.aborted) return bypass();
    const v = mainVideo();
    if (!v || !v.currentSrc.startsWith('blob:')) return;
    try {
      ctx ??= new AudioContext();
      if (ctx.state === 'running') wire(v);
      else if (navigator.userActivation.hasBeenActive)
        ctx
          .resume()
          .then(() => wire(mainVideo()))
          .catch(blReport);
    } catch (e) {
      blReport(e);
    }
  }
  for (const type of ['playing', 'loadedmetadata']) on(document, type, update, true);
  for (const type of ['pointerdown', 'keydown'])
    on(
      window,
      type,
      () => {
        if (ctx?.state !== 'running') update();
      },
      { capture: true, passive: true }
    );
  signal.addEventListener('abort', bypass, { once: true });
  on(document, 'bl-loudness', (e) => {
    measured = Number.isFinite(e.detail) && e.detail >= -80 && e.detail < 0 ? e.detail : 0;
    if (current?.wet) update();
  });
  if (active()) update();
  return update;
}
