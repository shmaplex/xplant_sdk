import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_BULK_DELETE, XPlantClient, XPlantError } from "./index.js";
import { fakeXPlant, V1_ENDPOINTS, type FakeXPlant } from "./testing/fake-xplant.js";

/**
 * Every public SDK method, called once against a server that only answers
 * paths the real API actually exposes.
 *
 * This is the test the 0.1.x suite was missing. Five methods called routes that
 * had never been implemented and shipped anyway, because the old fetch stub
 * returned 200 for any URL — so nothing in CI could tell a working call from a
 * 404. Here a path absent from `v1-surface.json` returns 404 and the SDK throws,
 * which fails the test.
 *
 * Add a method to the SDK and it must be added here too; a resource method with
 * no entry in this table is a method nobody has proven reaches the API.
 */

const BASE_URL = "https://api.test";
const DEVICE_TOKEN = "xpd_live_contract";
const DEVICE_ID = "d1";

const client = (options: { fetch?: typeof fetch; retry?: boolean | object } = {}) =>
  new XPlantClient({ apiKey: "xpk_live_contract", baseUrl: BASE_URL, ...options });

afterEach(() => {
  vi.unstubAllGlobals();
});

interface Invocation {
  name: string;
  expect: string;
  call: (c: XPlantClient, options?: { idempotencyKey?: string }) => Promise<unknown>;
  /** Payload the route returns, when the method needs a specific one. */
  response?: unknown;
}

