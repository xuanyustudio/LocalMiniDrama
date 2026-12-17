<template>
  <div class="short-film-detail">
    <header class="header">
      <div class="header-inner">
        <el-button class="btn-back" @click="$router.push('/')">
          <el-icon><ArrowLeft /></el-icon>返回
        </el-button>
        <h1 class="logo"><span class="logo-main">短片创作平台</span></h1>
        <div class="header-actions">
          <el-button type="primary" class="btn-regen" :loading="regenerating" :disabled="isProcessing" @click="onRegenerate">
            <el-icon><RefreshRight /></el-icon>重新生成
          </el-button>
        </div>
      </div>
    </header>

    <main class="main" v-loading="loading">
      <div class="detail-wrap" v-if="film">
        <!-- 创作输入 -->
        <section class="panel">
          <h2 class="panel-title">创作输入</h2>
          <p class="prompt-text">{{ film.prompt || '（无描述）' }}</p>
          <div v-if="film.ref_images && film.ref_images.length" class="ref-grid">
            <el-image
              v-for="(img, i) in film.ref_images"
              :key="i"
              :src="img"
              :initial-index="i"
              :preview-src-list="film.ref_images"
              fit="cover"
              class="ref-img"
            />
          </div>
          <div class="input-meta">
            <span class="badge">时长 {{ film.duration }}s</span>
            <span class="badge">画幅 {{ film.aspect_ratio }}</span>
            <span class="badge badge-time">创建于 {{ formatTime(film.created_at) }}</span>
          </div>
        </section>

        <!-- 生成进度与输出 -->
        <section class="panel">
          <h2 class="panel-title">生成进度与输出</h2>

          <div v-if="isProcessing" class="state-box state-processing">
            <el-icon class="spin"><Loading /></el-icon>
            <div class="state-text">
              <p class="state-main">视频生成中，通常需要 1～3 分钟，页面会自动刷新…</p>
              <p class="state-sub">任务已提交到生成网关，完成后视频会展示在这里</p>
            </div>
          </div>

          <div v-else-if="latest && latest.status === 'failed'" class="state-box state-failed">
            <div class="state-text">
              <p class="state-main">生成失败：{{ latest.error_msg || '未知错误' }}</p>
            </div>
            <el-button type="primary" size="small" :loading="regenerating" @click="onRegenerate">重试</el-button>
          </div>

          <div v-else-if="playUrl" class="output-box">
            <video :key="playUrl" :src="playUrl" controls class="output-video"></video>
            <div class="output-actions">
              <a :href="playUrl" :download="downloadName" target="_blank" rel="noopener">
                <el-button size="small"><el-icon><Download /></el-icon>下载视频</el-button>
              </a>
            </div>
          </div>

          <div v-else class="state-box">
            <p class="state-sub">还没有生成任务，点击右上角「重新生成」开始创作</p>
          </div>
        </section>

        <!-- 任务历史 -->
        <section class="panel" v-if="film.tasks && film.tasks.length > 1">
          <h2 class="panel-title">任务历史</h2>
          <div class="task-row" v-for="t in film.tasks" :key="t.id">
            <span class="task-status" :class="'is-' + t.status">{{ statusText(t.status) }}</span>
            <span class="task-id">任务 #{{ t.id }}</span>
            <span class="task-meta">{{ t.duration }}s · {{ t.aspect_ratio }} · {{ formatTime(t.created_at) }}</span>
            <span v-if="t.error_msg" class="task-error">{{ t.error_msg }}</span>
          </div>
        </section>
      </div>
    </main>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowLeft, RefreshRight, Download, Loading } from '@element-plus/icons-vue'
import { shortFilmAPI } from '@/api/shortFilm'

const route = useRoute()
const film = ref(null)
const loading = ref(false)
const regenerating = ref(false)
let timer = null

const latest = computed(() => film.value?.latest_task || film.value?.tasks?.[0] || null)
const isProcessing = computed(() => ['processing', 'queued'].includes(latest.value?.status))

