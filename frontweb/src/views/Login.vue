<template>
  <div class="login-page">
    <div class="login-wrap">
      <div class="login-brand">
        <h1 class="login-logo">短片创作平台</h1>
        <p class="login-slogan">AI 驱动的短片与短剧创作工具</p>
      </div>

      <div class="login-card">
        <div class="login-tabs">
          <button class="login-tab" :class="{ active: mode === 'enterprise' }" @click="mode = 'enterprise'">企业登录</button>
          <button class="login-tab" :class="{ active: mode === 'platform' }" @click="mode = 'platform'">平台登录</button>
        </div>

        <div v-if="mode === 'enterprise'" class="field">
          <label>企业编码</label>
          <input v-model="orgCode" type="text" placeholder="输入企业编码" autocomplete="off" />
        </div>
        <div class="field">
          <label>账号</label>
          <input v-model="username" type="text" placeholder="输入账号" autocomplete="username" />
        </div>
        <div class="field">
          <label>密码</label>
          <input v-model="password" type="password" placeholder="输入登录密码" autocomplete="current-password" @keydown.enter="onLogin" />
        </div>

        <p v-if="error" class="login-error">{{ error }}</p>
        <button class="login-btn" :disabled="loading" @click="onLogin">{{ loading ? '登录中…' : '登 录' }}</button>
        <p class="login-hint">登录后即可开始创作，项目与素材按用户隔离</p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { authAPI } from '@/api/auth'
import { setAuth, clearAuth } from '@/utils/auth'

const router = useRouter()
const mode = ref('enterprise')
const orgCode = ref('')
const username = ref('')
const password = ref('')
const error = ref('')
const loading = ref(false)

async function onLogin() {
  if (loading.value) return
  error.value = ''
  if (!username.value.trim() || !password.value) {
    error.value = mode.value === 'enterprise' ? '请填写企业编码、账号和密码' : '请填写账号和密码'
    return
  }
  loading.value = true
  try {
    const data = await authAPI.login({
      mode: mode.value,
      org_code: mode.value === 'enterprise' ? orgCode.value.trim() : '',
      username: username.value.trim(),
      password: password.value,
    })
    setAuth(data.token, data.user)
    router.push('/')
  } catch (e) {
    error.value = e.message || '登录失败'
    if (String(e.message || '').includes('过期')) clearAuth()
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
/* 与首页浅色风格一致：淡紫底 + 靛紫辉光 + 白卡片 */
.login-page {
  min-height: 100vh;
  background: #f5f3ff;
  color: #1e1b4b;
  background-image:
    radial-gradient(ellipse 70% 45% at 50% -10%, rgba(99, 102, 241, 0.12) 0%, transparent 70%),
    radial-gradient(ellipse 50% 35% at 85% 55%, rgba(139, 92, 246, 0.07) 0%, transparent 60%);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}
.login-wrap {
  width: 100%;
  max-width: 420px;
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.login-brand { text-align: center; }
.login-logo {
  margin: 0 0 8px;
  font-size: 27px;
  font-weight: 800;
  letter-spacing: 0.02em;
  background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 50%, #9333ea 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}
.login-slogan { margin: 0; font-size: 13px; color: #6d28d9; opacity: 0.75; }
.login-card {
  background: rgba(255, 255, 255, 0.92);
  border: 1px solid rgba(99, 102, 241, 0.22);
  border-radius: 18px;
  padding: 26px 26px 30px;
  box-shadow: 0 18px 50px rgba(99, 102, 241, 0.14);
  backdrop-filter: blur(8px);
}
.login-tabs {
  display: flex;
  background: rgba(99, 102, 241, 0.08);
  border: 1px solid rgba(99, 102, 241, 0.16);
  border-radius: 12px;
  padding: 5px;
  gap: 5px;
  margin-bottom: 22px;
}
.login-tab {
  flex: 1;
  appearance: none;
  border: none;
  background: transparent;
  color: #64748b;
  font-size: 15px;
  padding: 11px 0;
  border-radius: 8px;
  cursor: pointer;
  font-family: inherit;
  transition: all 0.15s;
}
.login-tab.active {
  background: #4f46e5;
  color: #fff;
  font-weight: 700;
  box-shadow: 0 4px 12px rgba(79, 70, 229, 0.3);
}
.field { margin-bottom: 16px; }
.field label {
  display: block;
  font-size: 13px;
  color: #4f46e5;
  margin-bottom: 8px;
  font-weight: 500;
}
.field input {
  width: 100%;
  box-sizing: border-box;
  background: #fafaff;
  border: 1px solid rgba(99, 102, 241, 0.25);
  border-radius: 10px;
  color: #1e1b4b;
  font-size: 14px;
  padding: 12px 14px;
  outline: none;
  font-family: inherit;
  transition: border-color 0.15s, box-shadow 0.15s;
}
.field input::placeholder { color: #a5a0c8; }
.field input:focus {
  border-color: #7c3aed;
  box-shadow: 0 0 0 3px rgba(124, 58, 237, 0.12);
}
.login-error {
  margin: 0 0 12px;
  color: #dc2626;
  font-size: 13px;
}
.login-btn {
  width: 100%;
  appearance: none;
  border: none;
  background: linear-gradient(120deg, #4f46e5, #7c3aed);
  color: #fff;
  font-size: 16px;
  font-weight: 700;
  padding: 13px 0;
  border-radius: 10px;
  cursor: pointer;
  font-family: inherit;
  letter-spacing: 0.2em;
  transition: filter 0.15s, transform 0.15s;
  box-shadow: 0 8px 20px rgba(79, 70, 229, 0.28);
}
.login-btn:hover { filter: brightness(1.08); }
.login-btn:active { transform: translateY(1px); }
.login-btn:disabled { opacity: 0.6; cursor: not-allowed; }
.login-hint {
  margin: 14px 0 0;
  text-align: center;
  font-size: 12px;
  color: #8b7fc7;
}
</style>
