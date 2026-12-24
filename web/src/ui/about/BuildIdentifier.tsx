const validRevision = /^[0-9a-f]{20}$/;
const validBuildNumber = /^(?:[1-9]\d{0,11})(?:\.[1-9]\d{0,5})?$/;

export function formatBuildIdentifier(
  revision: string | null | undefined,
  number?: string | null,
) {
  return revision && validRevision.test(revision)
    ? `Build ${number && validBuildNumber.test(number) ? number : revision.slice(0, 10)}`
    : null;
}

function shellMeta(name: string) {
  return typeof document === "undefined"
    ? null
    : document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content;
}

export function AboutBuildIdentifier({
  revision = shellMeta("renfo-build"),
  number = shellMeta("renfo-build-number"),
}: {
  revision?: string | null;
  number?: string | null;
}) {
  const label = formatBuildIdentifier(revision, number);
  if (!label) return null;
  return (
    <p className="aboutBuildIdentifier" title={revision ?? undefined}>
      {label}
    </p>
  );
}
export function AboutBuildRevision({
  revision = shellMeta("renfo-build"),
  number = shellMeta("renfo-build-number"),
}: {
  revision?: string | null;
  number?: string | null;
}) {
  if (
    !revision ||
    !validRevision.test(revision) ||
    !number ||
    !validBuildNumber.test(number)
  )
    return null;
  return (
    <p className="aboutBuildRevision" title={revision}>
      Revision {revision.slice(0, 10)}
    </p>
  );
}
