import { ReminderRepository } from '~/infrastructure/repositories/ReminderRepository';
import { REMINDER_DEFAULTS, type ReminderRules, type ReminderSettings } from '~/types/reminders';

const whole = (value: unknown, fallback: number): number => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

/** Every key present, with its type, whatever the server sent. */
const normalise = (s: Partial<ReminderSettings> | undefined): ReminderSettings => {
  const c = { ...REMINDER_DEFAULTS.customer, ...(s?.customer ?? {}) };
  const st = { ...REMINDER_DEFAULTS.staff, ...(s?.staff ?? {}) };
  return {
    customer: {
      proposal_expiring_days: whole(c.proposal_expiring_days, REMINDER_DEFAULTS.customer.proposal_expiring_days),
      menu_closing_days: whole(c.menu_closing_days, REMINDER_DEFAULTS.customer.menu_closing_days),
      charge_due_days: whole(c.charge_due_days, REMINDER_DEFAULTS.customer.charge_due_days),
      charge_overdue: !!c.charge_overdue,
    },
    staff: {
      hold_expiring_hours: whole(st.hold_expiring_hours, REMINDER_DEFAULTS.staff.hold_expiring_hours),
      hold_lapsed: !!st.hold_lapsed,
      proposal_expired: !!st.proposal_expired,
      charge_overdue: !!st.charge_overdue,
      email: !!st.email,
    },
  };
};

export class ReminderService {
  private repository = new ReminderRepository();

  async settings(): Promise<{ settings: ReminderSettings; rules: ReminderRules }> {
    const data = (await this.repository.settings()).data;
    return {
      settings: normalise(data),
      rules: {
        window: data?.window ?? { from: 9, to: 20 },
        stale_after_days: Number(data?.stale_after_days ?? 7),
        limits: data?.limits ?? {},
      },
    };
  }

  async saveSettings(settings: ReminderSettings): Promise<{ settings: ReminderSettings; rules: ReminderRules }> {
    await this.repository.saveSettings(normalise(settings));
    return this.settings();
  }
}
