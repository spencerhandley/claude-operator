import type { ActionCode, PaymentCase } from "../core/types";

/**
 * What the gateway acts on. In production this would wrap the billing
 * provider's API; here it is an in-memory journal, so every action in the
 * demo can be inspected and undone in one click.
 */
export interface BillingSystem {
  apply(c: Pick<PaymentCase, "id">, action: ActionCode): string;
  undo(journalId: string): void;
}

export interface JournalEntry {
  id: string;
  caseId: string;
  action: ActionCode;
  undone: boolean;
}

export class FakeBilling implements BillingSystem {
  readonly #journal: JournalEntry[] = [];

  apply(c: Pick<PaymentCase, "id">, action: ActionCode): string {
    const id = `J${this.#journal.length + 1}`;
    this.#journal.push({ id, caseId: c.id, action, undone: false });
    return id;
  }

  undo(journalId: string): void {
    const e = this.#journal.find((x) => x.id === journalId);
    if (!e) throw new Error(`No journal entry ${journalId}`);
    if (e.undone) throw new Error(`${journalId} is already undone`);
    e.undone = true;
  }

  journal(): readonly JournalEntry[] {
    return this.#journal;
  }
}
