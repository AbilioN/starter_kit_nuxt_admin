import { PlanService } from '~/services/PlanService';
import { crmErrorMessage } from '~/utils/crm';
import type { PlanElementType, PlanElementTypeDraft } from '~/types/plans';

/**
 * The element catalogue: the editor's palette, and nothing more — readers
 * never read it (root docs/28 §5). Retired types are loaded too, because a
 * plan drawn last year still names them and the live counter still prices
 * them; the palette offers only the active ones.
 *
 * Shared state, explicit `load()`: never fetched at call time.
 */
export const usePlanCatalogue = () => {
  const service = new PlanService();
  const { locale } = useI18n();

  const types = useState<PlanElementType[]>('plan-catalogue', () => []);
  const loaded = useState<boolean>('plan-catalogue-loaded', () => false);
  const loading = useState<boolean>('plan-catalogue-loading', () => false);
  const error = useState<string | null>('plan-catalogue-error', () => null);
  const saving = ref(false);

  const load = async (force = false): Promise<void> => {
    if (loaded.value && !force) return;
    loading.value = true;
    error.value = null;
    try {
      types.value = await service.listElementTypes(true);
      loaded.value = true;
    } catch (e) {
      error.value = crmErrorMessage(e);
    } finally {
      loading.value = false;
    }
  };

  /** The type's name in the panel's language, then the server's choice, then its key. */
  const labelOf = (type: PlanElementType | null | undefined): string => {
    if (!type) return '';
    const own = type.labels?.[locale.value as keyof PlanElementType['labels']];
    return own || type.label || type.key;
  };

  const active = computed(() => types.value.filter(t => t.is_active).sort((a, b) => a.position - b.position));
  const byKey = computed(() => new Map(types.value.map(t => [t.key, t])));
  /** Chair models a seat can use: the seating types. */
  const chairModels = computed(() => active.value.filter(t => t.category === 'seating'));
  /** Seat fill per chair model, so a Tiffany chair is visibly not the standard one. */
  const chairColors = computed<Record<string, string>>(() => Object.fromEntries(
    types.value
      .filter(t => t.category === 'seating' && t.key !== 'chair' && t.style?.fill)
      .map(t => [t.key, t.style!.fill as string]),
  ));

  const run = async (action: () => Promise<unknown>): Promise<boolean> => {
    saving.value = true;
    error.value = null;
    try {
      await action();
      await load(true);
      return true;
    } catch (e) {
      error.value = crmErrorMessage(e);
      return false;
    } finally {
      saving.value = false;
    }
  };

  return {
    types, loading, error, saving, load,
    active, byKey, chairModels, chairColors, labelOf,
    create: (draft: PlanElementTypeDraft) => run(() => service.createElementType(draft)),
    update: (id: string, draft: PlanElementTypeDraft) => run(() => service.updateElementType(id, draft)),
    retire: (id: string) => run(() => service.retireElementType(id)),
    reactivate: (id: string) => run(() => service.updateElementType(id, { is_active: true })),
  };
};
