import type { Festival } from "@/features/festivals/types/festival";
import { FestivalMap } from "@/features/map/components/FestivalMap";

interface BrowseMapCanvasProps {
  festivals: Festival[];
  isLoading: boolean;
  selectedFestivalId: string | null;
  onOpenFestival: (festival: Festival) => void;
}

export function BrowseMapCanvas({
  festivals,
  isLoading,
  selectedFestivalId,
  onOpenFestival,
}: BrowseMapCanvasProps) {
  return (
    <FestivalMap
      festivals={festivals}
      isLoading={isLoading}
      layout="canvas"
      onSelectFestival={onOpenFestival}
      selectedFestivalId={selectedFestivalId}
    />
  );
}