/** One invocation per public method, with the route it is expected to reach. */
const INVOCATIONS: Invocation[] = [
  { name: "me.get", expect: "GET /api/v1/me", call: (c) => c.me.get() },
  { name: "workspaces.list", expect: "GET /api/v1/workspaces", call: (c) => c.workspaces.list() },
  { name: "members.list", expect: "GET /api/v1/members", call: (c) => c.members.list() },
  {
    name: "customFieldDefinitions.list",
    expect: "GET /api/v1/custom-field-definitions",
    call: (c) => c.customFieldDefinitions.list({ entity_type: "explant" }),
  },
  {
    name: "customFieldDefinitions.create",
    expect: "POST /api/v1/custom-field-definitions",
    call: (c, o) =>
      c.customFieldDefinitions.create(
        { entity_type: "explant_media_link", key: "rating", label: "Rating", field_type: "select", select_options: ["A", "B"] },
        o,
      ),
  },

  { name: "plants.list", expect: "GET /api/v1/plants", call: (c) => c.plants.list({ limit: 10 }) },
  { name: "plants.get", expect: "GET /api/v1/plants/{id}", call: (c) => c.plants.get("p1") },
  {
    name: "plants.findByExternalId",
    expect: "GET /api/v1/plants",
    call: (c) => c.plants.findByExternalId("LINE-0412"),
  },
  {
    name: "plants.create",
    expect: "POST /api/v1/plants",
    call: (c, o) => c.plants.create({ species: "Alocasia zebrina", external_id: "LINE-0412" }, o),
  },
  {
    name: "plants.update",
    expect: "PATCH /api/v1/plants/{id}",
    call: (c, o) => c.plants.update("p1", { status: "in_culture" }, o),
  },
  {
    name: "plants.delete",
    expect: "DELETE /api/v1/plants/{id}",
    call: (c, o) => c.plants.delete("p1", { reason: "Duplicate import" }, o),
  },
  {
    name: "plants.bulkDelete",
    expect: "POST /api/v1/plants/bulk-delete",
    call: (c, o) => c.plants.bulkDelete({ ids: ["p1", "p2"], reason: "Trial data" }, o),
  },

  { name: "crosses.list", expect: "GET /api/v1/crosses", call: (c) => c.crosses.list({ limit: 10 }) },
  { name: "crosses.get", expect: "GET /api/v1/crosses/{id}", call: (c) => c.crosses.get("x1") },
  {
    name: "crosses.findByCode",
    expect: "GET /api/v1/crosses",
    call: (c) => c.crosses.findByCode("X-2026-014"),
  },
  {
    name: "crosses.create",
    expect: "POST /api/v1/crosses",
    call: (c, o) =>
      c.crosses.create({ cross_code: "X-2026-014", seed_parent_plant_id: "p1", pollen_parent_label: "Rex" }, o),
  },
  {
    name: "crosses.update",
    expect: "PATCH /api/v1/crosses/{id}",
    call: (c, o) => c.crosses.update("x1", { capsule_harvest_kind: "green_pod" }, o),
  },
  {
    name: "crosses.linkProgeny",
    expect: "POST /api/v1/crosses/{id}/progeny",
    call: (c, o) => c.crosses.linkProgeny("x1", "p9", o),
  },
  {
    name: "crosses.unlinkProgeny",
    expect: "DELETE /api/v1/crosses/{id}/progeny/{plantId}",
    call: (c, o) => c.crosses.unlinkProgeny("x1", "p9", o),
  },

  { name: "explantTypes.list", expect: "GET /api/v1/explant-types", call: (c) => c.explantTypes.list() },
  {
    name: "explants.delete",
    expect: "DELETE /api/v1/explants/{id}",
    call: (c, o) => c.explants.delete("e1", undefined, o),
  },
  {
    name: "explants.bulkDelete",
    expect: "POST /api/v1/explants/bulk-delete",
    call: (c, o) => c.explants.bulkDelete({ ids: ["e1"] }, o),
  },
  {
    name: "explants.listMediaLinks",
    expect: "GET /api/v1/explants/{id}/media-links",
    call: (c) => c.explants.listMediaLinks("e1", { limit: 10 }),
  },
  {
    name: "explants.createMediaLink",
    expect: "POST /api/v1/explants/{id}/media-links",
    call: (c, o) =>
      c.explants.createMediaLink("e1", { media_recipe_id: "m1", vessel_count: 12, custom_fields: { rating: "A" } }, o),
  },
  {
    name: "explants.updateMediaLink",
    expect: "PATCH /api/v1/explants/{id}/media-links/{linkId}",
    call: (c, o) => c.explants.updateMediaLink("e1", "l1", { plantlet_count: 48 }, o),
  },
  {
    name: "explants.removeMediaLink",
    expect: "DELETE /api/v1/explants/{id}/media-links/{linkId}",
    call: (c, o) => c.explants.removeMediaLink("e1", "l1", o),
  },
  {
    name: "explants.create",
    expect: "POST /api/v1/explants",
    call: (c, o) => c.explants.create({ label: "B-2026-114", plant_id: "p1" }, o),
  },
  {
    name: "explants.update",
    expect: "PATCH /api/v1/explants/{id}",
    call: (c, o) => c.explants.update("e1", { status: "needs_subculture" }, o),
  },
  {
    name: "explants.list",
    expect: "GET /api/v1/explants",
    call: (c) => c.explants.list({ limit: 10 }),
  },
  { name: "explants.get", expect: "GET /api/v1/explants/{id}", call: (c) => c.explants.get("e1") },
  {
    name: "explants.findByExternalId",
    expect: "GET /api/v1/explants",
    call: (c) => c.explants.findByExternalId("LINE-0412"),
  },

  {
    name: "stages.list",
    expect: "GET /api/v1/stages",
    call: (c) => c.stages.list({ explant_id: "e1" }),
  },
  {
    name: "stages.advance",
    expect: "POST /api/v1/stages",
    call: (c, o) => c.stages.advance({ explant_id: "e1", stage: "rooting" }, o),
  },
  {
    name: "transfers.list",
    expect: "GET /api/v1/transfers",
    call: (c) => c.transfers.list({ plant_id: "p1" }),
  },
  {
    name: "transfers.create",
    expect: "POST /api/v1/transfers",
    call: (c, o) =>
      c.transfers.create(
        { explant_id: "e1", to_location: "Shelf 3", status: "pending", custom_fields: { media_batch: "MB-0915" } },
        o,
      ),
  },
  {
    name: "events.list",
    expect: "GET /api/v1/events",
    call: (c) => c.events.list({ entity: "plant" }),
  },

  {
    name: "tasks.list",
    expect: "GET /api/v1/tasks",
    call: (c) => c.tasks.list({ status: "todo" }),
  },
  { name: "tasks.get", expect: "GET /api/v1/tasks/{id}", call: (c) => c.tasks.get("t1") },
  {
    name: "tasks.create",
    expect: "POST /api/v1/tasks",
    call: (c, o) =>
      c.tasks.create({ title: "Subculture B-2026-114", category: "other", category_label: "Grafting" }, o),
  },
  {
    name: "tasks.update",
    expect: "PATCH /api/v1/tasks/{id}",
    call: (c, o) => c.tasks.update("t1", { priority: "high" }, o),
  },
  {
    name: "taskDemand.list",
    expect: "GET /api/v1/tasks/demand",
    call: (c) => c.taskDemand.list({ genus: "Alocasia" }),
  },
  {
    name: "taskDemand.record",
    expect: "POST /api/v1/tasks/demand",
    call: (c, o) =>
      c.taskDemand.record({ genus: "Alocasia", demand_score: 10, source: "test" }, o),
  },

  { name: "sops.list", expect: "GET /api/v1/sops", call: (c) => c.sops.list() },
  { name: "sops.get", expect: "GET /api/v1/sops/{id}", call: (c) => c.sops.get("s1") },
  {
    name: "sopRuns.start",
    expect: "POST /api/v1/sop-runs",
    call: (c, o) => c.sopRuns.start({ sop_id: "s1", batch_code: "B-2026-114" }, o),
  },
  { name: "sopRuns.get", expect: "GET /api/v1/sop-runs/{id}", call: (c) => c.sopRuns.get("r1") },
  {
    name: "sopRuns.listEvents",
    expect: "GET /api/v1/sop-runs/{id}/events",
    call: (c) => c.sopRuns.listEvents("r1", { limit: 50 }),
  },
  {
    name: "sopRuns.complete",
    expect: "POST /api/v1/sop-runs/{id}/complete",
    call: (c, o) => c.sopRuns.complete("r1", { outcome: "completed", notes: "All jars sealed" }, o),
  },
  {
    name: "sopRuns.recordStepEvent",
    expect: "POST /api/v1/sop-runs/{id}/steps/{stepId}/events",
    call: (c, o) => c.sopRuns.recordStepEvent("r1", "step-1", { event_type: "confirmed" }, o),
  },
  {
    name: "sopRuns.recordMeasurement",
    expect: "POST /api/v1/sop-runs/{id}/steps/{stepId}/measurements",
    call: (c, o) =>
      c.sopRuns.recordMeasurement("r1", "step-2", { metric: "ph", value: 5.7, unit: "pH" }, o),
  },

  {
    name: "labels.resolve",
    expect: "GET /api/v1/labels/resolve",
    call: (c) => c.labels.resolve("XP-0001"),
  },
  {
    name: "labels.recordScan",
    expect: "POST /api/v1/label-scans",
    call: (c, o) => c.labels.recordScan({ barcode: "XP-0001", context: "Shelf 3" }, o),
  },

  { name: "devices.list", expect: "GET /api/v1/devices", call: (c) => c.devices.list() },
  {
    // There is no `GET /api/v1/devices/{id}` on the server, so this lists and
    // filters client-side. The response therefore has to contain the device,
    // or the SDK raises its own 404 before the route is ever in question.
    name: "devices.get",
    expect: "GET /api/v1/devices",
    call: (c) => c.devices.get(DEVICE_ID),
    response: [{ id: DEVICE_ID, name: "Shelf 3" }],
  },
  {
    name: "devices.register",
    expect: "POST /api/v1/devices",
    call: (c, o) => c.devices.register({ name: "Shelf 3" }, o),
  },
  {
    name: "devices.heartbeat",
    expect: "POST /api/v1/devices/{deviceId}/heartbeat",
    call: (c, o) => c.devices.heartbeat(DEVICE_ID, undefined, o),
  },
  {
    name: "devices.recordEvent",
    expect: "POST /api/v1/device-events",
    call: (c, o) => c.devices.recordEvent({ device_id: DEVICE_ID, event_type: "alert" }, o),
  },
  {
    name: "devices.createToken",
    expect: "POST /api/v1/devices/{deviceId}/tokens",
    call: (c, o) => c.devices.createToken(DEVICE_ID, { name: "shelf-3" }, o),
  },
  {
    name: "devices.revokeToken",
    expect: "DELETE /api/v1/devices/{deviceId}/tokens/{tokenId}",
    call: (c, o) => c.devices.revokeToken(DEVICE_ID, "tok1", o),
  },
  {
    name: "devices.listTokens",
    expect: "GET /api/v1/devices/{deviceId}/tokens",
    call: (c) => c.devices.listTokens(DEVICE_ID),
  },

  {
    name: "sensorReadings.list",
    expect: "GET /api/v1/sensor-readings",
    call: (c) => c.sensorReadings.list({ device_id: DEVICE_ID }),
  },
  {
    name: "sensorReadings.create",
    expect: "POST /api/v1/sensor-readings",
    call: (c, o) =>
      c.sensorReadings.create(
        { device_id: DEVICE_ID, type: "temperature", value: 22.5, unit: "C" },
        o,
      ),
  },
  {
    name: "sensorReadings.createBatch",
    expect: "POST /api/v1/sensor-readings",
    call: (c, o) =>
      c.sensorReadings.createBatch(
        [
          {
            device_id: DEVICE_ID,
            type: "humidity",
            value: 71,
            unit: "%",
            recorded_at: "2026-09-25T00:00:00Z",
            external_id: "d1-humidity-20260925T0000",
          },
        ],
        o,
      ),
  },

  {
    name: "contaminations.list",
    expect: "GET /api/v1/contaminations",
    call: (c) => c.contaminations.list({ status: "active" }),
  },
  {
    name: "contaminations.get",
    expect: "GET /api/v1/contaminations/{id}",
    call: (c) => c.contaminations.get("x1"),
  },
  {
    name: "contaminations.create",
    expect: "POST /api/v1/contaminations",
    call: (c, o) =>
      c.contaminations.create({ explant_id: "e1", type: "fungal", issue: "White fuzz at the media line" }, o),
  },
  {
    name: "comments.list",
    expect: "GET /api/v1/comments",
    call: (c) => c.comments.list({ entity_type: "explant", entity_id: "e1" }),
  },
  {
    name: "comments.create",
    expect: "POST /api/v1/comments",
    call: (c, o) =>
      c.comments.create({ entity_type: "explant", entity_id: "e1", body: "Moved to shelf 3" }, o),
  },
  {
    name: "assets.list",
    expect: "GET /api/v1/assets",
    call: (c) => c.assets.list({ target: "explant", target_id: "e1" }),
  },
  { name: "assets.get", expect: "GET /api/v1/assets/{id}", call: (c) => c.assets.get("a1") },
  {
    name: "assets.create",
    expect: "POST /api/v1/assets",
    call: (c, o) =>
      c.assets.create(
        { target: "explant", target_id: "e1", image_url: "https://example.com/jar-12.jpg" },
        o,
      ),
  },
  { name: "mediaRecipes.list", expect: "GET /api/v1/media-recipes", call: (c) => c.mediaRecipes.list() },
  {
    name: "mediaRecipes.get",
    expect: "GET /api/v1/media-recipes/{id}",
    call: (c) => c.mediaRecipes.get("m1"),
  },
  {
    name: "mediaRecipes.create",
    expect: "POST /api/v1/media-recipes",
    call: (c, o) =>
      c.mediaRecipes.create(
        { title: "MS + 2 mg/L BAP", components: [{ name: "MS basal salts", qty: "4.4", unit: "g/L" }] },
        o,
      ),
  },
  {
    name: "mediaRecipes.update",
    expect: "PATCH /api/v1/media-recipes/{id}",
    call: (c, o) => c.mediaRecipes.update("m1", { status: "archived" }, o),
  },
  { name: "equipment.list", expect: "GET /api/v1/equipment", call: (c) => c.equipment.list() },
  { name: "equipment.get", expect: "GET /api/v1/equipment/{id}", call: (c) => c.equipment.get("eq1") },
  {
    name: "equipment.listEvents",
    expect: "GET /api/v1/equipment/{id}/events",
    call: (c) => c.equipment.listEvents("eq1", { kind: "calibration" }),
  },
  {
    name: "pricing.listCultureLines",
    expect: "GET /api/v1/pricing/culture-lines",
    call: (c) => c.pricing.listCultureLines(),
  },
  {
    name: "pricing.listEvents",
    expect: "GET /api/v1/pricing/events",
    call: (c) => c.pricing.listEvents({ plant_id: "p1" }),
  },
  {
    name: "commerce.listOrderLines",
    expect: "GET /api/v1/commerce/order-lines",
    call: (c) => c.commerce.listOrderLines({ from: "2026-09-01T00:00:00Z" }),
  },
  {
    name: "commerce.getSellThrough",
    expect: "GET /api/v1/commerce/sell-through",
    call: (c) => c.commerce.getSellThrough({ from: "2026-07-01T00:00:00Z" }),
  },
  {
    // Not an endpoint of its own: a device-side queue that posts through
    // createBatch(). Closing it sends what was added.
    name: "sensorReadings.buffer",
    expect: "POST /api/v1/sensor-readings",
    call: async (c) => {
      const buffer = c.sensorReadings.buffer({ flushIntervalMs: 0, onError: () => {} });
      buffer.add({ device_id: DEVICE_ID, type: "co2", value: 800, unit: "ppm" });
      await buffer.close();
    },
  },

  {
    name: "equipment.recordEvent",
    expect: "POST /api/v1/equipment/{id}/events",
    call: (c, o) =>
      c.equipment.recordEvent("eq1", { kind: "calibration", outcome: "pass_after_adjustment" }, o),
  },
];

