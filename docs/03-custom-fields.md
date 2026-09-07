# Custom Fields in the Panel

**Created:** 2026-09-07

A tenant administrator invents a field — "Contract number", "Notice period" —
and it becomes a **real column** on that tenant's own database, created by
runtime DDL from a definition row, with no deploy. This document covers the
panel's half of that: the payload it consumes, the screen that authors the
definitions, and the rules that were learned the expensive way and are now load
bearing.

The panel has two distinct jobs here and they must not be confused:

- **Configuring** fields — `pages/settings/custom-fields/index.vue`, through
  `useCustomFields()` and `/api/admin/custom-fields`. Gated on
  `custom-field-read` / `custom-field-manage`.
- **Drawing** fields on records — the agenda card, the appointment edit dialog,
  the user list and the user edit form. These **never** call the configuration
  endpoints; everything they need arrives with the entity.

Two hosts carry fields today: `appointments` and `users`. Seven types are
registered and all seven have a control:  `text`, `textarea`, `integer`,
`decimal`, `date`, `checkbox`, `select`.

---

## 1. The payload is two shapes, joined on `field`

A **descriptor** says what a field *is* — its label in the reader's language,
which control to draw, its icon and colours, whether *this* reader may edit it.
It travels **once per response**.

A **value** says what one record holds. It travels **per row**.

```jsonc
// once, in the response
"custom_fields": [
  { "field": 1, "key": "cf_1", "type": "text", "label": "Contract number",
    "icon": "mdi-file-document", "colour": "#185FA5", "colour_dark": "#7EB6E8",
    "slot": "card.badges", "section": null, "section_label": null,
    "position": 0, "size": 0, "help_text": null,
    "required": false, "editable": true, "items": null }
]

// per row
"custom": [ { "field": 1, "key": "cf_1", "value": "PT-2026-0042", "text": "PT-2026-0042" } ]
```

The types are `CustomFieldDescriptor` (`types/custom-fields.ts:12`) and
`CustomFieldValue` (`types/custom-fields.ts:62`), and they join on `field` —
the definition's stable handle, not the column name and not a row id.

**Merging the two would repeat the tenant's presentation config once per card,
and a week view carries around a hundred.** With a dozen fields defined, the
labels, icons and colour pairs would be most of the payload, on every request,
for ever. The split is why they are not.

Two consequences follow from the split and both are used:

- **A form can draw an empty record.** The controls exist because the
  descriptors do, not because some row happened to have values —
  `CustomFieldFormSection.vue:29` builds its draft from the descriptors and
  fills in whatever value matches.
- **The context arrives with the entity, so there is no second request and the
  two can never disagree about which fields exist.** `Agenda` carries
  `custom_fields` (`types/agenda.ts:138`) and each card carries `custom`
  (`types/agenda.ts:86`); `GET /api/admin/appointments/{id}` and the user
  DETAIL carry both; the user LIST carries the descriptors only, described once
  for the whole list rather than repeated per row
  (`infrastructure/repositories/UserRepository.ts:14`, backend
  `UserController.php:52`).

`editable` and `required` live on the **descriptor**, not on the value, because
they depend on the reader rather than on the row: a `readonly` role rule applies
to a person and it applies to every row that person can see.

A field the reader may not see is **omitted from the descriptor list
entirely** — it is not sent as null. The panel therefore never has to implement
masking, and there is nothing for it to leak.

---

## 2. The value record carries both `value` and `text`

`text` is the server's formatted string, plain, never markup. `value` is the
machine value.

The chip on an agenda card draws `text` and never interprets `value`
(`components/CustomFields/CustomFieldValue.vue:23`). A form control binds to
`value` (`components/CustomFields/CustomFieldFormSection.vue:29`).

**Both exist because the second consumer is not a browser.** The same records
feed the merge context behind e-mail, SMS and positioned PDFs, and an export
layer after that. MySQL returns `DECIMAL` as a string, and a consumer forced to
re-parse `1.234,50` has already lost the precision the `DECIMAL(14,4)` existed
for. That is also why `DecimalControl.vue:21` emits a **string** and normalises
a comma rather than parsing to a JavaScript number: pushing the value through a
float on the way out is the one thing the type exists to avoid.

`href` is declared on the value record (`types/custom-fields.ts:69`) and is
omitted by the server when null. Nothing in this panel draws it yet.

---

## 3. The chain, and the one rule that must not be broken

The panel's data path is **page → composable → service → repository →
ApiClient**, and skipping a link is how the two upload methods lost their tenant
handling. Custom fields follow it exactly:

| Link | File |
|---|---|
| page | `pages/settings/custom-fields/index.vue` |
| composable | `composables/useCustomFields.ts` |
| service | `services/CustomFieldService.ts` |
| repository | `infrastructure/repositories/CustomFieldRepository.ts` |
| client | `infrastructure/http/ApiClient.ts` |

The service is thin on purpose (`services/CustomFieldService.ts:14`). It is not
dead weight: it is the seam every sibling has, and a repository called straight
from a composable is the shape that drifts.

### `useCustomFields()` must never fetch when it is called

The catalogue loads from an explicit `load()`, called from `onMounted` — never
as a side effect of the composable being invoked
(`composables/useCustomFields.ts:49`, called at
`pages/settings/custom-fields/index.vue:131`).

**A composable that mutates state at call time, called from anything on the
render path, re-triggers the render that called it. That froze this panel once
with "Maximum recursive updates exceeded",** which is why the rule is written
down in `useAuth.ts` and `usePermissions.ts` as well. Custom fields are the
highest-risk caller in the app, because **a field cell renders once per row per
field** — a week of appointments with a dozen fields is over a thousand calls
on one paint.

The related rule: **a draft is owned locally and never written back into shared
state.** The catalogue lives in `useState('customFieldCatalogue')`
(`composables/useCustomFields.ts:41`) and is read-only to every form.
`CustomFieldFormSection.vue:27` and `FieldDefinitionDialog.vue:58` keep their
own refs and re-adopt from a watch, because a child that adopts an empty model
before its async parent resolves has already silently persisted an empty body
here once.

And `useCustomFields()` is **not the read path at all**. Values never come
through it. A screen that shows records makes no configuration request.

---

## 4. `ApiError` carries `.code` and `.errors` — there is no `.response`

