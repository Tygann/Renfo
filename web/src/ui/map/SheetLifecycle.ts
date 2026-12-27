interface DisposableSheet {
  destroy: () => void;
}
let host: HTMLElement | null = null;
let controller: DisposableSheet | null = null;
export function installSheetHost(element: HTMLElement) {
  if (host && host !== element) throw new Error("Duplicate festival sheet host");
  host = element;
  return () => {
    if (host !== element) return;
    controller?.destroy();
    controller = null;
    host = null;
  };
}
export function mountSheetController<T extends DisposableSheet>(
  element: HTMLElement,
  factory: () => T,
): T {
  if (host !== element)
    throw new Error("Mobile sheet controller must attach to the React host");
  if (controller) return controller as T;
  const result = factory();
  controller = result;
  return result;
}
