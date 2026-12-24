interface MapInstance {
  destroy?: () => void;
}
interface MapOptions {
  showsCompass: unknown;
  showsZoomControl: boolean;
  showsUserLocationControl: boolean;
}
type MapFactory<T extends MapInstance> = new (id: string, options: MapOptions) => T;

/** MapKit owns only the children of this React-mounted host. */
export function createMapLifecycle() {
  let host: HTMLElement | null = null;
  let instance: MapInstance | null = null;
  function install(next: HTMLElement) {
    if (host && host !== next) throw new Error("Renfo map host mounted twice");
    host = next;
    return () => {
      if (host !== next) return;
      instance?.destroy?.();
      instance = null;
      host = null;
    };
  }
  function mount<T extends MapInstance>(factory: MapFactory<T>, options: MapOptions): T {
    if (!host) throw new Error("MapKit must wait for the React map host");
    if (instance) return instance as T;
    const created = new factory(host.id, options);
    instance = created;
    return created;
  }
  return { install, mount };
}
const lifecycle = createMapLifecycle();
export const installMapHost = lifecycle.install;
export const mountMapKit = lifecycle.mount;
