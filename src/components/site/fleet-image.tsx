import Image from "next/image";

import { fleetImageSources } from "@/lib/fleet-images";
import { cn } from "@/lib/utils";

/** Bundled fleet photos already have responsive variants: no cold image transform. */
export function FleetImage({ src, alt, sizes, className, priority = false }: {
  src: string;
  alt: string;
  sizes: string;
  className?: string;
  priority?: boolean;
}) {
  const local = fleetImageSources(src);
  if (!local) {
    // Preserve support for custom photos added through the admin fleet editor.
    return <Image src={src} alt={alt} sizes={sizes} className={className} fill fetchPriority={priority ? "high" : undefined} loading={priority ? "eager" : "lazy"} />;
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- local, pre-encoded WebP with an explicit responsive srcSet
    <img
      src={local.src}
      srcSet={local.srcSet}
      alt={alt}
      sizes={sizes}
      className={cn("absolute inset-0 size-full", className)}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
    />
  );
}
