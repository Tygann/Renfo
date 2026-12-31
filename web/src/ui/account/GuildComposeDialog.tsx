import { useEffect, useRef, type ReactNode } from "react";

/** Native top-layer focus containment, without a second glass renderer. */
export function GuildComposeDialog({
  title,
  children,
  blocked,
  onCancel,
}: {
  title: string;
  children: ReactNode;
  blocked: boolean;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="guildComposeDialog"
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        if (!blocked) onCancel();
      }}
    >
      <h3>{title}</h3>
      {children}
    </dialog>
  );
}
