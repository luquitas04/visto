import visto from '@visto/config/eslint';

export default [
  ...visto({ tsconfigRootDir: import.meta.dirname }),
  {
    ignores: [
      'jest.config.js',
      'jest.integration.config.js',
      'prisma.config.ts',
      'src/generated/**',
    ],
  },
];
