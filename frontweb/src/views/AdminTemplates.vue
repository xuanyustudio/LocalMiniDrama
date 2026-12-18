<template>
  <div class="admin-templates">
    <header class="header">
      <div class="header-inner">
        <el-button class="btn-back" @click="$router.push('/')">
          <el-icon><ArrowLeft /></el-icon>返回
        </el-button>
        <h1 class="logo"><span class="logo-main">模板管理</span></h1>
      </div>
    </header>

    <main class="main">
      <!-- 新建/编辑模板 -->
      <section class="panel">
        <h2 class="panel-title">{{ editingId ? `编辑模板 #${editingId}` : '新建模板' }}</h2>
        <div class="form">
          <div class="form-row">
            <span class="form-label">类型</span>
            <el-radio-group v-model="form.type" :disabled="!!editingId" @change="onTypeChange">
              <el-radio-button value="image">图片模板</el-radio-button>
              <el-radio-button value="video">视频模板</el-radio-button>
              <el-radio-button value="short_video">创意短片模板</el-radio-button>
              <el-radio-button value="drama">短剧模板</el-radio-button>
            </el-radio-group>
            <span v-if="editingId" class="form-tip">类型创建后不可修改</span>
          </div>
          <div class="form-row">
            <span class="form-label">{{ form.type === 'short_video' ? '内容类型' : form.type === 'drama' ? '风格分类' : '子分类' }}</span>
            <el-select v-if="form.type === 'short_video'" v-model="form.category" style="width: 100%" placeholder="选择内容类型">
              <el-option v-for="k in shortVideoKinds" :key="k.value" :label="k.label" :value="k.value" />
            </el-select>
            <el-input
              v-else
              v-model="form.category"
              :placeholder="form.type === 'drama' ? '如：都市情感 / 古风权谋 / 悬疑' : '如：人像写真 / 创意海报 / 电商主图'"
            />
          </div>
          <div class="form-row">
            <span class="form-label">标题</span>
            <el-input v-model="form.title" :placeholder="form.type === 'drama' ? '短剧标题，如：一朵一朵白云云' : form.type === 'short_video' ? '短片标题，如：小吃街探店 45 秒' : '模板标题，如：ins风3D海报'" />
          </div>
          <template v-if="form.type === 'drama'">
            <div class="form-row">
              <span class="form-label">作者 / 来源</span>
              <el-input v-model="form.author" placeholder="如：Reddit 网友 / 平台精选" />
            </div>
            <div class="form-row">
              <span class="form-label">作品介绍</span>
              <el-input v-model="form.intro" type="textarea" :rows="3" placeholder="作品介绍 / 剧情简介，用户点开模板卡片时展示" />
            </div>
          </template>
          <div class="form-row">
            <span class="form-label">{{ form.type === 'short_video' ? '短片梗概（提示词）' : form.type === 'drama' ? '故事梗概（选填）' : '提示词文本' }}</span>
            <div class="prompt-field">
              <el-input
                v-model="form.prompt_text"
                type="textarea"
                :rows="4"
                :placeholder="form.type === 'short_video' ? '制作同款时填充到「短片梗概」的文本' : form.type === 'drama' ? '制作同款时作为新项目的故事梗概' : '制作同款时自动填充到用户输入框的文本提示词'"
              />
              <!-- AI 生成：右下角浮层，按现有提示词重写为约 200 字 -->
              <div class="prompt-tools">
                <span v-if="form.prompt_text" class="prompt-len">{{ form.prompt_text.length }} 字</span>
                <el-button
                  size="small"
                  type="primary"
                  plain
                  :loading="polishingPrompt"
                  @click="onPolishPrompt"
                >
                  AI 生成
                </el-button>
              </div>
            </div>
          </div>
          <div class="form-row">
            <span class="form-label">提示词图片</span>
            <div class="upload-block">
              <el-upload :show-file-list="false" :auto-upload="false" accept="image/*" multiple :on-change="onPromptImageChange">
                <el-button size="small"><el-icon><Plus /></el-icon>添加图片</el-button>
              </el-upload>
              <div class="thumb-list">
                <div v-for="(u, i) in form.prompt_images" :key="u + i" class="thumb-item">
                  <img :src="u" />
                  <el-icon class="thumb-del" @click="form.prompt_images.splice(i, 1)"><Delete /></el-icon>
                </div>
              </div>
            </div>
          </div>
          <template v-if="form.type === 'video'">
            <div class="form-row">
              <span class="form-label">参考视频</span>
              <div class="upload-block">
                <el-upload :show-file-list="false" :auto-upload="false" accept="video/*" multiple :on-change="onPromptVideoChange">
                  <el-button size="small"><el-icon><Plus /></el-icon>添加视频</el-button>
                </el-upload>
                <div class="thumb-list">
                  <div v-for="(u, i) in form.prompt_videos" :key="u + i" class="thumb-item video">
                    <video :src="u" muted preload="metadata"></video>
                    <el-icon class="thumb-del" @click="form.prompt_videos.splice(i, 1)"><Delete /></el-icon>
                  </div>
                </div>
              </div>
            </div>
            <div class="form-row">
              <span class="form-label">音频</span>
              <div class="upload-block">
                <el-upload :show-file-list="false" :auto-upload="false" accept="audio/*" multiple :on-change="onPromptAudioChange">
                  <el-button size="small"><el-icon><Plus /></el-icon>添加音频</el-button>
                </el-upload>
                <div class="audio-list">
                  <div v-for="(u, i) in form.prompt_audios" :key="u + i" class="audio-item">
                    <span class="audio-name">{{ fileName(u) }}</span>
                    <el-icon class="thumb-del" @click="form.prompt_audios.splice(i, 1)"><Delete /></el-icon>
                  </div>
                </div>
              </div>
            </div>
          </template>
          <div v-if="form.type === 'drama'" class="form-row">
            <span class="form-label">选集</span>
            <div class="upload-block" style="width: 100%">
              <p class="form-tip" style="padding: 0 0 8px">用户点开短剧模板卡片时展示的选集列表（每集：标题 / 简介 / 时长 / 视频 / 封面）</p>
              <div v-for="(ep, i) in form.episodes" :key="'ep' + i" class="ep-editor">
                <span class="ep-no">第 {{ i + 1 }} 条</span>
                <el-input v-model="ep.title" placeholder="集标题" style="width: 150px" />
                <el-input v-model="ep.desc" placeholder="一句话简介（选填）" style="width: 190px" />
                <el-input-number v-model="ep.duration" :min="0" :max="9999" controls-position="right" style="width: 110px" />
                <el-upload :show-file-list="false" :auto-upload="false" accept="video/*" :on-change="(f) => onEpVideoChange(f, ep)">
                  <el-button size="small">视频</el-button>
                </el-upload>
                <el-upload :show-file-list="false" :auto-upload="false" accept="image/*" :on-change="(f) => onEpCoverChange(f, ep)">
                  <el-button size="small">封面</el-button>
                </el-upload>
                <span class="form-tip">{{ ep.video_url ? '✓视频' : '' }} {{ ep.cover_url ? '✓封面' : '' }}</span>
                <el-icon class="thumb-del" @click="form.episodes.splice(i, 1)"><Delete /></el-icon>
              </div>
              <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                <el-button size="small" @click="addEpisode"><el-icon><Plus /></el-icon>添加一条</el-button>
                <el-upload
                  :show-file-list="false"
                  :auto-upload="false"
                  accept="video/mp4,video/quicktime,video/webm"
                  multiple
                  :on-change="onBatchEpVideoChange"
                >
                  <el-button size="small" type="primary" plain>
                    <el-icon><Plus /></el-icon>批量添加视频
                  </el-button>
                </el-upload>
                <span class="form-tip">选择多个 mp4：每个视频自动创建一集（标题取文件名，时长自动读取）</span>
              </div>
            </div>
          </div>
          <div class="form-row">
            <span class="form-label">画幅</span>
            <el-select v-model="form.aspect_ratio" style="width: 100%">
              <el-option label="1:1" value="1:1" />
              <el-option label="16:9" value="16:9" />
              <el-option label="9:16" value="9:16" />
            </el-select>
          </div>
          <div class="form-row" v-if="form.type === 'video'">
            <span class="form-label">时长</span>
            <el-select v-model="form.duration" style="width: 100%">
              <el-option label="5 秒" :value="5" />
              <el-option label="10 秒" :value="10" />
            </el-select>
          </div>
          <div class="form-row" v-if="form.type === 'short_video'">
            <span class="form-label">目标时长</span>
            <el-select v-model="form.duration" style="width: 100%">
              <el-option label="15 秒" :value="15" />
              <el-option label="30 秒" :value="30" />
              <el-option label="45 秒" :value="45" />
              <el-option label="60 秒" :value="60" />
              <el-option label="90 秒" :value="90" />
            </el-select>
          </div>
          <div class="form-row">
            <span class="form-label">效果配置</span>
            <div class="upload-block">
              <p class="form-tip" style="padding: 0 0 8px">
                用该模板提示词生成的示例产物（{{ form.type === 'image' ? '效果图' : '效果视频' }}）——首页模板卡封面直接取第一个效果，悬停即可预览
              </p>
              <el-upload
                v-if="form.type === 'image'"
                :show-file-list="false"
                :auto-upload="false"
                accept="image/*"
                multiple
                :on-change="onEffectImageChange"
              >
                <el-button size="small"><el-icon><Plus /></el-icon>添加效果图</el-button>
              </el-upload>
              <el-upload
                v-else
                :show-file-list="false"
                :auto-upload="false"
                accept="video/*"
                multiple
                :on-change="onEffectVideoChange"
              >
                <el-button size="small"><el-icon><Plus /></el-icon>添加效果视频</el-button>
              </el-upload>
              <div class="thumb-list" v-if="form.type === 'image' && form.effect_images.length">
                <div v-for="(u, i) in form.effect_images" :key="'e' + i" class="thumb-item">
                  <img :src="u" />
                  <el-icon class="thumb-del" @click="form.effect_images.splice(i, 1)"><Delete /></el-icon>
                </div>
              </div>
              <div class="thumb-list" v-if="form.type === 'video' && form.effect_videos.length">
                <div v-for="(u, i) in form.effect_videos" :key="'ev' + i" class="thumb-item">
                  <video :src="u" muted preload="metadata"></video>
                  <el-icon class="thumb-del" @click="form.effect_videos.splice(i, 1)"><Delete /></el-icon>
                </div>
              </div>
            </div>
          </div>
          <div class="form-row">
            <span class="form-label">排序权重</span>
            <el-input-number v-model="form.sort_order" :min="0" :max="9999" />
            <span class="form-tip">大于 0 进入首页「推荐」标签，越大越靠前</span>
          </div>
          <div class="form-row">
            <el-button type="primary" :loading="creating" @click="onSubmit">{{ editingId ? '保存修改' : '创建模板' }}</el-button>
            <el-button v-if="editingId" @click="resetToCreate">取消编辑</el-button>
          </div>
        </div>
      </section>

      <!-- 模板列表（默认按上方表单选中的类型自动筛选） -->
      <section class="panel">
        <div class="panel-head">
          <h2 class="panel-title">
            已有模板（{{ filteredTemplates.length }}）
            <span v-if="!listAll" class="panel-head-sub">当前只显示「{{ typeLabel(form.type) }}」，共 {{ templates.length }} 条</span>
          </h2>
          <el-button size="small" plain @click="listAll = !listAll">
            {{ listAll ? '仅看当前类型' : '显示全部类型' }}
          </el-button>
        </div>
        <el-table :data="filteredTemplates" v-loading="loading" style="width: 100%">
          <el-table-column prop="id" label="ID" width="60" />
          <el-table-column label="类型" width="120">
            <template #default="{ row }">{{ typeLabel(row.type) }}</template>
          </el-table-column>
          <el-table-column prop="category" label="子分类" width="140" />
          <el-table-column prop="title" label="标题" min-width="160" />
          <el-table-column label="提示词载荷" width="180">
            <template #default="{ row }">
              文本 ✓ · 图 {{ row.prompt_images.length }} · 视频 {{ row.prompt_videos.length }} · 音频 {{ row.prompt_audios.length }}
            </template>
          </el-table-column>
          <el-table-column label="效果产物" width="90">
            <template #default="{ row }">
              {{ row.type === 'image' ? row.effect_images.length : row.effect_videos.length }}
            </template>
          </el-table-column>
          <el-table-column prop="sort_order" label="权重" width="80" />
          <el-table-column label="操作" width="168">
            <template #default="{ row }">
              <div class="op-btns">
                <el-button size="small" type="primary" plain @click="startEdit(row)">编辑</el-button>
                <el-button size="small" type="danger" plain @click="onDelete(row)">删除</el-button>
              </div>
            </template>
          </el-table-column>
        </el-table>
      </section>
    </main>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowLeft, Plus, Delete } from '@element-plus/icons-vue'
