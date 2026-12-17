import type { EnvelopeRequestFn } from "../client.js";
import { ListPromise } from "../list.js";
import { toQuery } from "../query.js";
import { bulkDeleteRequest, deleteRequest } from "../record-delete.js";
import type {
  BulkDeleteInput,
  BulkDeleteSummary,
  DeletedRecord,
  ExplantCreateInput,
  ExplantListParams,
  ExplantSummary,
  ExplantUpdateInput,
  MediaLink,
  MediaLinkCreateInput,
  MediaLinkUpdateInput,
  PageParams,
  RecordDeleteInput,
  RequestOptions,
  WriteOptions,
} from "../types.js";

function mediaLinksPath(explantId: string): string {
  return `/api/v1/explants/${encodeURIComponent(explantId)}/media-links`;
}

export class ExplantsResource {
  constructor(private request: EnvelopeRequestFn) {}

  /**
   * List explant (batch) summaries for the workspace, newest first.
   * Requires the `read:explants` scope.
   *
   * Pass `external_id` to resolve your own batch identifier instead of paging.
   * The API answers with an array either way, so the return type does not
   * change with the query — see {@link findByExternalId} for the single-record
   * convenience.
   *
   * Await it for the first page, or iterate it for every batch — see
   * {@link ListPromise}.
   *
   * @example
   * for await (const batch of client.explants.list()) {
   *   console.log(batch.external_id, batch.current_count);
   * }
   */
  list(params: ExplantListParams = {}, options?: RequestOptions): ListPromise<ExplantSummary> {
    return new ListPromise(
      (page) =>
        this.request<ExplantSummary[]>(
          // The wire parameter is camelCase; the field it resolves is `external_id`.
          `/api/v1/explants${toQuery({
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
   * Get a single explant by its xPlant id.
   * Requires the `read:explants` scope.
   *
   * A batch in another workspace answers 404, not 403 — the API will not
   * confirm that an id exists elsewhere.
   *
   * @example
   * const batch = await client.explants.get(explantId);
   */
  async get(explantId: string, options?: RequestOptions): Promise<ExplantSummary> {
    const { data } = await this.request<ExplantSummary>(
      `/api/v1/explants/${encodeURIComponent(explantId)}`,
      {},
      options,
    );
    return data;
  }

  /**
   * Create an explant (batch).
   * Requires the `write:explants` scope.
   *
   * Safe to retry with an `Idempotency-Key`. An `external_id` already in use
   * answers `409 DUPLICATE_ENTRY`; a workspace at its plan's limit answers
   * `402 PLAN_LIMIT_REACHED`.
   *
   * @example
   * const batch = await client.explants.create({
   *   label: "B-2026-114",
   *   plant_id: plantId,
   *   external_id: "B-2026-114",
   * });
   */
  async create(input: ExplantCreateInput, options?: WriteOptions): Promise<ExplantSummary> {
    const { data } = await this.request<ExplantSummary>(
      "/api/v1/explants",
      { method: "POST", body: JSON.stringify(input) },
      { ...options, idempotent: true },
    );
    return data;
  }

  /**
   * Update an explant. Only the fields you send change.
   * Requires the `write:explants` scope.
   *
   * A teammate's explant needs its creator or a manager, or answers
   * `403 EXPLANT_WRITE_FORBIDDEN`.
   *
   * Send `plant_id` to move the explant to another plant. An explant that
   * live cultures were split from can't move, and answers
   * `409 EXPLANT_HAS_SPLIT_CULTURES`.
   *
   * @example
   * await client.explants.update(explantId, { status: "needs_subculture" });
   */
  async update(
    explantId: string,
    input: ExplantUpdateInput,
    options?: WriteOptions,
  ): Promise<ExplantSummary> {
    const { data } = await this.request<ExplantSummary>(
      `/api/v1/explants/${encodeURIComponent(explantId)}`,
      { method: "PATCH", body: JSON.stringify(input) },
      options,
    );
    return data;
  }

  /**
   * Delete an explant, with an optional `reason` that is kept in its history.
   * Requires the `write:explants` scope.
   *
   * The explant is kept, marked deleted. It no longer appears in lists or
   * lookups, and asking for it again answers 404. A teammate's explant needs
   * its creator or a manager, or answers `403 EXPLANT_WRITE_FORBIDDEN`.
   *
   * @example
   * await client.explants.delete(explantId, { reason: "Contaminated, discarded" });
   */
  async delete(
    explantId: string,
    input?: RecordDeleteInput,
    options?: WriteOptions,
  ): Promise<DeletedRecord> {
    const { data } = await this.request<DeletedRecord>(
      `/api/v1/explants/${encodeURIComponent(explantId)}`,
      deleteRequest(input),
      options,
    );
    return data;
  }

  /**
   * Delete up to 200 explants in one request, each exactly as {@link delete}
   * would. Resolves with an answer for every id, so one that cannot be deleted
   * does not stop the others — check each result's `status`.
   * Requires the `write:explants` scope.
   *
   * Safe to send again: an explant already deleted answers `deleted`. Passing
   * no ids, or more than 200, throws a `RangeError` before anything is sent.
   *
   * @example
   * const { results, deleted } = await client.explants.bulkDelete({ ids });
   * console.log(`${deleted} of ${results.length} deleted`);
   */
  async bulkDelete(input: BulkDeleteInput, options?: WriteOptions): Promise<BulkDeleteSummary> {
    const { data } = await this.request<BulkDeleteSummary>(
      "/api/v1/explants/bulk-delete",
      bulkDeleteRequest("explants.bulkDelete", input),
      options,
    );
    return data;
  }

  /**
   * List an explant's culture lines on media, oldest first. Each carries the
   * vessel and plantlet counts, growth-regulator concentration and next work
   * date the lab keeps for that line on that medium.
   * Requires the `read:explants` scope.
   *
   * Await it for the first page, or iterate it for every link — see
   * {@link ListPromise}.
   *
   * @example
   * for await (const link of client.explants.listMediaLinks(explantId)) {
   *   console.log(link.media_recipe_id, link.vessel_count, link.custom_fields.rating);
   * }
   */
  listMediaLinks(
    explantId: string,
    params: PageParams = {},
    options?: RequestOptions,
  ): ListPromise<MediaLink> {
    return new ListPromise(
      (page) =>
        this.request<MediaLink[]>(
          `${mediaLinksPath(explantId)}${toQuery({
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
   * Record that an explant went onto a medium. The recipe is pinned at its
   * current version.
   * Requires the `write:explants` scope.
   *
   * Only `media_recipe_id` is required. Leave out a count nobody has taken
   * yet rather than sending zero. A recipe the key's owner can't read answers
   * `422 MEDIA_RECIPE_NOT_FOUND`; a prep batch of another recipe answers
   * `422 MEDIA_BATCH_NOT_FOUND`.
   *
   * Safe to retry with an `Idempotency-Key`.
   *
   * @example
   * const link = await client.explants.createMediaLink(explantId, {
   *   media_recipe_id: recipeId,
   *   vessel_count: 12,
   *   custom_fields: { rating: "A" },
   * });
   */
  async createMediaLink(
    explantId: string,
    input: MediaLinkCreateInput,
    options?: WriteOptions,
  ): Promise<MediaLink> {
    const { data } = await this.request<MediaLink>(
      mediaLinksPath(explantId),
      { method: "POST", body: JSON.stringify(input) },
      { ...options, idempotent: true },
    );
    return data;
  }

  /**
   * Update a media link. Only the fields you send change; send `null` to
   * clear one, such as a count that was wrong.
   * Requires the `write:explants` scope.
   *
   * The medium itself can't be changed: a line moved to another medium is a
   * new link. A teammate's link needs a manager or above, or answers
   * `403 MEDIA_LINK_WRITE_FORBIDDEN`.
   *
   * @example
   * await client.explants.updateMediaLink(explantId, link.id, {
   *   plantlet_count: 48,
   *   custom_fields: { rating: "B" },
   * });
   */
  async updateMediaLink(
    explantId: string,
    linkId: string,
    input: MediaLinkUpdateInput,
    options?: WriteOptions,
  ): Promise<MediaLink> {
    const { data } = await this.request<MediaLink>(
      `${mediaLinksPath(explantId)}/${encodeURIComponent(linkId)}`,
      { method: "PATCH", body: JSON.stringify(input) },
      options,
    );
    return data;
  }

  /**
   * Take a culture line off a medium. The link is removed rather than
   * archived, and the explant's history records that it was. Resolves with
   * the link as it was before removal.
   * Requires the `write:explants` scope.
   *
   * A teammate's link needs a manager or above, or answers
   * `403 MEDIA_LINK_WRITE_FORBIDDEN`.
   *
   * @example
   * const removed = await client.explants.removeMediaLink(explantId, link.id);
   */
  async removeMediaLink(
    explantId: string,
    linkId: string,
    options?: WriteOptions,
  ): Promise<MediaLink> {
    const { data } = await this.request<MediaLink>(
      `${mediaLinksPath(explantId)}/${encodeURIComponent(linkId)}`,
      { method: "DELETE" },
      options,
    );
    return data;
  }

  /**
   * Resolve your own batch identifier (e.g. `"LINE-0412"`) to the record it was
   * imported under, or `null` when nothing matches.
   * Requires the `read:explants` scope.
   *
   * Unlike {@link get}, a miss is `null` rather than a thrown 404 — looking up
   * a code that may not have been imported yet is a normal outcome, not an
   * error.
   *
   * @example
   * const batch = await client.explants.findByExternalId("LINE-0412");
   */
  async findByExternalId(
    externalId: string,
    options?: RequestOptions,
  ): Promise<ExplantSummary | null> {
    const matches = await this.list({ external_id: externalId }, options);
    return matches[0] ?? null;
  }
}
