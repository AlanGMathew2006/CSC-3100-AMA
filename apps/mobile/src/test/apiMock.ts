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
