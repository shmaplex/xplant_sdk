import type { EnvelopeRequestFn } from "../client.js";
import { ListPromise } from "../list.js";
import { toQuery } from "../query.js";
import type {
  Cross,
  CrossCreateInput,
  CrossDetail,
  CrossListParams,
  CrossUpdateInput,
  RequestOptions,
  WriteOptions,
} from "../types.js";

export class CrossesResource {
  constructor(private request: EnvelopeRequestFn) {}

  /**
   * List the workspace's crosses, newest first.
   * Requires the `read:plants` scope.
   *
   * Pass `cross_code` to find the one cross filed under the lab's own code
   * instead of paging — see {@link findByCode} for the single-record
   * convenience.
   *
   * Await it for the first page, or iterate it for every cross — see
   * {@link ListPromise}.
   *
   * @example
   * for await (const cross of client.crosses.list()) {
   *   console.log(cross.cross_code, cross.grex_name, cross.progeny_count);
   * }
   */
  list(params: CrossListParams = {}, options?: RequestOptions): ListPromise<Cross> {
    return new ListPromise(
      (page) =>
        this.request<Cross[]>(
          // The wire parameter is camelCase; the field it resolves is `cross_code`.
          `/api/v1/crosses${toQuery({
            crossCode: params.cross_code,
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
   * Get one cross, with the plant records sown from it.
   * Requires the `read:plants` scope.
   *
   * `progeny` holds the first 50, oldest first; `progeny_count` is the whole
   * number. A cross in another workspace answers 404, not 403.
   *
   * @example
   * const cross = await client.crosses.get(crossId);
   * console.log(cross.seed_parent.label, "×", cross.pollen_parent.label);
   */
  async get(crossId: string, options?: RequestOptions): Promise<CrossDetail> {
    const { data } = await this.request<CrossDetail>(
      `/api/v1/crosses/${encodeURIComponent(crossId)}`,
      {},
      options,
    );
    return data;
  }

  /**
   * Record a cross.
   * Requires the `write:plants` scope.
   *
   * Each parent is a plant in the workspace (`seed_parent_plant_id`,
   * `pollen_parent_plant_id`), a name or accession number from another
   * collection system (`seed_parent_label`, `pollen_parent_label`), or both;
   * each parent needs at least one. A plant id that isn't on record answers
   * `422 CROSS_PARENT_NOT_FOUND`, and a `cross_code` already in use answers
   * `409 DUPLICATE_ENTRY`.
   *
   * Safe to retry with an `Idempotency-Key`.
   *
   * @example
   * const cross = await client.crosses.create({
   *   cross_code: "X-2026-014",
   *   seed_parent_plant_id: podParentId,
   *   pollen_parent_label: "Paph. rothschildianum 'Rex' FCC/AOS",
   *   pollinated_on: "2026-03-02",
   * });
   */
  async create(input: CrossCreateInput, options?: WriteOptions): Promise<Cross> {
    const { data } = await this.request<Cross>(
      "/api/v1/crosses",
      { method: "POST", body: JSON.stringify(input) },
      { ...options, idempotent: true },
    );
    return data;
  }

  /**
   * Update a cross. Only the fields you send change; send `null` to clear one.
   * Requires the `write:plants` scope.
   *
   * The cross is checked as it would be saved, so a change that leaves a parent
   * with neither a plant nor a name is refused. A teammate's cross needs a
   * manager or above, or answers `403 CROSS_WRITE_FORBIDDEN`.
   *
   * @example
   * await client.crosses.update(crossId, {
   *   capsule_harvested_on: "2026-11-20",
   *   capsule_harvest_kind: "green_pod",
   * });
   */
  async update(crossId: string, input: CrossUpdateInput, options?: WriteOptions): Promise<Cross> {
    const { data } = await this.request<Cross>(
      `/api/v1/crosses/${encodeURIComponent(crossId)}`,
      { method: "PATCH", body: JSON.stringify(input) },
      options,
    );
    return data;
  }

  /**
   * Record that a plant was sown from this cross. Resolves with the cross as
   * it now stands. Linking the same plant again changes nothing.
   * Requires the `write:plants` scope.
   *
   * A plant already sown from another cross answers
   * `409 PROGENY_ALREADY_LINKED`; one of this cross's own parents answers
   * `422 PROGENY_IS_PARENT`; a plant that isn't on record answers
   * `422 PROGENY_NOT_FOUND`. Linking a teammate's plant, or linking to a
   * teammate's cross, needs a manager or above (`403 CROSS_WRITE_FORBIDDEN`).
   *
   * @example
   * const cross = await client.crosses.linkProgeny(crossId, seedlingId);
   * console.log(cross.progeny_count);
   */
  async linkProgeny(
    crossId: string,
    plantId: string,
    options?: WriteOptions,
  ): Promise<CrossDetail> {
    const { data } = await this.request<CrossDetail>(
      `/api/v1/crosses/${encodeURIComponent(crossId)}/progeny`,
      { method: "POST", body: JSON.stringify({ plant_id: plantId }) },
      options,
    );
    return data;
  }

  /**
   * Record that a plant was not sown from this cross after all. The plant
   * record itself is not changed or removed. Resolves with the cross as it now
   * stands.
   * Requires the `write:plants` scope.
   *
   * @example
   * await client.crosses.unlinkProgeny(crossId, seedlingId);
   */
  async unlinkProgeny(
    crossId: string,
    plantId: string,
    options?: WriteOptions,
  ): Promise<CrossDetail> {
    const { data } = await this.request<CrossDetail>(
      `/api/v1/crosses/${encodeURIComponent(crossId)}/progeny/${encodeURIComponent(plantId)}`,
      { method: "DELETE" },
      options,
    );
    return data;
  }

  /**
   * Resolve the lab's own code for a cross (e.g. `"X-2026-014"`) to its
   * record, or `null` when nothing matches. The code is matched exactly as
   * recorded.
   * Requires the `read:plants` scope.
   *
   * @example
   * const cross = await client.crosses.findByCode("X-2026-014");
   */
  async findByCode(crossCode: string, options?: RequestOptions): Promise<Cross | null> {
    const matches = await this.list({ cross_code: crossCode }, options);
    return matches[0] ?? null;
  }
}
