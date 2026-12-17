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
            </el-radio-group>
            <span v-if="editingId" class="form-tip">类型创建后不可修改</span>
          </div>
          <div class="form-row">
            <span class="form-label">子分类</span>
            <el-input v-model="form.category" placeholder="如：人像写真 / 创意海报 / 电商主图" />
          </div>
          <div class="form-row">
            <span class="form-label">标题</span>
            <el-input v-model="form.title" placeholder="模板标题，如：ins风3D海报" />
          </div>
          <div class="form-row">
            <span class="form-label">提示词文本</span>
            <el-input v-model="form.prompt_text" type="textarea" :rows="4" placeholder="制作同款时自动填充到用户输入框的文本提示词" />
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
          <div class="form-row">
            <span class="form-label">{{ form.type === 'image' ? '展示图片' : '展示视频' }}</span>
            <div class="upload-block">
              <el-upload :show-file-list="false" :auto-upload="false" :accept="form.type === 'image' ? 'image/*' : 'video/*'" :on-change="onDisplayChange">
                <el-button size="small"><el-icon><Plus /></el-icon>{{ form.type === 'image' ? '上传展示图' : '上传展示视频' }}</el-button>
              </el-upload>
              <div v-if="form.display_image || form.display_video" class="thumb-item display">
                <img v-if="form.display_image" :src="form.display_image" />
                <video v-else-if="form.display_video" :src="form.display_video" muted preload="metadata"></video>
                <el-icon class="thumb-del" @click="form.display_image = ''; form.display_video = ''"><Delete /></el-icon>
              </div>
            </div>
          </div>
          <div class="form-row">
            <span class="form-label">效果配置</span>
            <div class="upload-block">
              <p class="form-tip" style="padding: 0 0 8px">
                用该模板提示词生成的示例产物（{{ form.type === 'image' ? '效果图' : '效果视频' }}），展示给用户看「能生成的效果」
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
            <span class="form-tip">越大越靠前</span>
          </div>
          <div class="form-row">
            <el-button type="primary" :loading="creating" @click="onSubmit">{{ editingId ? '保存修改' : '创建模板' }}</el-button>
            <el-button v-if="editingId" @click="resetToCreate">取消编辑</el-button>
          </div>
        </div>
      </section>

      <!-- 模板列表 -->
      <section class="panel">
        <h2 class="panel-title">已有模板（{{ templates.length }}）</h2>
        <el-table :data="templates" v-loading="loading" style="width: 100%">
          <el-table-column prop="id" label="ID" width="60" />
          <el-table-column prop="type" label="类型" width="90">
            <template #default="{ row }">
              <span class="type-tag" :class="row.type">{{ row.type === 'image' ? '图片' : '视频' }}</span>
            </template>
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
          <el-table-column label="操作" width="130">
            <template #default="{ row }">
              <el-button size="small" type="primary" plain @click="startEdit(row)">编辑</el-button>
              <el-button size="small" type="danger" plain @click="onDelete(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
      </section>
    </main>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowLeft, Plus, Delete } from '@element-plus/icons-vue'
import { templateAPI } from '@/api/template'
import { getUser, clearAuth } from '@/utils/auth'

const templates = ref([])
const loading = ref(false)
const creating = ref(false)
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
  sort_order: 0,
})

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
async function onDisplayChange(file) {
  try {
    const url = await doUpload(file.raw)
    if (!url) return
    if (form.value.type === 'image') form.value.display_image = url
    else form.value.display_video = url
  } catch (_) {}
}

function onTypeChange() {
  form.value.display_image = ''
  form.value.display_video = ''
  form.value.effect_images = []
  form.value.effect_videos = []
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
    sort_order: 0,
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
    sort_order: row.sort_order || 0,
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
.form { display: flex; flex-direction: column; gap: 14px; }
.form-row { display: flex; align-items: flex-start; gap: 12px; }
.form-label { width: 84px; flex: none; font-size: 13px; color: #94a3b8; padding-top: 8px; }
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
