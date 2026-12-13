// Version the public directory when replacing an existing immutable asset.
const FLEET_IMAGES = new Set([
  "1663852408695-f57f4d75a536",
  "1638618164682-12b986ec2a75",
  "1626072557464-90403d788e8d",
  "1623869675781-80aa31012a5a",
  "1627395427294-d01af2f943ac",
  "1551817280-6d59c77ce1b8",
  "1650807486050-a142ea418b19",
  "1594978100646-ccd2ae32b711",
  "1551836989-b4622a17a792",
  "1630826362226-a509049bcdbf",
  "1624085568108-36410cfe4d24",
  "1610064094665-57e727e29f8b",
]);
const WIDTHS = [384, 640, 960, 1440] as const;

export function fleetImageSources(src: string) {
  const id = /^https:\/\/images\.unsplash\.com\/photo-([\w-]+)$/.exec(src)?.[1];
  if (!id || !FLEET_IMAGES.has(id)) return undefined;
  const path = (width: number) => `/fleet-v1/${id}-${width}.webp`;
  return { src: path(640), srcSet: WIDTHS.map((width) => `${path(width)} ${width}w`).join(", ") };
}
