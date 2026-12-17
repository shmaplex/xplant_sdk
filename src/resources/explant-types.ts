import type { EnvelopeRequestFn } from "../client.js";
import type { ExplantType, RequestOptions } from "../types.js";

export class ExplantTypesResource {
  constructor(private request: EnvelopeRequestFn) {}

  /**
   * List what an explant can be started from, alphabetically, with `Other`
   * last. Every workspace shares this one list, and it is not paged.
   * Requires the `read:explants` scope.
   *
   * Send a type's `id` as an explant's `explant_type_id`. When none fits, use
   * `explant_type_other` for your own words.
   *
   * @example
   * const types = await client.explantTypes.list();
   * const node = types.find((t) => t.name === "Node");
   * await client.explants.create({ label: "B-2026-114", explant_type_id: node?.id });
   */
  async list(options?: RequestOptions): Promise<ExplantType[]> {
    const { data } = await this.request<ExplantType[]>("/api/v1/explant-types", {}, options);
    return data;
  }
}