import { templateAPI } from '@/api/template'
import { getUser, clearAuth } from '@/utils/auth'
import { shortVideoKinds } from '@/constants/shortVideoPresets'

const templates = ref([])
const loading = ref(false)
const creating = ref(false)
// 列表筛选：默认跟随表单选中的类型；listAll 时显示全部
const listAll = ref(false)
// 提示词 AI 生成（约 200 字）
const polishingPrompt = ref(false)
async function onPolishPrompt() {
  const text = String(form.value.prompt_text || '').trim()
  if (!text) {
    ElMessage.warning('请先填写一段提示词，AI 会在此基础上改写')
    return
  }
  polishingPrompt.value = true
  try {
    const res = await templateAPI.polishPrompt({ text, type: form.value.type })
    const next = String(res?.prompt_text || '').trim()
    if (!next) {
      ElMessage.warning('AI 未返回内容，请重试')
      return
    }
    form.value.prompt_text = next
    ElMessage.success(`已重新生成提示词（${next.length} 字）`)
  } catch (e) {
    ElMessage.error(e.message || 'AI 生成失败')
  } finally {
    polishingPrompt.value = false
  }
}
const form = ref({
  type: 'image',
  category: '',
  title: '',
  prompt_text: '',
  prompt_images: [],
  prompt_videos: [],
  prompt_audios: [],
  display_image: '',
  display_video: '',
  effect_images: [],
  effect_videos: [],
  duration: 5,
  aspect_ratio: '1:1',
  sort_order: 0,
  author: '',
  intro: '',
  episodes: [],
})

