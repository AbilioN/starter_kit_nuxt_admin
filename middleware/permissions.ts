import { tenantLoginPath } from '~/utils/tenant'

export default defineNuxtRouteMiddleware((to) => {
  const { isAuthenticated } = useAuth()
  const { hasPermission, isSuperAdmin } = usePermissions()

  // Verificar se o usuário está autenticado
  if (!isAuthenticated.value) {
    return navigateTo(tenantLoginPath())
  }

  // Definir permissões necessárias para cada rota
  const routePermissions: Record<string, string[]> = {
    '/': [], // Dashboard não precisa de permissão específica
    '/dashboard': [], // Dashboard não precisa de permissão específica
    '/users': ['user-read'],
    '/users/create': ['user-create'],
    '/users/edit': ['user-update'],
    '/users/delete': ['user-delete'],
    '/admins': ['admin-read'],
    '/admins/create': ['admin-create'],
    '/admins/edit': ['admin-update'],
    '/admins/delete': ['admin-delete'],
    '/roles': ['role-assign'],
    '/roles/create': ['role-create'],
    '/roles/edit': ['role-update'],
    '/roles/delete': ['role-delete'],
    '/settings/custom-fields': ['custom-field-read'],
    '/templates': ['template-read'],
    '/templates/create': ['template-create'],
    '/chat': ['chat-read'],
    '/chat/manage': ['chat-manage'],
    '/roles/assign': ['role-assign'],
    '/data': ['data-import', 'data-export'],
    '/contacts': ['contact-read'],
    '/deals': ['deal-read'],
    '/sales': ['deal-read'],
    '/proposals': ['deal-read'],
    '/events': ['event-read', 'event-manage', 'seat-sell', 'deal-read'],
    '/settings/pipelines': ['deal-read', 'pipeline-manage'],
    '/settings/spaces': ['resource-read'],
    '/settings/spaces/catalogue': ['resource-read'],
    '/settings/public-profile': ['setting-read'],
    '/settings/menus': ['menu-manage'],
    '/settings/proposals': ['setting-read'],
    '/settings/reminders': ['setting-read'],
    '/settings/lead-forms': ['lead-form-manage'],
    '/settings/lead-forms/new': ['lead-form-manage'],
  }

  const requiredPermissions = routePermissions[to.path]

  // Se a rota não tem permissões definidas, permitir acesso
  if (!requiredPermissions || requiredPermissions.length === 0) {
    return
  }

  // Super admin tem acesso a tudo
  if (isSuperAdmin.value) {
    return
  }

  // Verificar se o usuário tem pelo menos uma das permissões necessárias
  const hasRequiredPermission = requiredPermissions.some(permission => 
    hasPermission(permission)
  )

  if (!hasRequiredPermission) {
    // Redirecionar para página de acesso negado ou dashboard
    throw createError({
      statusCode: 403,
      statusMessage: 'Acesso negado. Você não tem permissão para acessar esta página.'
    })
  }
})
