module.exports = {
  test: {
    globals: true,
    include: ['tests/unit/**/*.test.js', 'tests/unit/**/*.test.mjs', 'tests/integration/**/*.test.js'],
    testTimeout: 15000,
    hookTimeout: 30000
  }
};
