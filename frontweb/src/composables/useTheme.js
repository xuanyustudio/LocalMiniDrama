import { ref, watchEffect } from 'vue'

// v2：首页改为浅色风格后作废旧偏好（lmd-theme=dark），未选择过时默认浅色
const STORAGE_KEY = 'lmd-theme-v2'
const isDark = ref(localStorage.getItem(STORAGE_KEY) === 'dark')

function apply() {
  if (isDark.value) {
    document.documentElement.classList.remove('light')
    document.documentElement.classList.add('dark')
  } else {
    document.documentElement.classList.remove('dark')
    document.documentElement.classList.add('light')
  }
  localStorage.setItem(STORAGE_KEY, isDark.value ? 'dark' : 'light')
}

// 初始立即应用一次
apply()

watchEffect(apply)

export function useTheme() {
  function toggle() {
    isDark.value = !isDark.value
  }
  return { isDark, toggle }
}
