module.exports = {
  preset: '@react-native/jest-preset',
  testMatch: ['<rootDir>/__tests__/**/*.test.[jt]s?(x)'],
  moduleNameMapper: {
    '^@preeternal/react-native-cookie-manager$': '<rootDir>/../src/index.tsx',
  },
};
