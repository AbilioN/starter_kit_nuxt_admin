import { ApiClient } from '../http/ApiClient';
import type { ReminderRules, ReminderSettings } from '~/types/reminders';

type Envelope<T> = { success: boolean; data: T };

/** Settings > Reminders (root docs/33 §7). */
export class ReminderRepository {
  private apiClient = new ApiClient();

  settings(): Promise<Envelope<ReminderSettings & ReminderRules>> {
    return this.apiClient.get('/reminder-settings');
  }

  saveSettings(settings: ReminderSettings): Promise<Envelope<ReminderSettings & ReminderRules>> {
    return this.apiClient.put('/reminder-settings', settings);
  }
}
