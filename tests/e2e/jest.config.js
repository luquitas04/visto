module.exports = {
  testEnvironment: 'node',
  globalSetup: '<rootDir>/src/support/global-setup.ts',
  roots: ['<rootDir>/src'],
  testRegex: '\\.e2e-spec\\.ts$',
  testTimeout: 30_000,
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }],
  },
};
