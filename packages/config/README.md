# @visto/config

Shared configuration for every Visto package. No build step.

## Exports

| Import                             | Content                                                            |
| ---------------------------------- | ------------------------------------------------------------------ |
| `@visto/config/tsconfig.base.json` | Strict TypeScript base (ES2023)                                    |
| `@visto/config/tsconfig.nest.json` | Base plus CommonJS-style Node16 modules and decorators, for NestJS |
| `@visto/config/tsconfig.lib.json`  | Base for plain TypeScript libraries (JS and `.d.ts` output)        |
| `@visto/config/eslint`             | Flat ESLint config factory                                         |
| `@visto/config/prettier`           | Prettier options                                                   |

## Usage

`tsconfig.json`:

```json
{
  "extends": "@visto/config/tsconfig.nest.json",
  "compilerOptions": { "outDir": "dist", "rootDir": "src" },
  "include": ["src"]
}
```

`eslint.config.mjs`:

```js
import visto from '@visto/config/eslint';

export default visto({ tsconfigRootDir: import.meta.dirname });
```

`package.json`: `"prettier": "@visto/config/prettier"` (optional, the root `.prettierrc.json` already applies).
