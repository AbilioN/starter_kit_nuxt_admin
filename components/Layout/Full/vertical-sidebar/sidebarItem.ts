export interface menu {
  header?: string;
  title?: string;
  icon?: any;
  to?: string;
  chip?: string;
  BgColor?: string;
  chipBgColor?: string;
  chipColor?: string;
  chipVariant?: string;
  chipIcon?: string;
  children?: menu[];
  disabled?: boolean;
  type?: string;
  subCaption?: string;
  external?: boolean;
  /** One slug, or several of which any one is enough. */
  permission?: string | string[];
}

// title/header hold i18n keys (resolved via $t() in NavItem/NavGroup/NavCollapse),
// not literal display text — this array is a static module-level singleton,
// evaluated once, so it can't hold already-translated strings.
const sidebarItem: menu[] = [
  { header: "nav.home" },
  {
    title: "nav.dashboard",
    icon: "graph-new-linear",
    to: "/dashboard",
  },
  {
    title: "nav.myProfile",
    icon: "user-circle-bold",
    to: "/profile",
  },
  { header: "nav.management" },
  {
    title: "nav.users",
    icon: "users-group-rounded-line-duotone",
    to: "/users",
    permission: "user-read",
  },
  {
    title: "nav.administrators",
    icon: "shield-user-outline",
    to: "/admins",
    permission: "admin-read",
  },
  {
    title: "nav.roles",
    icon: "shield-keyhole-linear",
    to: "/roles",
    permission: "role-assign",
  },
  {
    title: "nav.auditLogs",
    icon: "clipboard-text-linear",
    to: "/audit",
    permission: "audit-read",
  },
  {
    title: "nav.contacts",
    icon: "user-id-linear",
    to: "/contacts",
    permission: "contact-read",
  },
  {
    title: "nav.deals",
    icon: "hand-money-linear",
    to: "/deals",
    permission: "deal-read",
  },
  {
    // The sales dashboard (root docs/34): over the deals the reader can read.
    title: "nav.sales",
    icon: "graph-up-linear",
    to: "/sales",
    permission: "deal-read",
  },
  {
    // Named in the help corpus (backend resources/help/en/proposals.md): "Management > Proposals".
    title: "nav.proposals",
    icon: "file-text-linear",
    to: "/proposals",
    permission: "deal-read",
  },
  {
    title: "nav.events",
    icon: "ticket-linear",
    to: "/events",
    // A deal's dates (deal-read), the tenant's own events (event-*), and the
    // box office (seat-sell) all live on this one calendar.
    permission: ["event-read", "event-manage", "seat-sell", "deal-read"],
  },
  {
    title: "nav.agenda",
    icon: "calendar-linear",
    to: "/agenda",
    // Hidden from anyone who cannot read it. The feature flag is a separate
    // matter and is handled on the page: an admin whose workspace has the
    // agenda switched off should be told so, not silently shown nothing.
    permission: "appointment-read",
  },
  {
    title: "nav.dataTransfer",
    icon: "transfer-vertical-line-duotone",
    to: "/data",
    // Either half of the screen is enough to open it; each tab checks its own.
    permission: ["data-import", "data-export"],
  },
  {
    title: "nav.chats",
    icon: "chat-round-line-duotone",
    to: "/chats",
    permission: "chat-manage",
  },
  {
    title: "nav.files",
    icon: "folder-with-files-line-duotone",
    to: "/files",
    permission: "file-read",
  },
  {
    title: "nav.templates",
    icon: "document-text-linear",
    to: "/templates",
    permission: "template-read",
  },
  {
    title: "nav.notifications",
    icon: "bell-outline",
    to: "/notifications",
  },
  {
    title: "nav.settings",
    icon: "settings-linear",
    to: "/settings",
    permission: "setting-read",
    children: [
      {
        title: "nav.settingsGeneral",
        to: "/settings",
      },
      {
        title: "nav.settingsFeatureFlags",
        to: "/settings/features",
      },
      {
        title: "nav.settingsCustomFields",
        to: "/settings/custom-fields",
        permission: "custom-field-read",
      },
      {
        title: "nav.settingsAssistant",
        to: "/settings/assistant",
        permission: "document-read",
      },
      {
        title: "nav.settingsLanguages",
        to: "/settings/languages",
        permission: "setting-read",
      },
      {
        title: "nav.settingsAgendaVocabulary",
        to: "/settings/agenda-vocabulary",
        permission: "appointment-read",
      },
      {
        title: "nav.settingsPipelines",
        to: "/settings/pipelines",
        permission: ["deal-read", "pipeline-manage"],
      },
      {
        title: "nav.settingsSpaces",
        to: "/settings/spaces",
        permission: "resource-read",
      },
      {
        title: "nav.settingsMenus",
        to: "/settings/menus",
        permission: "menu-manage",
      },
      {
        title: "nav.settingsProposals",
        to: "/settings/proposals",
        permission: "setting-read",
      },
      {
        title: "nav.settingsReminders",
        to: "/settings/reminders",
        permission: "setting-read",
      },
      {
        title: "nav.settingsLeadForms",
        to: "/settings/lead-forms",
        permission: "lead-form-manage",
      },
      {
        title: "nav.settingsPublicProfile",
        to: "/settings/public-profile",
        permission: "setting-read",
      },
    ],
  },
];

export default sidebarItem;
