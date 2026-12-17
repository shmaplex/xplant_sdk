import type { BulkDeleteInput, RecordDeleteInput } from "./types.js";

/** The most records `plants.bulkDelete()` and `explants.bulkDelete()` take in one call. */
export const MAX_BULK_DELETE = 200;

/**
 * The request for a single delete. The body is optional on the wire, so it is
 * sent only when there is a reason to carry.
 */
export function deleteRequest(input: RecordDeleteInput | undefined): RequestInit {
  return input?.reason === undefined
    ? { method: "DELETE" }
    : { method: "DELETE", body: JSON.stringify({ reason: input.reason }) };
}

/** The request for a bulk delete, refused here when the API would refuse its size. */
export function bulkDeleteRequest(method: string, input: BulkDeleteInput): RequestInit {
  const count = Array.isArray(input?.ids) ? input.ids.length : 0;
  if (count === 0 || count > MAX_BULK_DELETE) {
    throw new RangeError(`${method}() takes 1–${MAX_BULK_DELETE} ids; got ${count}`);
  }
  return { method: "POST", body: JSON.stringify(input) };
}