/** 列表展示用：默认只看表单当前选中的类型，listAll 时看全部 */
const filteredTemplates = computed(() => {
  if (listAll.value) return templates.value
  return templates.value.filter((t) => t.type === form.value.type)
})

/** 短剧模板选集：新增 / 删除 / 逐集上传 */
function addEpisode() {
  form.value.episodes.push({ title: '', desc: '', duration: 0, video_url: '', cover_url: '' })
}
async function onEpVideoChange(file, ep) {
  try {
    const url = await doUpload(file.raw)
    if (url) ep.video_url = url
  } catch (_) {}
}

/** 读取视频时长（秒），失败返回 0 */
function readVideoDuration(file) {
  return new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(file)
      const v = document.createElement('video')
      v.preload = 'metadata'
      v.onloadedmetadata = () => {
        const d = Number(v.duration) || 0
        URL.revokeObjectURL(url)
        resolve(d)
      }
      v.onerror = () => {
        URL.revokeObjectURL(url)
        resolve(0)
      }
      v.src = url
    } catch (_) {
      resolve(0)
    }
  })
}

/** 批量添加视频：每个 mp4 自动创建一集（串行处理保证顺序与"第 N 条"一致） */
let batchEpQueue = Promise.resolve()
function onBatchEpVideoChange(file) {
  const raw = file?.raw
  if (!raw) return
  batchEpQueue = batchEpQueue
    .then(async () => {
      const url = await doUpload(raw)
      if (!url) return
      const duration = await readVideoDuration(raw)
      const title = String(raw.name || '').replace(/\.[^.]+$/, '').trim() || '未命名'
      form.value.episodes.push({
        title,
        desc: '',
        duration: Math.round(duration),
        video_url: url,
        cover_url: '',
      })
    })
    .catch(() => {})
}
async function onEpCoverChange(file, ep) {
  try {
    const url = await doUpload(file.raw)
    if (url) ep.cover_url = url
  } catch (_) {}
}