const ENDPOINTS = new Map(V1_ENDPOINTS.map((e) => [`${e.method} ${e.path}`, e]));
const isWrite = (invocation: Invocation) => !invocation.expect.startsWith("GET ");

function serverFor(invocation: Invocation, options: Parameters<typeof fakeXPlant>[0] = {}) {
  return fakeXPlant({
    ...options,
    responses: { [invocation.expect]: invocation.response ?? [] },
  });
}

/** A fetch that fails the first `failures` attempts at the network, then reaches `server`. */
function flaky(server: FakeXPlant, failures = 1) {
  const attempts: Array<Record<string, string>> = [];
  let remaining = failures;
  const fetchImpl = ((input: string, init: RequestInit = {}) => {
    attempts.push({ ...(init.headers as Record<string, string>) });
    if (remaining > 0) {
      remaining -= 1;
      return Promise.reject(new TypeError("fetch failed"));
    }
    return server.fetch(input, init);
  }) as unknown as typeof fetch;
  return { fetch: fetchImpl, attempts };
}

describe("every SDK method reaches a route that exists", () => {
  for (const invocation of INVOCATIONS) {
    it(`${invocation.name} -> ${invocation.expect}`, async () => {
      const server = serverFor(invocation);
      vi.stubGlobal("fetch", server.fetch);

      // A 404 or 405 from the fake surfaces as XPlantError, so this assertion
      // is what proves the path is real — not a string comparison against the
      // URL the SDK happened to build.
      await invocation.call(client());

      const call = server.calls[server.calls.length - 1];
      expect(call?.matched).not.toBeNull();
      expect(`${call?.matched?.method} ${call?.matched?.path}`).toBe(invocation.expect);
    });
  }

  it("covers every method the client exposes", () => {
    // Guards the table above from silently going stale when a resource gains a
    // method — an untested method is exactly how the 0.1.x defects shipped.
    // Resources are found by walking the client's getters, so a new resource
    // is covered by this check the moment it is added.
    const c = client();
    const resources = Object.entries(Object.getOwnPropertyDescriptors(XPlantClient.prototype))
      .filter(([, descriptor]) => typeof descriptor.get === "function")
      .map(([name]) => [name, (c as unknown as Record<string, unknown>)[name]] as const)
      .filter(([, value]) => value?.constructor?.name.endsWith("Resource"));

    expect(resources.length).toBeGreaterThanOrEqual(25);

    const exposed = resources.flatMap(([name, resource]) =>
      Object.getOwnPropertyNames(Object.getPrototypeOf(resource))
        .filter((m) => m !== "constructor")
        .map((m) => `${name}.${m}`),
    );

    const tested = new Set(INVOCATIONS.map((i) => i.name));
    expect(exposed.filter((m) => !tested.has(m))).toEqual([]);
  });
});

