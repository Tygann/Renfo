export const festivalQueryKeys = {
  all: ["festivals"] as const,
  feed: () => [...festivalQueryKeys.all, "feed"] as const,
};