const typeLabels = { image: '图片模板', video: '视频模板', short_video: '创意短片模板', drama: '短剧模板' }
function typeLabel(t) {
  return typeLabels[t] || t
}

async function doUpload(raw) {
  if (!raw) return ''
  const res = await templateAPI.upload(raw)
  return res?.url || ''
}

async function onPromptImageChange(file) {
  try {
    const url = await doUpload(file.raw)
    if (url && form.value.prompt_images.length < 10) form.value.prompt_images.push(url)
  } catch (_) {}
}
async function onPromptVideoChange(file) {
  try {
    const url = await doUpload(file.raw)
    if (url && form.value.prompt_videos.length < 10) form.value.prompt_videos.push(url)
  } catch (_) {}
}
async function onPromptAudioChange(file) {
  try {
    const url = await doUpload(file.raw)
    if (url && form.value.prompt_audios.length < 10) form.value.prompt_audios.push(url)
  } catch (_) {}
}
function onTypeChange() {
  form.value.display_image = ''
  form.value.display_video = ''
  form.value.effect_images = []
  form.value.effect_videos = []
  form.value.aspect_ratio = form.value.type === 'image' ? '1:1' : form.value.type === 'short_video' ? '9:16' : '16:9'
  form.value.duration = form.value.type === 'short_video' ? 45 : 5
}
async function onEffectImageChange(file) {
  try {
    const url = await doUpload(file.raw)
    if (url && form.value.effect_images.length < 30) form.value.effect_images.push(url)
  } catch (_) {}
}
async function onEffectVideoChange(file) {
  try {
    const url = await doUpload(file.raw)
    if (url && form.value.effect_videos.length < 30) form.value.effect_videos.push(url)
  } catch (_) {}
}

