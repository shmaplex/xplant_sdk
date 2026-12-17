import type { EnvelopeRequestFn } from "../client.js";
import { ListPromise } from "../list.js";
import { toQuery } from "../query.js";
import { bulkDeleteRequest, deleteRequest } from "../record-delete.js";
import type {
  BulkDeleteInput,
  BulkDeleteSummary,
  DeletedRecord,
  PlantCreateInput,
  PlantCreateResult,
  PlantListParams,
  PlantSummary,
  PlantUpdateInput,
  RecordDeleteInput,
  RequestOptions,
  WriteOptions,
} from "../types.js";

export class PlantsResource {
  constructor(private request: EnvelopeRequestFn) {}

  /**
   * List plant summaries for the workspace, newest first.
   * Requires the `read:plants` scope.
   *
   * Pass `external_id` to resolve your own identifier instead of paging — see
   * {@link findByExternalId} for the single-record convenience.
   *
   * Await it for the first page, or iterate it for every plant — see
   * {@link ListPromise}.
   *
   * @example
   * const firstPage = await client.plants.list({ limit: 50 });
   *
   * @example
   * for await (const plant of client.plants.list()) {
   *   console.log(plant.name);
   * }
   */
  list(params: PlantListParams = {}, options?: RequestOptions): ListPromise<PlantSummary> {
    return new ListPromise(
      (page) =>
        this.request<PlantSummary[]>(
          // The wire parameter is camelCase; the field it resolves is `external_id`.
          `/api/v1/plants${toQuery({
            externalId: params.external_id,
            limit: page.limit,
            offset: page.offset,
            cursor: page.cursor,
          })}`,
          {},
          options,
        ),
      params,
    );
  }

  /**
   * Get a single plant by its xPlant id.
   * Requires the `read:plants` scope.
   *
   * A plant in another workspace answers 404, not 403.
   *
   * @example
   * const plant = await client.plants.get(plantId);
   */
  async get(plantId: string, options?: RequestOptions): Promise<PlantSummary> {
    const { data } = await this.request<PlantSummary>(
      `/api/v1/plants/${encodeURIComponent(plantId)}`,
      {},
      options,
    );
    return data;
  }

  /**
   * Create a plant.
   * Requires the `write:plants` scope.
   *
   * Safe to retry with an `Idempotency-Key`. An `external_id` already in use
   * answers `409 DUPLICATE_ENTRY`; a workspace at its plan's plant limit
   * answers `402 PLAN_LIMIT_REACHED`.
   *
   * Resolves with the plant and a `warning`, set only when the plant was saved
   * but its first stage could not be — record one with `stages.advance()`.
   *
   * @example
   * const { plant } = await client.plants.create({
   *   species: "Alocasia zebrina",
   *   external_id: "LINE-0412",
   *   initial_stage: "Mother Block",
   * });
   */
  async create(input: PlantCreateInput, options?: WriteOptions): Promise<PlantCreateResult> {
    const { data, meta } = await this.request<PlantSummary>(
      "/api/v1/plants",
      { method: "POST", body: JSON.stringify(input) },
      { ...options, idempotent: true },
    );
    const warning = meta?.warning;
    return { plant: data, warning: typeof warning === "string" ? warning : null };
  }

  /**
   * Update a plant. Only the fields you send change.
   * Requires the `write:plants` scope.
   *
   * A teammate's plant needs its creator or a manager, or answers
   * `403 PLANT_WRITE_FORBIDDEN`.
   *
   * @example
   * await client.plants.update(plantId, { status: "in_culture", custom_fields: { tray: "B4" } });
   */
  async update(
    plantId: string,
    input: PlantUpdateInput,
    options?: WriteOptions,
  ): Promise<PlantSummary> {
    const { data } = await this.request<PlantSummary>(
      `/api/v1/plants/${encodeURIComponent(plantId)}`,
      { method: "PATCH", body: JSON.stringify(input) },
      options,
    );
    return data;
  }

  /**
   * Delete a plant, with an optional `reason` that is kept in its history.
   * Requires the `write:plants` scope.
   *
   * The plant is kept, marked deleted, and its photos are kept. It no longer
   * appears in lists or lookups, and asking for it again answers 404. A plant
   * that live explants were taken from answers `409 PLANT_HAS_LIVE_EXPLANTS`:
   * delete or move those explants first. A teammate's plant needs its creator
   * or a manager, or answers `403 PLANT_WRITE_FORBIDDEN`.
   *
   * @example
   * const { deleted_at } = await client.plants.delete(plantId, { reason: "Duplicate import" });
   */
  async delete(
    plantId: string,
    input?: RecordDeleteInput,
    options?: WriteOptions,
  ): Promise<DeletedRecord> {
    const { data } = await this.request<DeletedRecord>(
      `/api/v1/plants/${encodeURIComponent(plantId)}`,
      deleteRequest(input),
      options,
    );
    return data;
  }

  /**
   * Delete up to 200 plants in one request, each exactly as {@link delete}
   * would. Resolves with an answer for every id, so one that cannot be deleted
   * does not stop the others — check each result's `status`.
   * Requires the `write:plants` scope.
   *
   * Safe to send again: a plant already deleted answers `deleted`. Passing no
   * ids, or more than 200, throws a `RangeError` before anything is sent.
   *
   * @example
   * const { results, deleted } = await client.plants.bulkDelete({ ids, reason: "Trial data" });
   * const kept = results.filter((r) => r.status !== "deleted");
   */
  async bulkDelete(input: BulkDeleteInput, options?: WriteOptions): Promise<BulkDeleteSummary> {
    const { data } = await this.request<BulkDeleteSummary>(
      "/api/v1/plants/bulk-delete",
      bulkDeleteRequest("plants.bulkDelete", input),
      options,
    );
    return data;
  }

  /**
   * Resolve your own plant identifier (e.g. `"LINE-0412"`) to the record it was
   * imported under, or `null` when nothing matches.
   * Requires the `read:plants` scope.
   *
   * @example
   * const plant = await client.plants.findByExternalId("LINE-0412");
   */
  async findByExternalId(
    externalId: string,
    options?: RequestOptions,
  ): Promise<PlantSummary | null> {
    const matches = await this.list({ external_id: externalId }, options);
    return matches[0] ?? null;
  }
}
