import type { SVGProps } from "react";

function IconBase(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      focusable="false"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.9"
      viewBox="0 0 24 24"
      {...props}
    />
  );
}

export function MoreHorizontalIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <circle cx="6" cy="12" r="1.4" />
      <circle cx="12" cy="12" r="1.4" />
      <circle cx="18" cy="12" r="1.4" />
    </IconBase>
  );
}

export function CloseIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="m6 6 12 12" />
      <path d="m18 6-12 12" />
    </IconBase>
  );
}

export function UserIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="8.5" r="3.25" />
      <path d="M6.75 18.25c1.65-2.65 4.18-3.98 7.25-3.98 3.02 0 5.44 1.3 7 3.98" />
    </IconBase>
  );
}

export function MapIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="m3.75 6.25 4.75-1.75 7 2.5 4.75-1.75v12l-4.75 1.75-7-2.5-4.75 1.75z" />
      <path d="M8.5 4.5v12" />
      <path d="M15.5 7v12" />
    </IconBase>
  );
}

export function NavigationIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M4 11.25 20 4l-7.25 16-1.95-6.8z" />
    </IconBase>
  );
}

export function GlobeIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.25" />
      <path d="M3.9 12h16.2" />
      <path d="M12 3.75c2.3 2.2 3.45 4.94 3.45 8.25S14.3 18.05 12 20.25c-2.3-2.2-3.45-4.94-3.45-8.25S9.7 5.95 12 3.75Z" />
    </IconBase>
  );
}

export function PhoneIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M7.25 4.75h2.7l1.1 4-1.7 1.7a14.7 14.7 0 0 0 4.2 4.2l1.7-1.7 4 1.1v2.7c0 .83-.67 1.5-1.5 1.5-7.04 0-12.75-5.71-12.75-12.75 0-.83.67-1.5 1.5-1.5Z" />
    </IconBase>
  );
}

export function MailIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <rect height="12.5" rx="2.25" width="17" x="3.5" y="5.75" />
      <path d="m4.25 7 7.75 6 7.75-6" />
    </IconBase>
  );
}
