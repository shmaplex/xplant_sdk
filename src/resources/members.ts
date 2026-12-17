import type { EnvelopeRequestFn } from "../client.js";
import type { RequestOptions, WorkspaceMember } from "../types.js";

export class MembersResource {
  constructor(private request: EnvelopeRequestFn) {}

  /**
   * List the people in the workspace who can be assigned a task, with their
   * lab role.
   * Requires the `read:members` scope, which is separate from `read:workspace`
   * so a device connection does not see the roster.
   *
   * Invited people who have not joined yet and suspended members are not
   * listed, and email addresses are never included. Not paged: a lab's roster
   * is bounded by its seats.
   *
   * @example
   * const members = await client.members.list();
   * const tech = members.find((m) => m.display_name === "Sam");
   * if (tech) await client.tasks.create({ title: "Subculture B-2026-114", assigned_to: tech.user_id });
   */
  async list(options?: RequestOptions): Promise<WorkspaceMember[]> {
    const { data } = await this.request<WorkspaceMember[]>("/api/v1/members", {}, options);
    return data;
  }
}