/**
 * The block above proves every SDK method reaches a route that's really there.
 * It cannot prove the opposite: a route with no SDK method is invisible to it
 * by construction, which is how the SDK once fell ten endpoints behind the API.
 *
 * KNOWN_UNCOVERED is an explicit allowlist, not an escape hatch: implement the
 * method, or name the endpoint here with the reason. Currently empty.
 */
describe("every route in the vendored surface is reachable by some SDK method", () => {
  const KNOWN_UNCOVERED: string[] = [];

  it("covers every endpoint except an explicit, explained allowlist", () => {
    const implemented = new Set(INVOCATIONS.map((i) => i.expect));
    const uncovered = [...ENDPOINTS.keys()].filter((key) => !implemented.has(key));
    expect(uncovered.sort()).toEqual([...KNOWN_UNCOVERED].sort());
  });

  it("never allowlists an endpoint the SDK already implements", () => {
    const implemented = new Set(INVOCATIONS.map((i) => i.expect));
    for (const key of KNOWN_UNCOVERED) {
      expect(implemented.has(key)).toBe(false);
    }
  });
});

/**
 * Whether the SDK may resend a write after a network failure is a property of
 * the endpoint — does it replay a repeated `Idempotency-Key`? — and the
 * manifest records it. These tests read that flag rather than a list kept in
 * this repo, so an endpoint gaining or losing replay fails here until the SDK
 * matches.
 */
