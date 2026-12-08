// Screens read safe-area insets; tests have no native provider, so use the library's mock
// (all insets 0, 390x844 frame).
jest.mock("react-native-safe-area-context", () =>
  require("react-native-safe-area-context/jest/mock").default,
);

// expo-notifications needs the native module; tests get an in-memory stand-in. Permission starts
// "granted" (a test can change it with mockResolvedValue), and scheduled notifications are kept in
// `__scheduled` so tests can check what would fire.
jest.mock("expo-notifications", () => {
  const scheduled = new Map();
  return {
    __scheduled: scheduled,
    AndroidImportance: { DEFAULT: 3 },
    SchedulableTriggerInputTypes: { DATE: "date" },
    setNotificationHandler: jest.fn(),
    setNotificationChannelAsync: jest.fn(() => Promise.resolve(null)),
    getPermissionsAsync: jest.fn(() => Promise.resolve({ status: "granted" })),
    requestPermissionsAsync: jest.fn(() => Promise.resolve({ status: "granted" })),
    getAllScheduledNotificationsAsync: jest.fn(() =>
      Promise.resolve([...scheduled.entries()].map(([identifier, request]) => ({ identifier, ...request }))),
    ),
    cancelScheduledNotificationAsync: jest.fn((identifier) => {
      scheduled.delete(identifier);
      return Promise.resolve();
    }),
    scheduleNotificationAsync: jest.fn(({ identifier, content, trigger }) => {
      scheduled.set(identifier, { content, trigger });
      return Promise.resolve(identifier);
    }),
    useLastNotificationResponse: jest.fn(() => null),
  };
});