const editingId = ref(null)

function blankForm(type) {
  return {
    type,
    category: '',
    title: '',
    prompt_text: '',
    prompt_images: [],
    prompt_videos: [],
    prompt_audios: [],
    display_image: '',
    display_video: '',
    effect_images: [],
    effect_videos: [],
    duration: type === 'short_video' ? 45 : 5,
    aspect_ratio: type === 'image' ? '1:1' : type === 'short_video' ? '9:16' : '16:9',
    sort_order: 0,
    author: '',
    intro: '',
    episodes: [],
  }
}

function resetToCreate() {
  editingId.value = null
  form.value = blankForm('image')
}

/** 从列表进入编辑：把模板数据回填到表单 */
function startEdit(row) {
  editingId.value = row.id
  form.value = {
    type: row.type,
    category: row.category || '',
    title: row.title || '',
    prompt_text: row.prompt_text || '',
    prompt_images: [...(row.prompt_images || [])],
    prompt_videos: [...(row.prompt_videos || [])],
    prompt_audios: [...(row.prompt_audios || [])],
    display_image: row.display_image || '',
    display_video: row.display_video || '',
    effect_images: [...(row.effect_images || [])],
    effect_videos: [...(row.effect_videos || [])],
    duration: Number(row.duration) || 5,
    aspect_ratio: row.aspect_ratio || (row.type === 'image' ? '1:1' : '16:9'),
    sort_order: row.sort_order || 0,
    author: row.author || '',
    intro: row.intro || '',
    episodes: (row.episodes || []).map((e) => ({
      title: e.title || '',
      desc: e.desc || '',
      duration: Number(e.duration) || 0,
      video_url: e.video_url || '',
      cover_url: e.cover_url || '',
    })),
  }
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

async function onSubmit() {
  if (!form.value.title.trim()) {
    ElMessage.warning('标题必填')
    return
  }
  creating.value = true
  try {
    if (editingId.value) {
      await templateAPI.update(editingId.value, { ...form.value })
      ElMessage.success('模板已更新')
    } else {
      await templateAPI.create({ ...form.value })
      ElMessage.success('模板已创建')
    }
    resetToCreate()
    load()
  } catch (_) {
    /* 拦截器已提示 */
  } finally {
    creating.value = false
  }
}

async function onDelete(row) {
  try {
    await ElMessageBox.confirm(`确定删除模板「${row.title}」吗？`, '删除确认', { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' })
  } catch { return }
  try {
    await templateAPI.remove(row.id)
    ElMessage.success('已删除')
    if (editingId.value === row.id) resetToCreate()
    load()
  } catch (_) {}
}

function fileName(u) {
  try {
    return decodeURIComponent(String(u).split('/').pop() || '音频')
  } catch (_) {
    return '音频'
  }
}

async function load() {
  loading.value = true
  try {
    templates.value = (await templateAPI.list({})) || []
  } catch (_) {} finally { loading.value = false }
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
.ep-editor {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 8px 0;
  border-bottom: 1px dashed rgba(148, 163, 184, 0.2);
}
.ep-no { font-size: 12px; color: #94a3b8; min-width: 48px; }
.op-btns { display: flex; align-items: center; gap: 8px; flex-wrap: nowrap; }
.op-btns :deep(.el-button) { margin-left: 0; }
.admin-templates { min-height: 100vh; background: #08080d; color: #e4e4e7; }
.header {
  background: rgba(12, 12, 18, 0.85);
  border-bottom: 1px solid rgba(99, 102, 241, 0.18);
  padding: 12px 24px;
  position: sticky;
  top: 0;
  z-index: 10;
}
.header-inner { max-width: min(1000px, 94vw); margin: 0 auto; display: flex; align-items: center; gap: 16px; }
.logo { margin: 0; font-size: 18px; }
.main { padding: 24px; }
.panel {
  max-width: min(1000px, 94vw);
  margin: 0 auto 20px;
  background: rgba(17, 17, 26, 0.72);
  border: 1px solid rgba(99, 102, 241, 0.18);
  border-radius: 14px;
  padding: 20px 22px;
}
.panel-title { margin: 0 0 14px; font-size: 15px; font-weight: 600; color: #a5b4fc; }
/* 列表头：标题 + 类型筛选开关 */
.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}
.panel-head .panel-title { margin: 0; }
.panel-head-sub { margin-left: 10px; font-size: 12px; font-weight: 400; color: #94a3b8; }
.form { display: flex; flex-direction: column; gap: 14px; }
.form-row { display: flex; align-items: flex-start; gap: 12px; }
.form-label { width: 84px; flex: none; font-size: 13px; color: #94a3b8; padding-top: 8px; }
/* 提示词输入区：AI 生成按钮浮在右下角 */
.prompt-field { position: relative; flex: 1; min-width: 0; display: flex; }
.prompt-field > .el-textarea { flex: 1; }
.prompt-field :deep(.el-textarea__inner) { padding-bottom: 34px; }
.prompt-tools {
  position: absolute;
  right: 8px;
  bottom: 8px;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 8px;
}
.prompt-len { font-size: 12px; color: #94a3b8; }
.form-row > .el-input, .form-row > .el-input-number, .form-row > .el-select, .form-row > .el-radio-group { flex: 1; }
.form-tip { font-size: 12px; color: #64748b; padding-top: 8px; }
.upload-block { flex: 1; display: flex; flex-direction: column; gap: 10px; }
.thumb-list { display: flex; flex-wrap: wrap; gap: 10px; }
.thumb-item {
  position: relative;
  width: 84px;
  height: 84px;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid rgba(99, 102, 241, 0.3);
  background: rgba(99, 102, 241, 0.06);
}
.thumb-item img, .thumb-item video { width: 100%; height: 100%; object-fit: cover; display: block; }
.thumb-item.display { width: 180px; height: 120px; }
.thumb-del {
  position: absolute;
  top: 3px;
  right: 3px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.65);
  color: #f87171;
  font-size: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.audio-list { display: flex; flex-direction: column; gap: 6px; }
.audio-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: rgba(99, 102, 241, 0.08);
  border: 1px solid rgba(99, 102, 241, 0.25);
  border-radius: 8px;
  padding: 6px 10px;
  font-size: 12px;
  color: #c7d2fe;
  max-width: 380px;
}
.type-tag { font-size: 12px; padding: 2px 10px; border-radius: 999px; }
.type-tag.image { background: rgba(132, 204, 22, 0.14); color: #a3e635; }
.type-tag.video { background: rgba(99, 102, 241, 0.14); color: #c7d2fe; }
html.light .admin-templates { background: #f4f5fb; color: #1e293b; }
html.light .header { background: rgba(255, 255, 255, 0.9); }
html.light .panel { background: rgba(255, 255, 255, 0.9); }
</style>
