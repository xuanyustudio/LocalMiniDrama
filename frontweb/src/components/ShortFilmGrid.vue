<template>
  <div class="shortfilms-wrap" v-loading="loading">
    <div v-if="films.length === 0" class="shortfilms-empty">{{ emptyText }}</div>
    <div class="shortfilm-grid">
      <div v-for="f in films" :key="f.id" class="shortfilm-card" @click="$emit('open', f.id)">
        <div class="shortfilm-cover">
          <img v-if="f.ref_images && f.ref_images.length" :src="f.ref_images[0]" alt="参考图" />
          <div v-else class="shortfilm-cover-fallback"><el-icon><Film /></el-icon></div>
          <span class="shortfilm-status" :class="'is-' + f.status">{{ statusText(f.status) }}</span>
          <el-icon class="shortfilm-del" title="删除" @click.stop="$emit('del', f)"><Delete /></el-icon>
        </div>
        <div class="shortfilm-body">
          <h3 class="shortfilm-title">{{ f.title || '未命名短片' }}</h3>
          <p class="shortfilm-prompt">{{ f.prompt }}</p>
          <p class="shortfilm-meta">{{ f.duration }}s · {{ f.aspect_ratio }} · {{ formatDate(f.updated_at) }}</p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { Film, Delete } from '@element-plus/icons-vue'

defineProps({
  films: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  emptyText: { type: String, default: '还没有短片项目' },
})
defineEmits(['open', 'del'])

function statusText(s) {
  return { draft: '草稿', queued: '排队中', processing: '生成中', completed: '已完成', failed: '失败' }[s] || (s || '未知')
}
function formatDate(val) {
  if (!val) return '-'
  try {
    return new Date(val).toLocaleDateString('zh-CN')
  } catch (_) {
    return val
  }
}
</script>

<style scoped>
.shortfilms-wrap { width: 100%; }
.shortfilms-empty {
  text-align: center;
  color: #64748b;
  padding: 60px 0;
  font-size: 14px;
}
.shortfilm-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 18px;
}
.shortfilm-card {
  background: rgba(17, 17, 26, 0.72);
  border: 1px solid rgba(99, 102, 241, 0.2);
  border-radius: 14px;
  overflow: hidden;
  cursor: pointer;
  transition: transform 0.15s, border-color 0.15s, box-shadow 0.15s;
}
.shortfilm-card:hover {
  transform: translateY(-3px);
  border-color: rgba(99, 102, 241, 0.55);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.4);
}
.shortfilm-cover { position: relative; aspect-ratio: 16/10; background: rgba(99, 102, 241, 0.06); }
.shortfilm-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.shortfilm-cover-fallback {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(129, 140, 248, 0.5);
  font-size: 34px;
}
.shortfilm-status {
  position: absolute;
  top: 8px;
  left: 8px;
  font-size: 12px;
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.62);
  backdrop-filter: blur(4px);
}
.shortfilm-status.is-completed { color: #4ade80; }
.shortfilm-status.is-processing, .shortfilm-status.is-queued { color: #fde047; }
.shortfilm-status.is-failed { color: #f87171; }
.shortfilm-status.is-draft { color: #a1a1aa; }
.shortfilm-del {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.62);
  color: #f87171;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.15s;
  font-size: 14px;
}
.shortfilm-card:hover .shortfilm-del { opacity: 1; }
.shortfilm-body { padding: 12px 14px 14px; }
.shortfilm-title {
  margin: 0 0 6px;
  font-size: 14px;
  font-weight: 600;
  color: #e4e4e7;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.shortfilm-prompt {
  margin: 0 0 8px;
  font-size: 12px;
  color: #94a3b8;
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-height: 36px;
}
.shortfilm-meta { margin: 0; font-size: 12px; color: #64748b; }
html.light .shortfilm-card { background: rgba(255, 255, 255, 0.9); border-color: rgba(99, 102, 241, 0.2); }
html.light .shortfilm-title { color: #1e293b; }
html.light .shortfilm-prompt { color: #64748b; }
html.light .shortfilms-empty { color: #94a3b8; }
</style>
