import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { it } from "node:test";

import { fleetImageSources } from "../src/lib/fleet-images";
import { SEED_FLEET } from "../src/server/db/fleet";

it("has every responsive WebP for each seeded fleet photo", () => {
  for (const vehicle of SEED_FLEET) {
    const image = fleetImageSources(vehicle.photo);
    assert.ok(image, vehicle.photo);
    assert.ok(existsSync(`public${image.src}`));
    const variants = image.srcSet.split(", ");
    assert.equal(variants.length, 4);
    for (const variant of variants) assert.ok(existsSync(`public${variant.split(" ")[0]}`), variant);
  }
});

it("leaves dynamically added Unsplash or local pictures on the normal image path", () => {
  assert.equal(fleetImageSources("https://images.unsplash.com/photo-custom-id"), undefined);
  assert.equal(fleetImageSources("/vehicle-custom.webp"), undefined);
  assert.equal(fleetImageSources("https://example.com/photo-1627395427294-d01af2f943ac"), undefined);
});
