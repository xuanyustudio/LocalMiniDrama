<template>
  <el-button plain size="large" :disabled="disabled || !episodeId || reading || saving" @click="open">
    <el-icon><Upload /></el-icon>导入 Markdown
  </el-button>
  <el-dialog v-model="visible" title="导入 Markdown 分镜" width="min(840px, 94vw)"
    append-to-body destroy-on-close :close-on-click-modal="false"
    :close-on-press-escape="!saving" :show-close="!saving">
    <div class="import-body">
      <div class="destination">
        <strong>第 {{ episodeNumber }} 集</strong>
        <span>只追加勾选的分镜，已有镜头、角色和视频保持不变。</span>
      </div>
      <div class="toolbar">
        <input ref="input" type="file" hidden accept=".md,.markdown" @change="readFile" />
        <el-button :disabled="saving || reading" :loading="reading" @click="input.click()">
          {{ fileName ? '重新选择' : '选择 Markdown 文件' }}
        </el-button>
        <span class="filename">{{ fileName || '单个文件不超过 2 MB，最多 200 个分镜' }}</span>
        <a :href="templateUrl" download="分镜模板.md">下载模板</a>
      </div>
      <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon />
      <div v-if="!rows.length" class="example">
        <strong>分镜表格式</strong>
        <pre>{{ template }}</pre>
        时长为 1–60 秒。人物和剧情请放在表格外，本次不会导入。
      </div>
      <div v-else class="preview">
        <table aria-label="分镜预览">
          <thead>
            <tr>
              <th><input type="checkbox" aria-label="全选分镜" :checked="selected.length === rows.length"
                :indeterminate="selected.length > 0 && selected.length < rows.length"
                :disabled="saving" @change="toggleAll($event.target.checked)" /></th>
              <th>原镜号</th><th>新镜号</th><th>景别</th><th class="description">画面</th><th>时长</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.line" :class="{ chosen: row.checked }">
              <td><input type="checkbox" v-model="row.checked" :disabled="saving" :aria-label="'选择镜头 ' + row.source" /></td>
              <td>{{ row.source }}</td><td class="target">{{ numbers.get(row.line) ?? '—' }}</td>
              <td>{{ row.shot_type }}</td><td class="description">{{ row.description }}</td><td>{{ row.duration }} 秒</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    <template #footer>
      <div class="toolbar">
        <span v-if="rows.length">已选 {{ selected.length }} / {{ rows.length }} 镜 · 共 {{ seconds }} 秒</span>
        <el-button class="cancel" :disabled="saving" @click="visible = false">取消</el-button>
        <el-button type="primary" :loading="saving" :disabled="!selected.length || disabled || !!error" @click="save">
          追加到当前集
        </el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Upload } from '@element-plus/icons-vue'
import { storyboardsAPI } from '@/api/storyboards'
import { parseStoryboardMarkdown } from '@/utils/storyboardMarkdown'

const props = defineProps({
  episodeId: Number,
  episodeNumber: Number,
  lastNumber: Number,
  disabled: Boolean,
})
const emit = defineEmits(['appended'])
const template = `| 镜号 | 景别 | 画面 | 时长 |
| --- | --- | --- | --- |
| 01 | 全景 | 电车驶入站台 | 3 秒 |
| 02 | 特写 | 小满按下接听键 | 2 秒 |`
const templateUrl = 'data:text/markdown;charset=utf-8,' + encodeURIComponent(template + '\n')
const input = ref(null)
const visible = ref(false)
const fileName = ref('')
const reading = ref(false)
const saving = ref(false)
const rows = ref([])
const error = ref('')
const last = ref(0)
const selected = computed(() => rows.value.filter(row => row.checked))
const numbers = computed(() => new Map(selected.value.map((row, i) => [row.line, last.value + i + 1])))
const seconds = computed(() => Number(selected.value.reduce((sum, row) => sum + row.duration, 0).toFixed(3)))

function open() {
  last.value = props.lastNumber
  fileName.value = ''
  rows.value = []
  error.value = ''
  visible.value = true
}

function toggleAll(checked) {
  for (const row of rows.value) row.checked = checked
}

async function readFile(event) {
  const file = event.target.files[0]
  if (!file) return
  event.target.value = ''
  fileName.value = file.name
  error.value = ''
  rows.value = []
  reading.value = true
  try {
    if (!/\.(md|markdown)$/i.test(file.name)) throw new Error('请选择 .md 或 .markdown 文件')
    if (file.size > 2 * 1024 * 1024) throw new Error('请选择不超过 2 MB 的文件')
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
    if (visible.value) rows.value = parseStoryboardMarkdown(text).map(row => ({ ...row, checked: true }))
  } catch (e) {
    error.value = e instanceof TypeError ? '请将文件另存为 UTF-8 编码后重试' : e.message
  } finally {
    reading.value = false
  }
}

async function save() {
  if (saving.value || props.disabled || !selected.value.length || error.value) return
  if (last.value !== props.lastNumber) {
    error.value = '当前集的镜号发生了变化，请关闭后重新预览'
    return
  }
  saving.value = true
  try {
    const shots = selected.value.map(({ description, shot_type, duration }) => ({ description, shot_type, duration }))
    const added = await storyboardsAPI.append(props.episodeId, last.value, shots)
    emit('appended', added)
    visible.value = false
    ElMessage.success(`已向第 ${props.episodeNumber} 集追加 ${added.length} 个分镜`)
  } catch (e) {
    error.value = e.response?.data?.error?.message || '未收到导入结果，请刷新核对后再试'
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.import-body { display: grid; gap: 16px; min-width: 0; grid-template-columns: minmax(0, 1fr); }
.destination, .toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
.destination strong, .target, a { color: var(--el-color-primary); }
.toolbar .cancel { margin-left: auto; }
.toolbar .el-button + .el-button { margin-left: 0; }
.filename { flex: 1; min-width: 80px; overflow-wrap: anywhere; color: var(--el-text-color-secondary); }
.example, .preview { border: 1px solid var(--el-border-color); border-radius: 8px; }
.example { padding: 18px; background: var(--el-fill-color-lighter); }
pre { overflow: auto; line-height: 1.8; }
.preview { max-height: 45vh; overflow: auto; }
table { border-collapse: collapse; width: 100%; text-align: center; }
th, td { padding: 12px 10px; border-bottom: 1px solid var(--el-border-color-lighter); }
th { position: sticky; top: 0; background: var(--el-fill-color-light); white-space: nowrap; }
td { max-width: 120px; overflow-wrap: anywhere; }
.description { text-align: left; min-width: 170px; width: 48%; }
.chosen { background: var(--el-color-primary-light-9); }
input[type=checkbox] { width: 16px; height: 16px; cursor: pointer; accent-color: var(--el-color-primary); }
</style>
