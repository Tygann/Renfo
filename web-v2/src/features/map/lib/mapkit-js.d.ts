export {};

declare global {
  namespace mapkit {
    type MapColorScheme = string;

    class Annotation {
      clusteringIdentifier: string;
      coordinate: Coordinate;
      selected: boolean;
      subtitle: string;
      title: string;
    }

    interface InitOptions {
      authorizationCallback: (done: (token: string) => void) => void;
      language?: string;
    }

    function init(options: InitOptions): void;

    class Coordinate {
      constructor(latitude: number, longitude: number);
      latitude: number;
      longitude: number;
    }

    class CoordinateSpan {
      constructor(latitudeDelta: number, longitudeDelta: number);
      latitudeDelta: number;
      longitudeDelta: number;
    }

    class CoordinateRegion {
      constructor(center: Coordinate, span: CoordinateSpan);
      center: Coordinate;
      span: CoordinateSpan;
    }

    interface MarkerAnnotationConstructorOptions {
      color?: string;
      glyphText?: string;
      selected?: boolean;
      subtitle?: string;
      title?: string;
    }

    class MarkerAnnotation extends Annotation {
      constructor(
        coordinate: Coordinate,
        options?: MarkerAnnotationConstructorOptions,
      );
      color: string;
      glyphText: string;
    }

    interface MapConstructorOptions {
      isRotationEnabled?: boolean;
      showsMapTypeControl?: boolean;
      showsZoomControl?: boolean;
    }

    interface AnnotationEvent {
      annotation?: Annotation | null;
    }

    class Map {
      constructor(element: string | HTMLElement, options?: MapConstructorOptions);
      static ColorSchemes?: {
        Dark: MapColorScheme;
        Light: MapColorScheme;
      };
      colorScheme?: MapColorScheme;
      element: HTMLElement;
      region: CoordinateRegion;
      showsZoomControl: boolean;
      addAnnotation(annotation: MarkerAnnotation): void;
      addEventListener(
        type: "select",
        listener: (event: AnnotationEvent) => void,
      ): void;
      destroy(): void;
      removeAnnotation(annotation: MarkerAnnotation): void;
      removeEventListener(
        type: "select",
        listener: (event: AnnotationEvent) => void,
      ): void;
      setRegionAnimated(region: CoordinateRegion): void;
      showItems(items: MarkerAnnotation[]): void;
    }
  }

  interface Window {
    mapkit?: typeof mapkit;
  }
}
