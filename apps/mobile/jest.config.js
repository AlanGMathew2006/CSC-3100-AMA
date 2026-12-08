module.exports = {
  preset: "jest-expo",
  setupFiles: ["./jest.setup.js"],
  testPathIgnorePatterns: ["/node_modules/", "/dist/"],
  // Screen tests render whole screens; the first one in a file is slow on cold CI runners
  // (ProfileScreen's took over Jest's 5 s default there). A real hang still fails, after 30 s.
  testTimeout: 30000,
};