describe("retries follow the manifest's idempotency flag", () => {
  for (const invocation of INVOCATIONS) {
    const endpoint = ENDPOINTS.get(invocation.expect);
    if (!endpoint) continue;

    if (!isWrite(invocation)) {
      it(`${invocation.name} (read) is resent after a network failure`, async () => {
        const { fetch, attempts } = flaky(serverFor(invocation));
        await invocation.call(client({ fetch, retry: { baseDelayMs: 0 } }));
        expect(attempts).toHaveLength(2);
      });
      continue;
    }

    if (endpoint.idempotent) {
      it(`${invocation.name} is resent under the same Idempotency-Key`, async () => {
        const { fetch, attempts } = flaky(serverFor(invocation));
        await invocation.call(client({ fetch, retry: { baseDelayMs: 0 } }));

        expect(attempts).toHaveLength(2);
        const key = attempts[0]["Idempotency-Key"];
        expect(key).toMatch(/^[A-Za-z0-9._:~-]{8,255}$/);
        expect(attempts[1]["Idempotency-Key"]).toBe(key);
      });

      it(`${invocation.name} runs once when the same key is sent twice`, async () => {
        const server = serverFor(invocation);
        const c = client({ fetch: server.fetch });

        await invocation.call(c, { idempotencyKey: "contract-replay-0001" });
        await invocation.call(c, { idempotencyKey: "contract-replay-0001" });

        expect(server.calls.map((call) => call.replayed)).toEqual([false, true]);
      });
    } else {
      it(`${invocation.name} is not resent after a network failure`, async () => {
        // The endpoint ignores Idempotency-Key, so a resend could store the
        // write twice. The SDK surfaces the failure instead.
        const { fetch, attempts } = flaky(serverFor(invocation));
        await expect(
          invocation.call(client({ fetch, retry: { baseDelayMs: 0 } })),
        ).rejects.toThrow("fetch failed");
        expect(attempts).toHaveLength(1);
      });
    }
  }
});

describe("device tokens reach only the endpoints that accept them", () => {
  const deviceClient = (fetchImpl: typeof fetch) =>
    new XPlantClient({ deviceToken: DEVICE_TOKEN, baseUrl: BASE_URL, fetch: fetchImpl });

  for (const invocation of INVOCATIONS) {
    const endpoint = ENDPOINTS.get(invocation.expect);
    if (!endpoint) continue;

    if (endpoint.auth === "workspace_key_or_device_token") {
      it(`${invocation.name} accepts a device token for its own device`, async () => {
        const server = serverFor(invocation, { deviceTokens: { [DEVICE_TOKEN]: DEVICE_ID } });
        await invocation.call(deviceClient(server.fetch));
        expect(server.calls[0].headers.authorization).toBe(`Bearer ${DEVICE_TOKEN}`);
      });
    } else {
      it(`${invocation.name} refuses a device token`, async () => {
        const server = serverFor(invocation, { deviceTokens: { [DEVICE_TOKEN]: DEVICE_ID } });
        const err = await invocation.call(deviceClient(server.fetch)).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(XPlantError);
        expect((err as XPlantError).status).toBe(403);
        expect((err as XPlantError).code).toBe("DEVICE_TOKEN_NOT_ACCEPTED");
      });
    }
  }

  it("refuses a device token writing about another device", async () => {
    const server = fakeXPlant({ deviceTokens: { [DEVICE_TOKEN]: DEVICE_ID } });
    const device = deviceClient(server.fetch);

    const err = await device.sensorReadings
      .createBatch([
        { device_id: DEVICE_ID, type: "temperature", value: 21, unit: "C" },
        { device_id: "d2", type: "temperature", value: 21, unit: "C" },
      ])
      .catch((e: unknown) => e);

    expect((err as XPlantError).status).toBe(403);
    expect((err as XPlantError).code).toBe("DEVICE_TOKEN_WRONG_DEVICE");
  });
});

