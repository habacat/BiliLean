const js = require('./qa/node_modules/@eslint/js');
const globals = require('./qa/node_modules/globals');
const providers = {
  'shared/settings.js':
    'blConnected blStore blMessage blReport blThemes blRuleKeys blDefaults blReadSettings blSyncRules blFrequencies blPreference'.split(
      ' '
    ),
  'content/main/xhr.js': ['blWatchXHR', 'blWatchFetch'],
  'content/player/gestures.js': ['blGestures'],
  'content/player/audio.js': ['blEqualizer'],
  'content/player/media.js': ['blMedia'],
  'content/player/speed-test.js': ['blSpeedTest'],
  'content/player/download.js': ['blDownloads'],
  'shared/filters.js': ['blFilters'],
  'shared/segments.js': ['blSegmentConfig'],
  'content/player/segment-editor.js': ['blSegmentEditor'],
  'content/player/segment-timeline.js': ['blSegmentTimeline'],
  'shared/recommendations.js': ['blRecommendations'],
  'shared/sources.js': ['blSources'],
  'content/player/mux.js': ['blMux'],
  'shared/links.js': ['blCleanVideoURL', 'blInstallLinkCleanup'],
  'content/light/cards.js': ['blCards'],
  'content/light/suggestions.js': ['blSearchSuggestions'],
  'content/light/search-media.js': ['blSearchMedia'],
  'content/light/api.js': ['blApi'],
  'content/live/common.js': ['blLive'],
  'content/fixed/danmaku.js': ['blFixedDanmaku'],
  'background/segments-api.js': ['blSegments'],
  'content/core/content.js': ['blPage'],
  'content/light/static.js': ['blStatic'],
  'content/light/navigation.js': ['blNavigation']
};
module.exports = [
  {
    files: ['extension/**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'script',
      globals: {
        ...globals.browser,
        ...globals.worker,
        chrome: 'readonly',
        ...Object.fromEntries(
          Object.values(providers)
            .flat()
            .map((key) => [key, 'readonly'])
        )
      }
    },
    rules: {
      ...js.configs.recommended.rules,
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-unused-vars': ['error', { varsIgnorePattern: '^bl[A-Z]' }],
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-constant-binary-expression': 'error'
    }
  },
  ...Object.entries(providers).map(([file, names]) => ({
    files: ['extension/' + file],
    languageOptions: { globals: Object.fromEntries(names.map((k) => [k, 'off'])) }
  }))
];
