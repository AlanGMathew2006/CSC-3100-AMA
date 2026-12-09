// The functions of ../lib/api the Explore, detail and Saved screens call.
export const apiMock = () => ({
  api: {
    fetchMenu: jest.fn(),
    fetchMealTargets: jest.fn(),
    fetchSavedMeals: jest.fn(),
    saveMeal: jest.fn(),
    unsaveMeal: jest.fn(),
    fetchMealLogs: jest.fn(),
    logMeal: jest.fn(),
  },
});

// The functions of ../lib/api the Profile screens call (src/test/profile.tsx sets their answers).
export const profileApiMock = () => ({
  api: {
    fetchPreferences: jest.fn(),
    fetchProfile: jest.fn(),
    fetchGoals: jest.fn(),
    fetchLocations: jest.fn(),
    fetchMealLogs: jest.fn(),
    saveGoals: jest.fn(),
    updatePreferences: jest.fn(),
    updateProfile: jest.fn(),
  },
});
