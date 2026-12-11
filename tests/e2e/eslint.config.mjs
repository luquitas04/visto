import visto from '@visto/config/eslint';

export default [
  ...visto({ tsconfigRootDir: import.meta.dirname }),
  { ignores: ['jest.config.js', 'fake-stripe/**'] },
];
