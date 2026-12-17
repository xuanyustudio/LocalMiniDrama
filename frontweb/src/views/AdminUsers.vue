<template>
  <div class="admin-users">
    <header class="header">
      <div class="header-inner">
        <el-button class="btn-back" @click="$router.push('/')">
          <el-icon><ArrowLeft /></el-icon>返回
        </el-button>
        <h1 class="logo"><span class="logo-main">用户管理</span></h1>
      </div>
    </header>

    <main class="main">
      <section class="panel">
        <h2 class="panel-title">新建用户</h2>
        <div class="create-form">
          <div class="form-row">
            <span class="form-label">账号</span>
            <el-input v-model="form.username" placeholder="登录账号" />
          </div>
          <div class="form-row">
            <span class="form-label">密码</span>
            <el-input v-model="form.password" type="password" placeholder="至少 6 位" show-password />
          </div>
          <div class="form-row">
            <span class="form-label">显示名</span>
            <el-input v-model="form.display_name" placeholder="选填" />
          </div>
          <div class="form-row">
            <span class="form-label">企业编码</span>
            <el-input v-model="form.org_code" placeholder="企业用户必填；平台账号留空" />
          </div>
          <div class="form-row">
            <span class="form-label">角色</span>
            <el-select v-model="form.role" style="width: 100%">
              <el-option label="普通用户" value="user" />
              <el-option label="管理员" value="admin" />
            </el-select>
          </div>
          <div class="form-row">
            <el-button type="primary" :loading="creating" @click="onCreate">创建用户</el-button>
          </div>
        </div>
      </section>

      <section class="panel">
        <h2 class="panel-title">用户列表</h2>
        <el-table :data="users" v-loading="loading" style="width: 100%">
          <el-table-column prop="id" label="ID" width="60" />
          <el-table-column prop="username" label="账号" min-width="120" />
          <el-table-column prop="display_name" label="显示名" min-width="120" />
          <el-table-column prop="org_code" label="企业编码" width="120">
            <template #default="{ row }">{{ row.org_code || '-' }}</template>
          </el-table-column>
          <el-table-column prop="role" label="角色" width="100">
            <template #default="{ row }">
              <span class="role-tag" :class="row.role">{{ row.role === 'admin' ? '管理员' : '用户' }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="created_at" label="创建时间" min-width="160">
            <template #default="{ row }">{{ formatTime(row.created_at) }}</template>
          </el-table-column>
        </el-table>
      </section>
    </main>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { ArrowLeft } from '@element-plus/icons-vue'
import { authAPI } from '@/api/auth'
import { getUser, clearAuth } from '@/utils/auth'

const users = ref([])
const loading = ref(false)
const creating = ref(false)
const form = ref({ username: '', password: '', display_name: '', org_code: '', role: 'user' })

async function load() {
  loading.value = true
  try {
    users.value = (await authAPI.listUsers()) || []
  } catch (_) {
    /* 拦截器已提示 */
  } finally {
    loading.value = false
  }
}

async function onCreate() {
  if (!form.value.username.trim() || !form.value.password) {
    ElMessage.warning('账号和密码必填')
    return
  }
  creating.value = true
  try {
    await authAPI.createUser({ ...form.value, org_code: form.value.org_code.trim() })
    ElMessage.success('用户已创建')
    form.value = { username: '', password: '', display_name: '', org_code: '', role: 'user' }
    load()
  } catch (_) {
    /* 拦截器已提示 */
  } finally {
    creating.value = false
  }
}

function formatTime(iso) {
  if (!iso) return '-'
  try {
    return new Date(iso).toLocaleString('zh-CN', { hour12: false })
  } catch (_) {
    return iso
  }
}

onMounted(() => {
  const u = getUser()
  if (!u || u.role !== 'admin') {
    ElMessage.error('需要管理员权限')
    if (!u) clearAuth()
    return
  }
  load()
})
</script>

<style scoped>
.admin-users {
  min-height: 100vh;
  background: #08080d;
  color: #e4e4e7;
}
.header {
  background: rgba(12, 12, 18, 0.85);
  border-bottom: 1px solid rgba(99, 102, 241, 0.18);
  padding: 12px 24px;
  position: sticky;
  top: 0;
  z-index: 10;
}
.header-inner { max-width: min(900px, 94vw); margin: 0 auto; display: flex; align-items: center; gap: 16px; }
.logo { margin: 0; font-size: 18px; }
.main { padding: 24px; }
.panel {
  max-width: min(900px, 94vw);
  margin: 0 auto 20px;
  background: rgba(17, 17, 26, 0.72);
  border: 1px solid rgba(99, 102, 241, 0.18);
  border-radius: 14px;
  padding: 20px 22px;
}
.panel-title { margin: 0 0 14px; font-size: 15px; font-weight: 600; color: #a5b4fc; }
.create-form { display: flex; flex-direction: column; gap: 12px; max-width: 480px; }
.form-row { display: flex; align-items: center; gap: 12px; }
.form-label { width: 72px; flex: none; font-size: 13px; color: #94a3b8; }
.role-tag { font-size: 12px; padding: 2px 10px; border-radius: 999px; }
.role-tag.admin { background: rgba(234, 179, 8, 0.14); color: #fde047; }
.role-tag.user { background: rgba(99, 102, 241, 0.14); color: #c7d2fe; }
html.light .admin-users { background: #f4f5fb; color: #1e293b; }
html.light .header { background: rgba(255, 255, 255, 0.9); }
html.light .panel { background: rgba(255, 255, 255, 0.9); }
</style>