describe("the SDK sends what the routes read", () => {
  it("looks up an external id with the route's camelCase parameter", async () => {
    const server = fakeXPlant({ responses: { "GET /api/v1/plants": [] } });
    const found = await client({ fetch: server.fetch }).plants.findByExternalId("LINE-0412");

    expect(found).toBeNull();
    expect(server.calls[0].query.get("externalId")).toBe("LINE-0412");
  });

  it("looks up a cross code with the route's camelCase parameter", async () => {
    const server = fakeXPlant({ responses: { "GET /api/v1/crosses": [] } });
    const found = await client({ fetch: server.fetch }).crosses.findByCode("X-2026-014");

    expect(found).toBeNull();
    expect(server.calls[0].query.get("crossCode")).toBe("X-2026-014");
  });

  it("names the kind of record when it lists custom field definitions", async () => {
    const server = fakeXPlant({ responses: { "GET /api/v1/custom-field-definitions": [] } });
    await client({ fetch: server.fetch }).customFieldDefinitions.list({ entity_type: "explant_media_link" });

    expect(server.calls[0].query.get("entity_type")).toBe("explant_media_link");
  });

  it("links progeny by the plant's id in the body, and unlinks by the path", async () => {
    const server = fakeXPlant();
    const c = client({ fetch: server.fetch });
    await c.crosses.linkProgeny("x1", "p9");
    await c.crosses.unlinkProgeny("x1", "p9");

    expect(server.calls[0].path).toBe("/api/v1/crosses/x1/progeny");
    expect(server.calls[0].body).toEqual({ plant_id: "p9" });
    expect(server.calls[1].path).toBe("/api/v1/crosses/x1/progeny/p9");
    expect(server.calls[1].body).toBeNull();
  });

  it("sends a delete's reason as its body, and no body without one", async () => {
    // The routes refuse a field they do not take, so the body carries the
    // reason and nothing else.
    const server = fakeXPlant();
    const c = client({ fetch: server.fetch });
    await c.plants.delete("p1");
    await c.plants.delete("p1", { reason: "Duplicate import" });
    await c.explants.delete("e1", {});
    await c.explants.delete("e1", { reason: "Contaminated" });

    expect(server.calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "DELETE /api/v1/plants/p1",
      "DELETE /api/v1/plants/p1",
      "DELETE /api/v1/explants/e1",
      "DELETE /api/v1/explants/e1",
    ]);
    expect(server.calls.map((call) => call.body)).toEqual([
      null,
      { reason: "Duplicate import" },
      null,
      { reason: "Contaminated" },
    ]);
  });

  it("sends a bulk delete's ids and reason as given", async () => {
    const server = fakeXPlant();
    await client({ fetch: server.fetch }).explants.bulkDelete({ ids: ["e1", "e2"], reason: "Trial data" });

    expect(server.calls[0].path).toBe("/api/v1/explants/bulk-delete");
    expect(server.calls[0].body).toEqual({ ids: ["e1", "e2"], reason: "Trial data" });
  });

  it("refuses a bulk delete of no ids, or more than 200, before sending it", async () => {
    const server = fakeXPlant();
    const c = client({ fetch: server.fetch });
    const tooMany = Array.from({ length: MAX_BULK_DELETE + 1 }, (_, i) => `id-${i}`);

    await expect(c.plants.bulkDelete({ ids: [] })).rejects.toBeInstanceOf(RangeError);
    await expect(c.plants.bulkDelete({ ids: tooMany })).rejects.toBeInstanceOf(RangeError);
    await expect(c.explants.bulkDelete({ ids: [] })).rejects.toBeInstanceOf(RangeError);
    await expect(c.explants.bulkDelete({ ids: tooMany })).rejects.toBeInstanceOf(RangeError);
    expect(server.calls).toHaveLength(0);

    await c.plants.bulkDelete({ ids: tooMany.slice(0, MAX_BULK_DELETE) });
    expect(server.calls).toHaveLength(1);
  });

  it("addresses a media link under its explant, and sends only the fields given", async () => {
    const server = fakeXPlant();
    const c = client({ fetch: server.fetch });
    await c.explants.createMediaLink("e1", { media_recipe_id: "m1", custom_fields: { rating: "A" } });
    await c.explants.updateMediaLink("e1", "l1", { vessel_count: null });
    await c.explants.removeMediaLink("e1", "l1");

    expect(server.calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "POST /api/v1/explants/e1/media-links",
      "PATCH /api/v1/explants/e1/media-links/l1",
      "DELETE /api/v1/explants/e1/media-links/l1",
    ]);
    expect(server.calls[0].body).toEqual({ media_recipe_id: "m1", custom_fields: { rating: "A" } });
    expect(server.calls[1].body).toEqual({ vessel_count: null });
    expect(server.calls[2].body).toBeNull();
  });

  it("pages an explant's media links by the cursor the API returns", async () => {
    const seen: string[] = [];
    const paged = ((input: string) => {
      const url = new URL(input);
      seen.push(`${url.pathname}${url.search}`);
      const body =
        url.searchParams.get("cursor") === "c2"
          ? { ok: true, data: [{ id: "l3" }], meta: { next_cursor: null } }
          : { ok: true, data: [{ id: "l1" }, { id: "l2" }], meta: { next_cursor: "c2" } };
      return Promise.resolve(new Response(JSON.stringify(body)));
    }) as unknown as typeof fetch;

    const ids: string[] = [];
    for await (const link of client({ fetch: paged }).explants.listMediaLinks("e1", { limit: 2 })) {
      ids.push(link.id);
    }

    expect(ids).toEqual(["l1", "l2", "l3"]);
    expect(seen).toEqual([
      "/api/v1/explants/e1/media-links?limit=2",
      "/api/v1/explants/e1/media-links?limit=2&cursor=c2",
    ]);
  });

  it("wraps a batch of readings in the bulk envelope", async () => {
    const server = fakeXPlant();
    await client({ fetch: server.fetch }).sensorReadings.createBatch([
      { device_id: DEVICE_ID, type: "ph", value: 5.8, unit: "pH", timestamp: "2026-09-25T00:00:00Z" },
    ]);

    expect(server.calls[0].body).toEqual({
      readings: [
        { device_id: DEVICE_ID, type: "ph", value: 5.8, unit: "pH", recorded_at: "2026-09-25T00:00:00Z" },
      ],
    });
  });

  it("resolves a duplicate single reading with the reading already stored", async () => {
    // A resent reading (same device, external_id and recorded_at) is stored
    // once. The API answers the repeat with the stored reading and
    // meta.duplicate; older versions answered { ok: true } with no data.
    const reading = {
      device_id: DEVICE_ID,
      type: "ph" as const,
      value: 5.8,
      unit: "pH",
      recorded_at: "2026-09-25T00:00:00Z",
      external_id: "gw1-ph-20260925T0000",
    };
    const answer = (body: unknown) =>
      (() => Promise.resolve(new Response(JSON.stringify(body), { status: 201 }))) as unknown as typeof fetch;

    const stored = { id: "r1", ...reading };
    await expect(
      client({ fetch: answer({ ok: true, data: stored, meta: { duplicate: true } }) }).sensorReadings.create(reading),
    ).resolves.toEqual(stored);
    await expect(client({ fetch: answer({ ok: true }) }).sensorReadings.create(reading)).resolves.toBeNull();
  });

  it("sends a device event's external_id so a retry is stored once", async () => {
    const server = fakeXPlant();
    await client({ fetch: server.fetch }).devices.recordEvent({
      device_id: DEVICE_ID,
      event_type: "alert",
      external_id: "shelf-3-alert-0142",
    });
    expect(server.calls[0].body).toMatchObject({ external_id: "shelf-3-alert-0142" });
  });

  it("returns a run's whole evidence trail from sopRuns.get(), following the events cursor", async () => {
    const seen: string[] = [];
    const paged = ((input: string) => {
      const url = new URL(input);
      seen.push(`${url.pathname}${url.search}`);
      if (url.pathname.endsWith("/events")) {
        const cursor = url.searchParams.get("cursor");
        const body =
          cursor === "e50"
            ? { ok: true, data: [{ id: "ev50" }, { id: "ev51" }], meta: { next_cursor: "e52" } }
            : { ok: true, data: [{ id: "ev52" }], meta: { next_cursor: null } };
        return Promise.resolve(new Response(JSON.stringify(body)));
      }
      const first = Array.from({ length: 50 }, (_, i) => ({ id: `ev${i}` }));
      return Promise.resolve(
        new Response(
          JSON.stringify({ ok: true, data: { id: "r1", events: first }, meta: { events_next_cursor: "e50" } }),
        ),
      );
    }) as unknown as typeof fetch;

    const run = await client({ fetch: paged }).sopRuns.get("r1");

    expect(run.events).toHaveLength(53);
    expect(run.events[52]).toEqual({ id: "ev52" });
    expect(seen).toEqual([
      "/api/v1/sop-runs/r1",
      "/api/v1/sop-runs/r1/events?limit=200&cursor=e50",
      "/api/v1/sop-runs/r1/events?limit=200&cursor=e52",
    ]);
  });

  it("makes one request for a run whose trail fits in the first page", async () => {
    let calls = 0;
    const single = (() => {
      calls += 1;
      return Promise.resolve(
        new Response(JSON.stringify({ ok: true, data: { id: "r1", events: [] }, meta: { events_next_cursor: null } })),
      );
    }) as unknown as typeof fetch;
    await client({ fetch: single }).sopRuns.get("r1");
    expect(calls).toBe(1);
  });

  it("hands back sopRuns.start()'s training warning, and null without one", async () => {
    const answer = (meta?: unknown) =>
      (() =>
        Promise.resolve(
          new Response(JSON.stringify({ ok: true, data: { id: "run1" }, ...(meta ? { meta } : {}) }), {
            status: 201,
          }),
        )) as unknown as typeof fetch;

    const warned = await client({
      fetch: answer({ training_warning: { qualification: "expiring", expires_on: "2026-10-20" } }),
    }).sopRuns.start({ sop_id: "s1" });
    expect(warned.id).toBe("run1");
    expect(warned.trainingWarning).toEqual({ qualification: "expiring", expires_on: "2026-10-20" });

    const plain = await client({ fetch: answer() }).sopRuns.start({ sop_id: "s1" });
    expect(plain.trainingWarning).toBeNull();
  });

  it("hands back plants.create()'s warning when the first stage could not be set", async () => {
    const partly = (() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            ok: true,
            data: { id: "p1", name: "Alocasia zebrina" },
            meta: { warning: "Plant saved, but its first stage could not be set." },
          }),
          { status: 201 },
        ),
      )) as unknown as typeof fetch;
    const result = await client({ fetch: partly }).plants.create({ species: "Alocasia zebrina" });

    expect(result.plant.id).toBe("p1");
    expect(result.warning).toMatch(/first stage/);
  });

  it("refuses an empty or oversized batch before sending it", async () => {
    const server = fakeXPlant();
    const c = client({ fetch: server.fetch });
    const reading = { device_id: DEVICE_ID, type: "ph" as const, value: 5.8, unit: "pH" };

    await expect(c.sensorReadings.createBatch([])).rejects.toBeInstanceOf(RangeError);
    await expect(
      c.sensorReadings.createBatch(Array.from({ length: 501 }, () => reading)),
    ).rejects.toBeInstanceOf(RangeError);
    expect(server.calls).toHaveLength(0);
  });

  it("sends the equipment event's discriminator and fields as given", async () => {
    const server = fakeXPlant();
    await client({ fetch: server.fetch }).equipment.recordEvent("eq1", {
      kind: "used",
      subject_type: "sop_log",
      subject_id: "r1",
    });

    expect(server.calls[0].path).toBe("/api/v1/equipment/eq1/events");
    expect(server.calls[0].body).toEqual({ kind: "used", subject_type: "sop_log", subject_id: "r1" });
  });
});

