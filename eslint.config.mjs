import js from '@eslint/js';
import { builtinModules } from 'node:module';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const nodeImports = [
  ...new Set(
    builtinModules.flatMap((name) => {
      const bare = name.replace(/^node:/u, '');
      return [bare, `node:${bare}`];
    }),
  ),
];
const restricted = (groups, paths = []) => [
  'error',
  {
    paths: paths.map((entry) =>
      typeof entry === 'string'
        ? {
            name: entry,
            message: '共有層へ Node.js / OS 固有依存を持ち込まないでください。',
          }
        : entry,
    ),
    patterns: groups.map((group) => ({
      group,
      message: 'ワークスペースの依存方向を確認してください。',
    })),
  },
];

// デスクトップの main から読み込まない別ワークスペース（ADR 0012・0015）。中枢（Core）・保存には HTTPS / WSS
// でだけ接続し、コードを読み込まない。OS アダプターは自宅の指紋の収集の出口
// （@buddy/platform/home-fingerprint）だけを読み込める（B03-05、ADR 0025）。
// gitignore の形式では親（@buddy/platform）を除外すると子を戻せないため、パッケージの入口そのものは
// desktopMainForbiddenPaths で拒否する。
const desktopMainForbiddenPaths = [
  {
    name: '@buddy/platform',
    message:
      'デスクトップの main は @buddy/platform/home-fingerprint だけを読み込めます。',
  },
];
const desktopMainForbidden = [
  '@buddy/ai',
  '@buddy/ai/*',
  '@buddy/core',
  '@buddy/core/*',
  '@buddy/platform/*',
  '!@buddy/platform/home-fingerprint',
  '@buddy/storage',
  '@buddy/storage/*',
  '@buddy/desktop',
  '@buddy/desktop/*',
];
// UI レンダラーは画面だけ。中枢・OS アダプター・接続の状態機械（@buddy/client）・ws を読み込まない。
const desktopRendererForbidden = [
  '@buddy/ai',
  '@buddy/ai/*',
  '@buddy/core',
  '@buddy/core/*',
  '@buddy/platform',
  '@buddy/platform/*',
  '@buddy/storage',
  '@buddy/storage/*',
  '@buddy/desktop',
  '@buddy/desktop/*',
  '@buddy/client',
  '@buddy/client/*',
  'ws',
  'ws/*',
];
// main の試験と試験の道具だけは、同じプロセスで中枢（startCore）・保存（操作の命令）・OS アダプターの模擬
// （模擬の KeyStore）を起動して 2 クライアントの統合試験を行う（B03-05、ADR 0025）。製品のコードからは読み込めない。
const desktopMainTestFiles = [
  'apps/desktop/src/main/*.test.ts',
  'apps/desktop/src/main/hub-test-support.ts',
];
// 別ワークスペースの src を相対パスで読み込まない（公開出口の @buddy/contracts・@buddy/domain を使う）。
const desktopWorkspaceRelative = [
  '../**/packages/**',
  '../**/apps/core/**',
  '../**/apps/desktop/**',
];

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/coverage/**',
      '.local/**',
      '.pnpm-store/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['**/*.ts'],
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-require-imports': 'error',
      'no-eval': 'error',
      'no-new-func': 'error',
    },
  },
  {
    files: ['packages/contracts/**/*.ts', 'packages/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': restricted(
        [
          ['node:*', 'electron', 'electron/*', '@electron/*'],
          [
            '@buddy/ai',
            '@buddy/ai/*',
            '@buddy/core',
            '@buddy/core/*',
            '@buddy/storage',
            '@buddy/storage/*',
            '@buddy/desktop',
            '@buddy/desktop/*',
            '@buddy/platform',
            '@buddy/platform/*',
          ],
          [
            '../**/storage/**',
            '../**/platform/**',
            '../**/apps/**',
            '../**/core/**',
            '../**/desktop/**',
          ],
        ],
        nodeImports,
      ),
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ImportExpression',
          message: '共有層の依存は静的 import で明示してください。',
        },
        {
          selector: 'TSImportType',
          message: '共有層の型依存は import type で明示してください。',
        },
      ],
    },
  },
  {
    files: ['packages/contracts/**/*.ts'],
    rules: {
      'no-restricted-imports': restricted(
        [
          [
            'node:*',
            'electron',
            'electron/*',
            '@electron/*',
            '@buddy/*',
            '../**/domain/**',
            '../**/storage/**',
            '../**/platform/**',
            '../**/apps/**',
          ],
        ],
        nodeImports,
      ),
    },
  },
  // 端末側の接続の純粋な部分（B03-05、ADR 0025）。Node・DOM・Electron・中枢・OS アダプターを読み込まない。
  // 公開出口の @buddy/domain・@buddy/contracts だけを使う。
  {
    files: ['packages/client/**/*.ts'],
    rules: {
      'no-restricted-imports': restricted(
        [
          ['node:*', 'electron', 'electron/*', '@electron/*'],
          [
            '@buddy/ai',
            '@buddy/ai/*',
            '@buddy/core',
            '@buddy/core/*',
            '@buddy/storage',
            '@buddy/storage/*',
            '@buddy/desktop',
            '@buddy/desktop/*',
            '@buddy/platform',
            '@buddy/platform/*',
            '@buddy/client',
            '@buddy/client/*',
          ],
          [
            '../**/packages/**',
            '../**/apps/**',
            '../**/contracts/**',
            '../**/domain/**',
            '../**/storage/**',
            '../**/platform/**',
            '../**/core/**',
            '../**/desktop/**',
          ],
          ['ws', 'ws/*'],
        ],
        nodeImports,
      ),
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ImportExpression',
          message: '共有層の依存は静的 import で明示してください。',
        },
        {
          selector: 'TSImportType',
          message: '共有層の型依存は import type で明示してください。',
        },
      ],
    },
  },
  {
    // client の試験と模擬だけは Node の test runner・assert・fs と Ajv を使う（製品のコードからは読み込めない）。
    files: [
      'packages/client/src/**/*.test.ts',
      'packages/client/src/test-support.ts',
    ],
    languageOptions: { globals: globals.node },
    rules: {
      'no-restricted-imports': restricted([
        ['electron', 'electron/*', '@electron/*'],
        [
          '@buddy/core',
          '@buddy/core/*',
          '@buddy/storage',
          '@buddy/storage/*',
          '@buddy/desktop',
          '@buddy/desktop/*',
          '@buddy/platform',
          '@buddy/platform/*',
        ],
        [
          '../**/packages/**',
          '../**/apps/**',
          '../**/contracts/**',
          '../**/domain/**',
          '../**/storage/**',
          '../**/platform/**',
          '../**/core/**',
          '../**/desktop/**',
        ],
      ]),
    },
  },
  // 模擬 provider とアダプター（B04-02、ADR 0028）。Electron・デスクトップ・中枢・保存へ依存しない。
  {
    files: ['packages/connectors/**/*.ts'],
    languageOptions: { globals: globals.node },
    rules: {
      'no-restricted-imports': restricted([
        [
          'electron',
          'electron/*',
          '@electron/*',
          '@buddy/ai',
          '@buddy/ai/*',
          '@buddy/desktop',
          '@buddy/desktop/*',
          '@buddy/core',
          '@buddy/core/*',
          '@buddy/storage',
          '@buddy/storage/*',
          '../**/packages/**',
          '../**/apps/**',
        ],
      ]),
    },
  },
  // Core 側のアダプターと公開出口は、真の結果を見る模擬 provider・試験装置の出口を読み込まない。
  {
    files: [
      'packages/connectors/src/adapter/**/*.ts',
      'packages/connectors/src/index.ts',
    ],
    rules: {
      'no-restricted-imports': restricted([
        [
          'electron',
          'electron/*',
          '@electron/*',
          '@buddy/ai',
          '@buddy/ai/*',
          '@buddy/desktop',
          '@buddy/desktop/*',
          '@buddy/core',
          '@buddy/core/*',
          '@buddy/storage',
          '@buddy/storage/*',
          '../**/packages/**',
          '../**/apps/**',
          '**/provider/*',
          '**/testing.js',
          '@buddy/connectors/testing',
        ],
      ]),
      // 動的 import でも試験用の出口を読めないよう、アダプターは静的 import だけにする。
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ImportExpression',
          message: 'アダプターの依存は静的 import で明示してください。',
        },
        {
          selector: 'TSImportType',
          message: 'アダプターの型依存は import type で明示してください。',
        },
      ],
    },
  },
  // LLM アダプター（B10-02、ADR 0080）。Electron・端末・Core・保存へ依存しない。HTTP は注入し、
  // 製品のコードは node:* と試験用の出口（@buddy/ai/testing）を読まない。contracts / domain の公開出口だけを使う。
  {
    files: ['packages/ai/**/*.ts'],
    rules: {
      'no-restricted-imports': restricted([
        [
          'electron',
          'electron/*',
          '@electron/*',
          '@buddy/desktop',
          '@buddy/desktop/*',
          '@buddy/core',
          '@buddy/core/*',
          '@buddy/storage',
          '@buddy/storage/*',
          '../**/apps/**',
          '../**/storage/**',
          '../**/desktop/**',
          '../**/core/**',
        ],
      ]),
    },
  },
  {
    files: ['packages/ai/src/**/*.ts'],
    ignores: ['packages/ai/src/**/*.test.ts', 'packages/ai/src/testing.ts'],
    rules: {
      'no-restricted-imports': restricted(
        [
          [
            'electron',
            'electron/*',
            '@electron/*',
            '@buddy/desktop',
            '@buddy/desktop/*',
            '@buddy/core',
            '@buddy/core/*',
            '@buddy/storage',
            '@buddy/storage/*',
            '../**/apps/**',
            '../**/storage/**',
            '../**/desktop/**',
            '../**/core/**',
          ],
          ['node:*', '**/testing', '**/testing.js', '@buddy/ai/testing'],
        ],
        nodeImports,
      ),
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ImportExpression',
          message: 'アダプターの依存は静的 import で明示してください。',
        },
        {
          selector: 'TSImportType',
          message: 'アダプターの型依存は import type で明示してください。',
        },
      ],
    },
  },
  {
    files: ['packages/ai/src/**/*.test.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['apps/core/**/*.ts', 'packages/storage/**/*.ts'],
    languageOptions: { globals: globals.node },
    rules: {
      'no-restricted-imports': restricted([
        [
          'electron',
          'electron/*',
          '@electron/*',
          '@buddy/desktop',
          '@buddy/desktop/*',
          '../**/desktop/**',
          '@buddy/connectors/testing',
          '@buddy/connectors/dist/*',
          '../**/connectors/**',
          // LLM アダプターの試験用の出口（偽の応答）を製品の配線へ入れない（B10-02、ADR 0080）。
          '@buddy/ai/testing',
          '@buddy/ai/dist/*',
          // 試験の道具を経由して試験用の出口を読む抜け道を塞ぐ。
          '**/*test-support',
          '**/*test-support.js',
          '**/*.test',
          '**/*.test.js',
          '**/crash-child',
          '**/crash-child.js',
        ],
      ]),
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'ImportExpression[source.value=/^(electron|@electron|@buddy\\/desktop|@buddy\\/connectors\\/(testing|dist)|@buddy\\/ai\\/(testing|dist))(\\/|$)/]',
          message:
            'Core / storage は Electron クライアントと、模擬 provider・LLM アダプターの試験用の出口へ依存しません。',
        },
        // 試験の道具・試験ファイル・子プロセスの道具を、文字列の動的 import で読む経路も塞ぐ。
        {
          selector:
            'ImportExpression[source.value=/(test-support|\\.test(\\.js)?$|crash-child)/]',
          message: '製品コードから試験の道具・試験ファイルを読み込めません。',
        },
      ],
    },
  },
  // Core の試験と試験の道具だけは、模擬 provider（@buddy/connectors/testing）を起動できる（B04-02、ADR 0028）。
  {
    files: [
      'apps/core/**/*.test.ts',
      'apps/core/src/*-test-support.ts',
      'packages/storage/**/*.test.ts',
      // storage の試験の道具どうし（忘却の世界は操作の合成の命令を使う。ADR 0054）。
      'packages/storage/src/*-test-support.ts',
      // 試験が子プロセスとして起動する道具。
      'packages/storage/src/crash-child.ts',
    ],
    languageOptions: { globals: globals.node },
    rules: {
      'no-restricted-imports': restricted([
        [
          'electron',
          'electron/*',
          '@electron/*',
          '@buddy/desktop',
          '@buddy/desktop/*',
          '../**/desktop/**',
          // 例外は公開の出口 @buddy/connectors/testing・@buddy/ai/testing だけ。内部の src・dist は読めない。
          '@buddy/connectors/dist/*',
          '../**/connectors/**',
          '@buddy/ai/dist/*',
        ],
      ]),
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'ImportExpression[source.value=/^(electron|@electron|@buddy\\/desktop|@buddy\\/connectors\\/dist|@buddy\\/ai\\/dist)(\\/|$)/]',
          message:
            'Core / storage は Electron クライアントと connectors・LLM アダプターの内部へ依存しません。',
        },
      ],
    },
  },
  // ブリッジ（ADR 0143）。中枢へは HTTPS の端末としてだけ接続し、Core・保存・デスクトップのコードを読み込まない。
  // 読めるのは契約の型（@buddy/contracts）と自宅の指紋の収集の出口（@buddy/platform/home-fingerprint）だけ。
  {
    files: ['apps/bridge/**/*.ts'],
    languageOptions: { globals: globals.node },
    rules: {
      'no-restricted-imports': restricted(
        [
          [
            'electron',
            'electron/*',
            '@electron/*',
            '@buddy/core',
            '@buddy/core/*',
            '@buddy/storage',
            '@buddy/storage/*',
            '@buddy/desktop',
            '@buddy/desktop/*',
            '@buddy/client',
            '@buddy/client/*',
            '@buddy/ai',
            '@buddy/ai/*',
            '@buddy/connectors',
            '@buddy/connectors/*',
            '@buddy/domain',
            '@buddy/domain/*',
            '@buddy/platform/*',
            '!@buddy/platform/home-fingerprint',
            '../**/core/**',
            '../**/storage/**',
            '../**/desktop/**',
          ],
        ],
        [
          {
            name: '@buddy/platform',
            message:
              'ブリッジは @buddy/platform/home-fingerprint だけを読み込めます。',
          },
        ],
      ),
    },
  },
  // デスクトップ（ADR 0015）。main・preload・UI レンダラーで読み込めるものを分ける。
  {
    files: [
      'apps/desktop/**/*.ts',
      'apps/desktop/**/*.tsx',
      'apps/desktop/**/*.cts',
    ],
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-require-imports': 'error',
      'no-eval': 'error',
      'no-new-func': 'error',
    },
  },
  {
    // main: B01 は中枢に接続しない（ADR 0012）。Core・platform・storage と画面のコードを読み込まない。
    files: ['apps/desktop/src/main/**/*.ts'],
    languageOptions: { globals: globals.node },
    rules: {
      'no-restricted-imports': restricted(
        [
          desktopMainForbidden,
          desktopWorkspaceRelative,
          ['../**/renderer/**', '../**/preload/**'],
        ],
        desktopMainForbiddenPaths,
      ),
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'ImportExpression[source.value=/^@buddy\\/(core|platform|storage|desktop)(\\/|$)/]',
          message: 'デスクトップの main は中枢・OS アダプターへ依存しません。',
        },
      ],
    },
  },
  {
    // main の純粋なモジュール（electron/ 以外）: Electron を読み込まず、node:test で試験する。
    files: ['apps/desktop/src/main/*.ts'],
    rules: {
      'no-restricted-imports': restricted(
        [
          desktopMainForbidden,
          desktopWorkspaceRelative,
          ['../**/renderer/**', '../**/preload/**'],
          ['electron', 'electron/*', '@electron/*'],
        ],
        desktopMainForbiddenPaths,
      ),
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'ImportExpression[source.value=/^(electron|@electron|@buddy\\/(core|platform|storage|desktop))(\\/|$)/]',
          message:
            'main の純粋なモジュールは Electron・中枢・OS アダプターへ依存しません。',
        },
      ],
    },
  },
  {
    files: desktopMainTestFiles,
    rules: {
      'no-restricted-imports': restricted([
        ['@buddy/desktop', '@buddy/desktop/*'],
        desktopWorkspaceRelative,
        ['../**/renderer/**', '../**/preload/**'],
        ['electron', 'electron/*', '@electron/*'],
      ]),
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'ImportExpression[source.value=/^(electron|@electron)(\\/|$)/]',
          message: 'main の試験は Electron へ依存しません。',
        },
      ],
    },
  },
  {
    // preload: sandbox の中で electron の contextBridge・ipcRenderer だけを使う。
    files: ['apps/desktop/src/preload/**/*.cts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'electron',
              allowImportNames: ['contextBridge', 'ipcRenderer'],
              message:
                'preload は electron の contextBridge・ipcRenderer だけを使います。',
            },
          ],
          patterns: [
            {
              group: ['*', '!electron'],
              message:
                'preload は electron の contextBridge・ipcRenderer だけを使います。',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ImportExpression',
          message: 'preload は動的 import を使いません。',
        },
      ],
    },
  },
  {
    // UI レンダラー: 画面だけを持ち、Electron・Node.js・中枢・OS アダプター・main のコードを読み込まない。
    files: [
      'apps/desktop/src/renderer/**/*.ts',
      'apps/desktop/src/renderer/**/*.tsx',
    ],
    languageOptions: { globals: globals.browser },
    rules: {
      'no-restricted-imports': restricted(
        [
          ['node:*', 'electron', 'electron/*', '@electron/*'],
          desktopRendererForbidden,
          desktopWorkspaceRelative,
          ['../**/main/**', '../**/preload/**'],
        ],
        nodeImports,
      ),
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ImportExpression',
          message: 'UI レンダラーの依存は静的 import で明示してください。',
        },
      ],
    },
  },
  {
    // 音声レンダラー（B05-06、ADR 0050）: 隠した窓の中で動き、Electron・Node.js・中枢・接続・UI レンダラーを読み込まない。
    // main のコードは、純粋な模擬のレンダラー（voice-mock-renderer）だけを読み込める。
    files: ['apps/desktop/src/voice/**/*.ts'],
    languageOptions: { globals: globals.browser },
    rules: {
      'no-restricted-imports': restricted(
        [
          ['node:*', 'electron', 'electron/*', '@electron/*'],
          desktopRendererForbidden,
          desktopWorkspaceRelative,
          [
            '../renderer/**',
            '../preload/**',
            '../main/*',
            '!../main/voice-mock-renderer.js',
          ],
        ],
        nodeImports,
      ),
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ImportExpression',
          message: '音声レンダラーの依存は静的 import で明示してください。',
        },
      ],
    },
  },
  {
    // UI レンダラーの試験（ADR 0024）: node:test・node:assert だけを足す。Electron・main・中枢・OS アダプター・
    // 接続の状態機械・ws は画面と同じく読み込まない（画面と同じ拒否の一覧を使う）。
    files: [
      'apps/desktop/src/renderer/**/*.test.ts',
      'apps/desktop/src/renderer/**/*.test.tsx',
    ],
    rules: {
      'no-restricted-imports': restricted(
        [
          ['electron', 'electron/*', '@electron/*'],
          desktopRendererForbidden,
          desktopWorkspaceRelative,
          ['../**/main/**', '../**/preload/**'],
        ],
        nodeImports.filter(
          (name) =>
            !['node:test', 'node:assert', 'node:assert/strict'].includes(name),
        ),
      ),
    },
  },
  {
    // iCUE のウィジェット（ADR 0212）: iCUE の Chromium で動く素の JS（モジュールにしない・依存なし）。ブラウザーの大域変数
    // だけを使う。受け取った文字を HTML として解釈しない（試験 xeneon-widget.test でも確かめる）。
    files: ['apps/desktop/xeneon-widget/**/*.js'],
    languageOptions: { globals: globals.browser, sourceType: 'script' },
    rules: {
      'no-restricted-properties': [
        'error',
        {
          property: 'innerHTML',
          message: 'textContent で描いてください。',
        },
        {
          property: 'outerHTML',
          message: 'textContent で描いてください。',
        },
      ],
    },
  },
  {
    files: ['packages/platform/**/*.ts'],
    languageOptions: { globals: globals.node },
    rules: {
      'no-restricted-imports': restricted([
        [
          'electron',
          'electron/*',
          '@electron/*',
          '@buddy/ai',
          '@buddy/ai/*',
          '@buddy/desktop',
          '@buddy/desktop/*',
          '@buddy/core',
          '@buddy/core/*',
          '../**/desktop/**',
          '../**/apps/**',
          '../**/core/**',
        ],
      ]),
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'ImportExpression[source.value=/^(electron|@electron|@buddy\\/(desktop|core))(\\/|$)/]',
          message:
            'platform は Electron クライアントと Core へ依存しません（Core が platform を使う）。',
        },
      ],
    },
  },
);
