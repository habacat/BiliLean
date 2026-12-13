const js = require('./qa/node_modules/@eslint/js');
const globals = require('./qa/node_modules/globals');
const shared =
  'blConnected blStore blMessage blReport blThemes blRuleKeys blDefaults blReadSettings blSyncRules blCleanVideoURL blInstallLinkCleanup blPage blCards blStatic blNavigation blSegments';
const providers = {
  'shared/settings.js': shared.split(' ').slice(0, 9),
  'shared/links.js': ['blCleanVideoURL', 'blInstallLinkCleanup'],
  'content/light/cards.js': ['blCards'],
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
        ...Object.fromEntries(shared.split(' ').map((key) => [key, 'readonly']))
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
