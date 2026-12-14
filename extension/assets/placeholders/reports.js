// Loaded locally in place of the three known analytics bundles. Site modules
// reuse these entry points without scheduling a remote reporter or retry.
(() => {
  'use strict';
  // Static rules are active before navigation. Start the player guard before
  // the next inline script, even if extension storage has not answered yet.
  document.dispatchEvent(new Event('bl-reports-start'));
  const noop = () => {};
  class LocalReporter {
    constructor(options) {
      this.options = options || {};
    }
    static getWebActionContext() {
      return {};
    }
    static getActionID() {
      return '';
    }
    static use() {}
    report() {}
    pv() {}
    click() {}
    exposure() {}
    player() {}
    tech() {}
    custom() {}
    fpReport() {}
  }

  if (!('ReporterPb' in window)) window.ReporterPb = LocalReporter;
  if (!('reportObserver' in window))
    window.reportObserver = {
      cache: [],
      sendPV: noop,
      sendPerformance: noop,
      reportCustomData: noop,
      reportWithSpmPrefix: noop,
      reportWithAdditionalParam: noop,
      forceCommit: noop,
      updateConfig: noop,
      setSPM_id: noop,
      setSpeicalMsg: noop,
      setEventId: noop,
      reportEventId: noop
    };

  if (!('__MIRROR_REPORT__' in window)) {
    const mirror = {
      techReportPb: noop,
      customReportPb: noop,
      pbReportPv: noop,
      changePbOptions: noop,
      canBatchTechReport: () => false,
      customPerformanceQuota: noop,
      exclusiveBisReport: noop,
      trackLogReport: noop,
      trackCustomLog: noop,
      trackGetLog: noop,
      customReport: noop,
      _mirrorHandleErrorReport: noop,
      _mirrorHandleRejectionReport: noop,
      getInstance: () => mirror,
      createInstance: () => mirror,
      getAllInstances: () => [],
      init: noop,
      install: noop
    };
    mirror.default = mirror;
    window.__MIRROR_REPORT__ = mirror;
    if (!('biliMirror' in window)) window.biliMirror = mirror;
  }
})();
