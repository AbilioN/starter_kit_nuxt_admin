/** The words a tenant's agenda uses. */

export interface AgendaTypeRow {
  id: string;
  /** Read-only. Seeders and imports address rows by this; renaming never moves it. */
  slug: string;
  label: string;
  color: string | null;
  icon: string | null;
  /** Whether booking one makes the slot unavailable. A call-back blocks nobody. */
  blocks_time: boolean;
  default_duration_minutes: number | null;
  position: number;
  is_active: boolean;
}

export interface AgendaStatusRow {
  id: string;
  slug: string;
  label: string;
  color: string | null;
  /** What the agenda's counts read. The tenant assigns it; the code owns what it does. */
  counts_as_confirmed: boolean;
  /** Whether the appointment can still move on from here. */
  is_final: boolean;
  position: number;
  is_active: boolean;
}

export interface AgendaVocabulary {
  types: AgendaTypeRow[];
  statuses: AgendaStatusRow[];
}
