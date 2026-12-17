import type { EnvelopeRequestFn } from "../client.js";
import { toQuery } from "../query.js";
import type {
  CustomFieldDefinition,
  CustomFieldDefinitionCreateInput,
  CustomFieldDefinitionListParams,
  RequestOptions,
  WriteOptions,
} from "../types.js";

export class CustomFieldDefinitionsResource {
  constructor(private request: EnvelopeRequestFn) {}

  /**
   * List the fields the workspace has added to one kind of record, in the
   * order xPlant shows them.
   * Requires the `read:workspace` scope.
   *
   * Read this before writing `custom_fields` on a record: it gives each
   * field's `key`, its type and, for a pick list, the values it accepts.
   * `entity_type` is required, because each kind of record has its own fields.
   * A workspace can define up to 50 per kind, so the list is not paged.
   *
   * @example
   * const fields = await client.customFieldDefinitions.list({ entity_type: "explant" });
   * for (const field of fields) console.log(field.key, field.field_type, field.select_options);
   */
  async list(
    params: CustomFieldDefinitionListParams,
    options?: RequestOptions,
  ): Promise<CustomFieldDefinition[]> {
    const { data } = await this.request<CustomFieldDefinition[]>(
      `/api/v1/custom-field-definitions${toQuery({ entity_type: params.entity_type })}`,
      {},
      options,
    );
    return data;
  }

  /**
   * Add a field to one kind of record, as a lab manager does in settings. It
   * is placed after the fields already there.
   * Requires the `write:custom_fields` scope, which only a key whose owner is
   * a manager or above can use.
   *
   * `key` cannot be changed later. A `select` field needs at least one option.
   * A `key` already in use for that kind of record answers
   * `409 CUSTOM_FIELD_DEFINITION_DUPLICATE_KEY`, and a kind that already has
   * 50 fields answers `409 CUSTOM_FIELD_DEFINITION_LIMIT_REACHED`.
   *
   * Safe to retry with an `Idempotency-Key`.
   *
   * @example
   * await client.customFieldDefinitions.create({
   *   entity_type: "explant_media_link",
   *   key: "rating",
   *   label: "Rating",
   *   field_type: "select",
   *   select_options: ["A", "B", "C"],
   * });
   */
  async create(
    input: CustomFieldDefinitionCreateInput,
    options?: WriteOptions,
  ): Promise<CustomFieldDefinition> {
    const { data } = await this.request<CustomFieldDefinition>(
      "/api/v1/custom-field-definitions",
      { method: "POST", body: JSON.stringify(input) },
      { ...options, idempotent: true },
    );
    return data;
  }
}
