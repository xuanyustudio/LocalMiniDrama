import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: () => import('@/views/Login.vue'),
      meta: { title: '登录', public: true }
    },
    {
      path: '/',
      name: 'list',
      component: () => import('@/views/FilmList.vue'),
      meta: { title: '项目列表' }
    },
    {
      path: '/drama/:id',
      name: 'drama-detail',
      component: () => import('@/views/DramaDetail.vue'),
      meta: { title: '剧集管理' }
    },
    {
      path: '/short-films/:id',
      name: 'short-film-detail',
      component: () => import('@/views/ShortFilmDetail.vue'),
      meta: { title: '短片项目' }
    },
    {
      path: '/film/:id',
      name: 'film',
      component: () => import('@/views/FilmCreate.vue'),
      meta: { title: 'AI 视频生成' }
    },
    {
      path: '/film/:id/canvas',
      name: 'film-canvas',
      component: () => import('@/views/DramaCanvas.vue'),
      meta: { title: '画布模式' }
    },
    {
      path: '/ai-config',
      name: 'ai-config',
      component: () => import('@/views/AiConfig.vue'),
      meta: { title: 'AI 配置' }
    },
    {
      path: '/admin-users',
      name: 'admin-users',
      component: () => import('@/views/AdminUsers.vue'),
      meta: { title: '用户管理', adminOnly: true }
    },
    {
      path: '/admin-templates',
      name: 'admin-templates',
      component: () => import('@/views/AdminTemplates.vue'),
      meta: { title: '模板管理', adminOnly: true }
    },
    {
      path: '/free-create',
      name: 'free-create',
      component: () => import('@/views/FreeCreate.vue'),
      meta: { title: '自由创作' }
    },
    {
      path: '/media-library',
      name: 'media-library',
      component: () => import('@/views/MediaLibrary.vue'),
      meta: { title: '媒体素材库' }
    }
  ]
})

router.beforeEach((to) => {
  if (to.meta.title) {
    document.title = `${to.meta.title} - LocalMiniDrama`
  }
  // 登录守卫：未登录只能进登录页
  const token = localStorage.getItem('lmd_token')
  if (!to.meta.public && !token) {
    return { name: 'login' }
  }
  if (to.name === 'login' && token) {
    return { name: 'list' }
  }
  // 管理员页面：非管理员拦回首页
  if (to.meta.adminOnly) {
    let user = null
    try {
      user = JSON.parse(localStorage.getItem('lmd_user') || 'null')
    } catch (_) {}
    if (!user || user.role !== 'admin') {
      return { name: 'list' }
    }
  }
  return true
})

export default router
