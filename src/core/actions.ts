import { ACTION_CODES, type ActionCode } from "./types";

/** Human wording for each action, used by the UI and in prompts. */
export const ACTION_LABELS: Record<ActionCode, string> = {
  retry_1d: "Retry the charge in 1 day",
  retry_3d: "Retry the charge in 3 days",
  retry_5d: "Retry the charge in 5 days",
  email_update_card: "Email: update your card",
  email_authenticate: "Email: confirm the payment with your bank",
  email_final_notice: "Email: final notice before the account pauses",
  pause_dunning: "Pause collection",
  escalate: "Ask a person",
};

export const ACTION_SHORT: Record<ActionCode, string> = {
  retry_1d: "Retry 1d",
  retry_3d: "Retry 3d",
  retry_5d: "Retry 5d",
  email_update_card: "Email: update card",
  email_authenticate: "Email: authenticate",
  email_final_notice: "Email: final notice",
  pause_dunning: "Pause",
  escalate: "Ask",
};

export function isActionCode(value: unknown): value is ActionCode {
  return typeof value === "string" && (ACTION_CODES as readonly string[]).includes(value);
}

/** Every action that contacts the customer or moves money. */
export const CUSTOMER_FACING: ReadonlySet<ActionCode> = new Set([
  "retry_1d",
  "retry_3d",
  "retry_5d",
  "email_update_card",
  "email_authenticate",
  "email_final_notice",
]);
