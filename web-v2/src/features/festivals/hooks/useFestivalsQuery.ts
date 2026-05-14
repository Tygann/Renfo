import { useQuery } from "@tanstack/react-query";

import { getFestivals } from "@/features/festivals/api/getFestivals";
import { festivalQueryKeys } from "@/features/festivals/api/festivalQueryKeys";

export function useFestivalsQuery() {
  return useQuery({
    queryKey: festivalQueryKeys.feed(),
    queryFn: getFestivals,
  });
}