const playUrl = computed(() => {
  const t = latest.value
  if (!t || t.status !== 'completed') return ''
  const lp = String(t.local_path || '').trim()
  if (lp) return '/static/' + lp.replace(/^\//, '')
  const u = String(t.video_url || '').trim()
  if (/^https?:\/\//i.test(u)) return u
  return ''
})
const downloadName = computed(() => `${film.value?.title || 'short-film'}.mp4`)

async function load(silent = false) {
  if (!silent) loading.value = true
  try {
    film.value = await shortFilmAPI.get(route.params.id)
  } catch (_) {
    /* 拦截器已提示 */
  } finally {
    if (!silent) loading.value = false
  }
}

function startPolling() {
  timer = setInterval(() => {
    if (isProcessing.value) load(true)
  }, 4000)
}

async function onRegenerate() {
  regenerating.value = true
  try {
    film.value = await shortFilmAPI.generate(route.params.id)
    ElMessage.success('已重新提交生成')
  } catch (_) {
    /* 拦截器已提示 */
  } finally {
    regenerating.value = false
  }
}

function statusText(s) {
  return { queued: '排队中', processing: '生成中', completed: '已完成', failed: '失败' }[s] || (s || '未知')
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
  load()
  startPolling()
})
onUnmounted(() => {
  if (timer) clearInterval(timer)
})
</script>

<style scoped>
.short-film-detail {
  min-height: 100vh;
  background: #08080d;
  color: #e4e4e7;
  background-image:
    radial-gradient(ellipse 70% 45% at 50% -10%, rgba(99, 102, 241, 0.18) 0%, transparent 70%),
    radial-gradient(ellipse 50% 35% at 85% 55%, rgba(139, 92, 246, 0.1) 0%, transparent 60%);
}
.header {
  background: rgba(12, 12, 18, 0.82);
  backdrop-filter: blur(16px);
  border-bottom: 1px solid rgba(99, 102, 241, 0.18);
  padding: 12px 24px;
  position: sticky;
  top: 0;
  z-index: 100;
}
.header-inner {
  max-width: min(1100px, 94vw);
  margin: 0 auto;
  display: flex;
  align-items: center;
  gap: 16px;
}
.logo {
  margin: 0;
  font-size: 18px;
  flex: 1;
}
.header-actions { display: flex; gap: 8px; }
.btn-back { --el-button-bg-color: rgba(99, 102, 241, 0.08); --el-button-border-color: rgba(99, 102, 241, 0.3); }

.main { padding: 28px 24px 60px; }
.detail-wrap { max-width: min(860px, 94vw); margin: 0 auto; display: flex; flex-direction: column; gap: 20px; }

.panel {
  background: rgba(17, 17, 26, 0.72);
  border: 1px solid rgba(99, 102, 241, 0.18);
  border-radius: 14px;
  padding: 20px 22px;
}
.panel-title {
  margin: 0 0 14px;
  font-size: 15px;
  font-weight: 600;
  color: #a5b4fc;
}
.prompt-text {
  margin: 0 0 14px;
  white-space: pre-wrap;
  line-height: 1.7;
  color: #e4e4e7;
}
.ref-grid { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 14px; }
.ref-img { width: 120px; height: 120px; border-radius: 10px; border: 1px solid rgba(99, 102, 241, 0.25); }
.input-meta { display: flex; flex-wrap: wrap; gap: 8px; }
.badge {
  font-size: 12px;
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(99, 102, 241, 0.12);
  border: 1px solid rgba(99, 102, 241, 0.28);
  color: #c7d2fe;
}
.badge-time { background: transparent; border-color: rgba(148, 163, 184, 0.3); color: #94a3b8; }

.state-box {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px;
  border-radius: 12px;
  background: rgba(99, 102, 241, 0.06);
  border: 1px dashed rgba(99, 102, 241, 0.3);
}
.state-processing { color: #a5b4fc; }
.state-failed { border-color: rgba(239, 68, 68, 0.4); background: rgba(239, 68, 68, 0.06); color: #fca5a5; }
.state-main { margin: 0 0 4px; font-weight: 500; }
.state-sub { margin: 0; font-size: 12px; color: #94a3b8; }
.spin { font-size: 26px; animation: spin 1.2s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

.output-box { display: flex; flex-direction: column; gap: 12px; }
.output-video { width: 100%; max-height: 60vh; border-radius: 12px; background: #000; }
.output-actions { display: flex; justify-content: flex-end; }

.task-row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 10px 4px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.12);
  font-size: 13px;
}
.task-row:last-child { border-bottom: none; }
.task-status {
  font-size: 12px;
  padding: 2px 10px;
  border-radius: 999px;
}
.task-status.is-completed { background: rgba(34, 197, 94, 0.12); color: #4ade80; }
.task-status.is-processing, .task-status.is-queued { background: rgba(234, 179, 8, 0.12); color: #fde047; }
.task-status.is-failed { background: rgba(239, 68, 68, 0.12); color: #f87171; }
.task-id { color: #c7d2fe; }
.task-meta { color: #94a3b8; }
.task-error { color: #f87171; font-size: 12px; }

html.light .short-film-detail { background: #f4f5fb; color: #1e1b4b; }
html.light .header { background: rgba(255, 255, 255, 0.85); }
html.light .panel { background: rgba(255, 255, 255, 0.9); border-color: rgba(99, 102, 241, 0.2); }
html.light .prompt-text { color: #1e293b; }
html.light .state-sub { color: #64748b; }
</style>