`infrastructure/http/ApiClient.ts:23` defines `ApiError` with four things:
`message`, `status`, `errors` (Laravel's per-field 422 map) and `code` (a
machine code such as `feature_disabled`, from the body's `error` key). It is
thrown at `ApiClient.ts:148`.

**This layer is `fetch`, not axios. There is no `e.response`.** Writing
`e.response?.data?.error === 'feature_disabled'` is never true, so the branch is
dead code that no test and no build catches; written without the optional
chaining it throws a `TypeError` from inside a `catch` block, which then reports
as something else entirely. The repo has made this mistake three times and now
carries a warning comment at each site: `composables/useCustomFields.ts:63`,
`composables/useAgenda.ts:45`, `composables/useRouteOptimizer.ts:31`.

Read `e.code` and `e.errors`. The two branches that matter:

- **`code === 'feature_disabled'`** sets `disabled` and the screen says the
  workspace does not have the feature, rather than showing an empty table
  (`useCustomFields.ts:69`, rendered at the page's `featureDisabled` alert).
  The backend answers a machine code instead of an empty list precisely so this
  can be an explanation rather than a lie.
- **A non-empty `errors` map is re-thrown**, not flattened into the snackbar
  (`useCustomFields.ts:121` and `:152`). The page catches it and hands it to the
  dialog's `setFieldErrors` (`pages/settings/custom-fields/index.vue:199` for a
  create and `:214` for an edit), which
  binds it to `:error-messages` on the input the server named
  (`FieldDefinitionDialog.vue:332`, `:440`, `:550`). The server said *which*
  label is wrong; repeating that as one flat sentence above the form throws it
  away.

`retire()` is the exception and is deliberately different
(`useCustomFields.ts:171`): it never returns a 422. A refusal there is a 409
about the field's state, which is a sentence about the whole field, so it goes
to the snackbar.

---

## 5. `CustomFieldControl.vue`: a static import map with a visible fallback

`components/CustomFields/CustomFieldControl.vue:29` maps a type to a component
from **static imports** (`:2`–`:8`), not from a runtime name.

`<component :is="'TextControl'" />` would need the component registered globally,
and **a name that does not resolve renders nothing at all — no exception, no
console error, no failed build.** `npx nuxt build` is this panel's only CI gate
(`.github/workflows/build.yml`, which says so in a comment: there is no test
suite in this repo), and a build cannot see an empty box.

The map is typed `Partial<Record<CustomFieldType, unknown>>` on purpose so the
fallback arm is reachable and TypeScript knows it. **That arm is visible**
(`:72`): a type registered on the backend before this panel learned to draw it
renders a warning alert naming the type. Rendering nothing instead looks exactly
like a field that was never created, and the person who just defined it would
reasonably conclude the save failed.

Two more things live in this component rather than in seven controls:

- `CustomFieldType` is a closed union (`types/custom-fields.ts:79`), so widening
  the backend registry without teaching the panel to draw the new type is a
  build error at the point somebody updates the union.
- **Requiredness is marked once** (`:50`), by appending `*` to the label the
  controls receive. The server enforces it and answers 422, but nothing on the
  screen said the field was mandatory, so the first a person heard of it was the
  refusal. `required` is per reader — it can come from a role rule — which is why
  it is on the descriptor rather than being a property of the field.

---

## 6. The Nuxt auto-import trap

**A component's auto-import name is derived from its DIRECTORY path.**
`components/CustomFields/FieldStateChip.vue` resolves as
`CustomFieldsFieldStateChip`, not `FieldStateChip`.

Using the bare name resolves to nothing and **renders nothing at all: no
exception, no console warning, no build failure**. Three components on the
configuration screen were invisible this way and `npx nuxt build` passed clean.
Only a real headless browser found them.

Everything under `components/CustomFields/` is therefore **imported explicitly**
by every consumer, with the reason in a comment at each site:

- `pages/settings/custom-fields/index.vue:10`–`:12`
- `pages/users/index.vue:9`
- `components/agenda/AppointmentEditDialog.vue:2`
- `components/agenda/AppointmentCard.vue:2`
- `components/CustomFields/CustomFieldControl.vue:2`–`:8`

Do the same for anything new. If a component in this folder renders as blank
space, this is the first thing to check, and the build will not tell you.

---

## 7. The states a definition can be in, and why `pending` is not a spinner

| State | Chip | What it means |
|---|---|---|
| `pending` | warning, clock | The row exists; the column does not yet |
| `live` | success, tick | The column is there and readable |
| `failed` | error, alert | The reconcile refused, with a reason |
| `missing` | error, question | The definition says live, the column is not there |
| `retiring` / `retired` / `purged` | grey, archive | On its way out, or gone |

Rendered by `components/CustomFields/FieldStateChip.vue:16`; the wording is in
`i18n/locales/*.json` under `pages.customFields.state`.

**`pending` is a real state, not a loading indicator.** MySQL commits implicitly
on DDL, so the definition row and its `ALTER TABLE` cannot be one atomic act.
`POST /api/admin/custom-fields` answers **202** and a queued job on the `schema`
queue does the DDL (`infrastructure/repositories/CustomFieldRepository.ts:48`).
If Horizon is down, or the `schema` queue is not listed in the backend's
`config/horizon.php`, the job is never processed and never fails, and the field
stays `pending` for ever. The screen has to be able to say that instead of
spinning.

So the page **polls, slowly and only while something is pending** — every four
seconds, and only when `pending.length > 0`
(`pages/settings/custom-fields/index.vue:143`). It is not a progress bar.

`state_error` is a **machine code plus parameters**, translated in the panel
(`FieldStateChip.vue:37`; the six known codes are under
`pages.customFields.errors` in `i18n/locales/en.json`, including
`index_budget_exhausted`, `row_byte_budget_exhausted` and
`illegal_column_name`). The backend deliberately does not send a sentence: the
reason is produced inside a queued job whose locale is whoever dispatched it,
and it would land untranslated on an otherwise translated screen.

The states also gate the row's buttons, and the two halves are enforced
differently, which is worth knowing before trusting either:

- **Retire** is offered for `live`, `failed` and `missing`
  (`pages/settings/custom-fields/index.vue:184`), and the endpoint agrees —
  `UpdateFieldDefinitionUseCase::retire()` refuses everything else with a 409.
  `failed` and `missing` are in the list deliberately: a definition counts
  against `limits.max_custom_fields` while it is pending, live or failed, so a
  live-only rule made a lost reconcile a permanent charge on a paid quota with
  no button anywhere to release it.
- **Edit** is offered for the same three (`:172`). The endpoint is wider — it
  refuses only `retiring`, `retired` and `purged`
  (`UpdateFieldDefinitionUseCase.php:82-84`), so a `pending` field can be
  edited through the API. Hiding the button on `pending` is the panel's own
  choice while the state is still moving, not a mirror of the endpoint.

The words in the snackbars are chosen for the same reason: **"queued" for a 202
and "saved" for a 200** (`:195`, `:211`, `:226`). Saying the same word for both
would make the one that is actually queued meaningless.

---

## 8. What the configuration screen must not offer after creation

**The type and filterability are the column's shape. Once the column exists,
neither can change without rewriting the table**, which is a second reconciler
mode with its own pre-check. So:

- Both controls are **`:disabled="isEditing"`**
  (`FieldDefinitionDialog.vue:363` and `:372`).
- **Disabled rather than hidden**, with an alert giving the reason on screen
  (`:396`, `pages.customFields.structureLocked`). A control that disappears
  between the create form and the edit form reads as a bug and teaches nothing;
  one greyed out with a sentence beside it teaches the constraint.
- The update payload does not carry them at all (`:299`), and
  `UpdateCustomFieldRequest` (`types/custom-fields.ts:225`) has no place to put
  them — deliberately not `Partial<CreateCustomFieldRequest>`, so a screen
  cannot send them and be silently ignored.

**Filterability is not a display toggle.** It decides whether the column
carries a secondary index, and on the `text` type it decides the column type as
well — an indexed `VARCHAR(190)` versus an off-page `TEXT` (`TextType.php:40`).
The other six keep one column type and toggle only the index, and `textarea`
cannot be filtered at all. The table makes that visible with an "Indexed" /
"Display only" chip next to the `cf_n` column name
(`pages/settings/custom-fields/index.vue:388`), and the switch carries the
`filterableHint` caption saying it cannot be changed later.

Retiring is likewise never dressed as a delete. The action icon is
**`mdi-eye-off`, never a bin** (`:419`), and the confirmation says what actually
happens: the column is renamed and every value recorded in it stays exactly
where it is, because a field removed by accident has to be recoverable with an
`UPDATE` rather than a restore.

The budget is drawn **before anyone types**
(`components/CustomFields/FieldBudgetMeter.vue`), showing both the plan's limit
and the structural one — how many secondary indexes InnoDB will give that
table, which is usually the binding constraint. A tenant who discovers a limit
by getting an error mid-save does not trust the feature again.

---

## 9. The select option editor: the key is frozen once saved

A `select` field stores the option's **key**, not its label and not its index.
So on an option that already existed when the dialog opened, the key input is
`:readonly` and carries a hint saying it is frozen
(`FieldDefinitionDialog.vue:565`; the `saved` flag is set when the draft is
built from the definition at `:192`). The label beside it stays editable, which
is the whole point of storing a key.

- A new option's key is **derived once from its first label** and then never
  again (`:122`), so nobody has to invent one.
- **Removing an option does not erase the rows that hold it.** The stored key
  stays in the column and the value renders as the bare key — `SelectControl.vue:20`
  falls back reader's language → any authored label → the key itself. The dialog
  says so in a caption when any saved option is present (`:582`).
- Option labels are edited under **the same language tab as the field's own
  name** (`:548` binds to `option.labels[activeLocale]`), so the dialog has one
  language selector rather than two.

On the reading path the option list rides **on the descriptor**, as `items`
(`types/custom-fields.ts:21`), not fetched per control — same reason the label
does: a field cell is the highest-frequency render-path caller in the app.

---

## 10. Language tabs

The dialog draws one tab per language the tenant **offers**, plus any language
this field has already been named in (`FieldDefinitionDialog.vue:77`). The
second half is not a nicety: the backend's `available` locale set is wider than
`enabled` on purpose, because a label authored before a language was switched
off must still render and still save. Drawing only the enabled set would show a
Portuguese-only field as having no name at all, and the first save would look
like it had silently lost one. Such a tab is marked with `mdi-translate-off` and
carries an explanatory alert.

Two payloads, two rules:

- **Creating** sends only the tabs that were written (`:238`). There is nothing
  yet to remove.
- **Editing** sends **every tab the dialog drew, cleared ones included**
  (`:253`), because the backend *merges* — a locale it never hears about keeps
  whatever it had. Filtering the blanks out here is what made clearing a
  translation look like a save that did nothing: delete the Portuguese name,
  save, and it comes back.

`labels` is seeded at setup, not only from the watch (`:96`, `:99`). The dialog
is mounted with `v-if` and opened in the same tick, so `modelValue` is already
true on its first render; a watch without `immediate` does not fire for that
open, and the window items rendered `labels[locale].label` against an empty
object. That threw "Cannot read properties of undefined" on every open and the
whole language section rendered as nothing.

---

## 11. Per-role rules, and what the panel does not re-implement

The rules are **sets of role UUIDs**, not a threshold
(`FieldDefinitionDialog.vue:599`). This product's roles are flat — no rank, no
ordering column — and an admin holds several at once, so "hidden for everyone
below X" has nothing to compare against. Resolution is **deny-wins**: holding
one role that hides the field hides it, whatever else the person holds.

The roles come down **on the catalogue payload** (`CustomFieldCatalogue.roles`,
`types/custom-fields.ts:170`) rather than from `/roles`, so defining a field does
not demand the unrelated `role-read` slug of everyone who may do it.

The reading path does not evaluate any of this. The server omits fields this
reader may not see and sends `editable: false` on the ones they may not write,
so a control is read-only because the descriptor says so — 
`:readonly="!props.descriptor.editable"` in six of the seven, and `:disabled`
in `CheckboxControl.vue:29` because `v-checkbox` has no `readonly` prop — and
for no other reason.

Writes are the same shape in reverse: the server drops columns this admin may
not write and **reports which** as `ignored_fields`, surfaced by
`composables/useAgenda.ts:139` and `composables/useUsers.ts:174`. Tell the
person. A stale form must not be unsubmittable, and a silent drop is exactly the
"looked like it worked" class this feature refuses everywhere else.

---

## 12. Support sessions write nothing

A GodAdmin impersonating a tenant admin may hold a read-only token, and
`ImpersonationGuard` refuses every non-GET on the `api` group without
`impersonation:write`. Both dialogs check it up front and say so rather than
letting a 403 be how somebody finds out after typing a form:
`FieldDefinitionDialog.vue:45` and `components/agenda/AppointmentEditDialog.vue:30`,
both rendering `pages.customFields.readOnlySession`.

A screen whose save runs DDL against the tenant's own database is the worst
place to discover it.

---

## 13. Known rough edge: `colour_dark` is emitted and unread

The API sends **both** colours on every descriptor, because the server does not
know whether the reader is in light or dark mode, and a future mobile client
will need the other one. The editor collects both
(`FieldDefinitionDialog.vue:503`) and they round-trip correctly.

**This panel reads `colour` only.** `plugins/vuetify.ts:17` registers a single
theme — `APP_THEME`, imported from `@/theme/LightTheme` — and `useTenantTheme`
mutates it in place, so there is no dark theme for `colour_dark` to belong to.
`components/CustomFields/CustomFieldValue.vue:23` says so at the site.

This is a gap, not a decision that the second colour is useless. Adding a dark
theme changes how every existing screen renders, so it is its own piece of work
rather than a clause in this one.

---

## 14. Where the panel touches custom fields today

| Screen | File | What it does | Source of descriptors |
|---|---|---|---|
| Configuration | `pages/settings/custom-fields/index.vue` | Authors definitions | `GET /custom-fields` |
| Agenda card | `components/agenda/AppointmentCard.vue:24` | Draws chips in the `slot` | `Agenda.custom_fields` |
| Appointment edit | `components/agenda/AppointmentEditDialog.vue` | Edits values | `Agenda.custom_fields`, values from `GET /appointments/{id}` |
| User list / edit | `pages/users/index.vue:526` | Edits values | `GET /users`, `GET /users/{id}` |

Route guard and nav entry: `middleware/permissions.ts:26` maps
`/settings/custom-fields` to `custom-field-read`, and
`components/Layout/Full/vertical-sidebar/sidebarItem.ts:109` carries the same
slug. Managing needs `custom-field-manage`, checked per button on the page.

The configuration screen picks **entities first** with a multi-select, then
renders a table per chosen host (`pages/settings/custom-fields/index.vue:65`
onward). One stacked card per host does not survive the host list growing, and
it is meant to grow — adding a host is a class and a registration line in the
backend. The choice is remembered per viewer in `localStorage` under
`customFields.visibleHosts`, every read and write wrapped in try/catch because a
blocked store is not a reason to fail the screen, and a stored key for a host
that no longer exists is **dropped rather than rendered as an empty section**
(`:104`).

---

## 15. Adding a field type to the panel

1. The backend registers the type in `CustomFieldServiceProvider` and gives it a
   `ColumnSpec`. Nothing in the panel can do this.
2. Add the key to the `CustomFieldType` union (`types/custom-fields.ts:79`).
3. Write `components/CustomFields/controls/<Name>Control.vue`. It takes
   `descriptor` and `modelValue`, emits `update:modelValue`, honours
   `descriptor.editable` as `:readonly`, and emits **the machine value** —
   `null` for empty, a number for `integer`, a string for `decimal`, ISO
   `Y-m-d` for `date`, and `null` (not `false`) for an unanswered `checkbox`,
   because null means nobody has answered and that is different from a
   deliberate no.
4. Import it statically in `CustomFieldControl.vue` and add it to `CONTROLS`.
   Do not reach for a dynamic name.
5. Add `pages.customFields.types.<key>` to all four files in `i18n/locales/`.

Until step 4 lands, the type renders the visible warning arm rather than
nothing, which is the behaviour to preserve.
