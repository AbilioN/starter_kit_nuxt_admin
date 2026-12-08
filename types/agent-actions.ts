/** A write the AI helper proposed, drawn as a card under its reply. */
export interface AgentAction {
  id: string;
  tool: 'create_admin' | 'create_role' | 'create_appointment' | 'create_pdf_template' | string;
  status: 'pending' | 'confirmed' | 'cancelled' | 'failed' | 'expired';
  summary: Array<{ label: string; value: string }>;
  /** What the person types on the card, never seen by the model (a password). */
  secret_fields: Array<{ key: string; kind: 'password' | string }>;
  has_preview: boolean;
  result: { id?: string; label: string; link?: string } | null;
  error: string | null;
  expires_at: string | null;
  decided_at: string | null;
}