describe("the fake refuses the way production refuses", () => {
  it("404s a path that is not in the published surface", async () => {
    const server = fakeXPlant();
    vi.stubGlobal("fetch", server.fetch);

    await expect(client().request("/api/v1/does-not-exist")).rejects.toMatchObject({
      status: 404,
    });
  });

  it("405s a method the route does not export", async () => {
    const server = fakeXPlant();
    vi.stubGlobal("fetch", server.fetch);

    // The collection takes GET and POST; DELETE belongs to /api/v1/plants/{id}.
    await expect(client().request("/api/v1/plants", { method: "DELETE" })).rejects.toMatchObject({
      status: 405,
    });
  });

  it("403s when the key lacks the scope, and names it", async () => {
    const server = fakeXPlant({ scopes: ["read:tasks"] });
    vi.stubGlobal("fetch", server.fetch);

    const err = await client()
      .tasks.create({ title: "x" })
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(XPlantError);
    expect((err as XPlantError).status).toBe(403);
    expect((err as XPlantError).code).toBe("FORBIDDEN");
    expect((err as XPlantError).message).toContain("write:tasks");
  });

  it("answers me.get() for a key with no scopes at all", async () => {
    const server = fakeXPlant({ scopes: [] });
    await expect(client({ fetch: server.fetch }).me.get()).resolves.toBeDefined();
  });

  it("401s without a bearer token", async () => {
    const server = fakeXPlant();
    const res = await server.fetch(`${BASE_URL}/api/v1/tasks`);
    expect(res.status).toBe(401);
  });

  it("401s a device token it does not recognise, as a revoked one does", async () => {
    const server = fakeXPlant();
    const err = await new XPlantClient({ deviceToken: "xpd_live_revoked", baseUrl: BASE_URL, fetch: server.fetch })
      .devices.heartbeat(DEVICE_ID)
      .catch((e: unknown) => e);
    expect((err as XPlantError).status).toBe(401);
  });

  it("sends the bearer token on every call", async () => {
    const server = fakeXPlant({ responses: { "GET /api/v1/tasks": [] } });
    vi.stubGlobal("fetch", server.fetch);

    await client().tasks.list();

    expect(server.calls[0].headers.authorization).toBe("Bearer xpk_live_contract");
  });
});

describe("the vendored surface matches what the SDK was built for", () => {
  it("describes the scopes, credentials and replay of every endpoint", () => {
    for (const endpoint of V1_ENDPOINTS) {
      expect(Array.isArray(endpoint.scopes)).toBe(true);
      // Only `me` is scope-free: a key must be able to ask what it may do.
      if (endpoint.path !== "/api/v1/me") expect(endpoint.scopes.length).toBeGreaterThan(0);
      expect(["workspace_key", "workspace_key_or_device_token"]).toContain(endpoint.auth);
      expect(typeof endpoint.idempotent).toBe("boolean");
      if (endpoint.method === "GET") expect(endpoint.idempotent).toBe(false);
    }
  });

  it("exposes the routes the SDK depends on", () => {
    for (const invocation of INVOCATIONS) {
      expect(ENDPOINTS.has(invocation.expect)).toBe(true);
    }
  });
});
