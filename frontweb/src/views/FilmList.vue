<template>
  <div class="film-list">
    <aside class="sidebar">
      <div class="side-brand">
        <span class="side-brand-main">短片创作平台</span>
        <span class="side-brand-sub">LocalMiniDrama</span>
      </div>
      <button class="side-new" @click="goNewProject">
        <el-icon><Plus /></el-icon>
        <span>新建项目</span>
      </button>
      <nav class="side-nav">
        <button
          v-for="item in sideNav"
          :key="item.key"
          class="side-item"
          :class="{ active: mainView === item.key }"
          @click="switchView(item.key)"
        >
          <el-icon><component :is="item.icon" /></el-icon>
          <span>{{ item.label }}</span>
        </button>
      </nav>
      <div class="side-footer">
        <div v-if="user" class="side-user">
          <div class="side-user-name">{{ user.display_name || user.username }}</div>
          <div class="side-user-org">{{ user.org_code ? '企业：' + user.org_code : '平台账号' }}</div>
        </div>
        <button class="side-logout" @click="onLogout">退出登录</button>
      </div>
    </aside>

    <div class="layout-main">
      <header class="topbar">
        <div class="crumb">工作台 <span class="crumb-sep">/</span> {{ viewTitle }}</div>
        <div class="topbar-actions">
          <el-button v-if="user && user.role === 'admin'" class="topbar-btn" @click="$router.push('/admin-templates')">
            <el-icon><MagicStick /></el-icon>模板管理
          </el-button>
          <el-button v-if="user && user.role === 'admin'" class="topbar-btn" @click="$router.push('/admin-users')">
            <el-icon><User /></el-icon>用户管理
          </el-button>
          <el-button class="topbar-btn" :title="isDark ? '切换到浅色模式' : '切换到暗色模式'" @click="toggleTheme">
            <el-icon><Sunny v-if="isDark" /><Moon v-else /></el-icon>
          </el-button>
          <el-button class="topbar-btn" @click="showAiConfigDialog = true">
            <el-icon><Setting /></el-icon>AI配置
          </el-button>
          <div v-if="user" class="user-chip" :title="user.org_code ? '企业：' + user.org_code : '平台账号'">
            <el-icon><User /></el-icon>{{ user.display_name || user.username }}
          </div>
        </div>
      </header>

      <main class="main">
        <!-- 首页：创作入口 + 短片作品画廊 -->
        <section v-show="mainView === 'home'" class="view">
          <div class="hero-create">
            <div class="hero-inner">
              <div class="hero-mode-tabs">
                <button class="hero-tab" :class="{ active: heroMode === 'image' }" @click="switchHeroMode('image')">图片</button>
                <button class="hero-tab" :class="{ active: heroMode === 'video' }" @click="switchHeroMode('video')">视频</button>
              </div>
              <div class="hero-card">
                <textarea
                  v-model="heroPrompt"
                  class="hero-input"
                  rows="3"
                  :placeholder="heroMode === 'image' ? '描述想要的图片效果，可上传参考图，或从下方模板「制作同款」' : '输入想法、上传参考图，一键生成短片'"
                  :disabled="creatingShortFilm || imageGenBusy"
                  @keydown="onHeroKeydown"
                ></textarea>
                <div v-if="heroFilePreviews.length" class="hero-previews">
                  <div v-for="(p, i) in heroFilePreviews" :key="i" class="hero-preview-item">
                    <img :src="p" alt="参考图" />
                    <el-icon class="hero-preview-remove" @click="removeHeroFile(i)"><Delete /></el-icon>
                  </div>
                </div>
                <div v-if="heroRefUrls.length" class="hero-previews">
                  <div v-for="(u, i) in heroRefUrls" :key="'u' + i" class="hero-preview-item">
                    <img :src="u" alt="模板参考图" />
                    <el-icon class="hero-preview-remove" @click="heroRefUrls.splice(i, 1)"><Delete /></el-icon>
                  </div>
                </div>
                <div class="hero-toolbar">
                  <div class="hero-toolbar-left">
                    <el-upload :show-file-list="false" :auto-upload="false" accept="image/*" multiple :on-change="onHeroFilesChange">
                      <el-button size="small" class="hero-tool-btn" :disabled="heroBusy">
                        <el-icon><Plus /></el-icon>参考图{{ heroFiles.length ? ` ${heroFiles.length}/9` : '' }}
                      </el-button>
                    </el-upload>
                    <template v-if="heroMode === 'video'">
                      <el-select v-model="heroDuration" size="small" class="hero-select" :disabled="heroBusy">
                        <el-option label="5 秒" :value="5" />
                        <el-option label="10 秒" :value="10" />
                      </el-select>
                      <el-select v-model="heroRatio" size="small" class="hero-select" :disabled="heroBusy">
                        <el-option label="16:9" value="16:9" />
                        <el-option label="9:16" value="9:16" />
                        <el-option label="1:1" value="1:1" />
                      </el-select>
                    </template>
                    <el-select v-else v-model="heroImageRatio" size="small" class="hero-select" :disabled="heroBusy">
                      <el-option label="1:1" value="1:1" />
                      <el-option label="16:9" value="16:9" />
                      <el-option label="9:16" value="9:16" />
                    </el-select>
                  </div>
                  <el-button type="primary" round class="hero-send" :loading="heroBusy" @click="onHeroSubmit">
                    {{ heroMode === 'image' ? '生成图片' : '生成短片' }}
                  </el-button>
                </div>
              </div>
              <div class="hero-chips">
                <span class="hero-chip" v-for="c in currentChips" :key="c" @click="heroPrompt = c">{{ c }}</span>
              </div>
            </div>
          </div>

          <!-- 推荐模板区 -->
          <div class="tpl-section">
            <div class="tpl-cats">
              <button class="tpl-cat" :class="{ active: templateFilter === 'all' }" @click="templateFilter = 'all'">全部</button>
              <button class="tpl-cat" v-for="c in templateCats" :key="c" :class="{ active: templateFilter === c }" @click="templateFilter = c">{{ c }}</button>
            </div>
            <div v-loading="templatesLoading" class="tpl-grid">
              <div v-for="t in visibleTemplates" :key="t.id" class="tpl-card" @click="applyTemplate(t)">
                <div class="tpl-cover">
                  <img v-if="t.display_image" :src="t.display_image" alt="" />
                  <video v-else-if="t.display_video" :src="t.display_video" muted preload="metadata"></video>
                  <div v-else class="tpl-cover-fallback"><el-icon><MagicStick /></el-icon></div>
                  <span class="tpl-type" :class="t.type">{{ t.type === 'image' ? '图片' : '视频' }}</span>
                  <div class="tpl-overlay">
                    <button v-if="hasEffects(t)" class="tpl-view" @click.stop="openEffects(t)">查看效果</button>
                    <button class="tpl-make" @click.stop="applyTemplate(t)">制作同款</button>
                  </div>
                </div>
                <p class="tpl-title">{{ t.title }}</p>
              </div>
              <div v-if="!templatesLoading && visibleTemplates.length === 0" class="tpl-empty">
                暂无{{ heroMode === 'image' ? '图片' : '视频' }}模板
              </div>
            </div>
          </div>
        </section>

        <!-- 创意短片视图 -->
        <section v-show="mainView === 'shorts'" class="view">
          <div class="view-head"><h2 class="view-title">创意短片</h2></div>
          <ShortFilmGrid
            :films="shortFilms"
            :loading="shortFilmsLoading"
            empty-text="还没有短片项目，回到首页开始创作"
            @open="openShortFilm"
            @del="onDeleteShortFilm"
          />
        </section>

        <!-- 资源视图 -->
        <section v-show="mainView === 'resources'" class="view">
          <div class="view-head"><h2 class="view-title">资源</h2></div>
          <div class="res-grid">
            <div class="res-card" @click="showCharLibrary = true">
              <el-icon class="res-icon"><User /></el-icon>
              <h3 class="res-title">素材角色</h3>
              <p class="res-desc">公共角色素材库</p>
            </div>
            <div class="res-card" @click="showSceneLibrary = true">
              <el-icon class="res-icon"><PictureFilled /></el-icon>
              <h3 class="res-title">素材场景</h3>
              <p class="res-desc">公共场景素材库</p>
            </div>
            <div class="res-card" @click="showPropLibrary = true">
              <el-icon class="res-icon"><Box /></el-icon>
              <h3 class="res-title">素材道具</h3>
              <p class="res-desc">公共道具素材库</p>
            </div>
          </div>
        </section>

        <!-- 短剧视图 -->
        <section v-show="mainView === 'dramas'" class="view">
          <div class="view-head"><h2 class="view-title">短剧</h2></div>
          <div v-loading="loading" class="projects-wrap">
        <div class="project-grid">
          <!-- 操作卡片：始终作为第一个格子 -->
          <div class="project-card action-card">
            <div class="action-card-inner">
              <h3 class="action-card-title">快速开始</h3>
              <div class="action-card-buttons">
                <el-button type="primary" size="large" class="action-btn action-btn-new" @click="goNewProject">
                  <el-icon><Plus /></el-icon>新建短剧项目
                </el-button>
                <el-button size="large" class="action-btn action-btn-import" :loading="importing" @click="triggerImport">
                  <el-icon><Upload /></el-icon>导入短剧项目
                </el-button>
              </div>
              <div v-if="exampleList.length > 0" class="action-card-example">
                <div class="example-hint">
                  <el-icon class="example-hint-icon"><QuestionFilled /></el-icon>
                  <span class="example-hint-text">新手？试试导入示例项目快速体验</span>
                </div>
                <div class="example-list">
                  <el-button
                    v-for="ex in exampleList"
                    :key="ex.filename"
                    size="small"
                    class="example-btn"
                    :loading="importingExample === ex.filename"
                    @click="onImportExample(ex)"
                  >
                    <el-icon><FolderOpened /></el-icon>{{ ex.name }}
                  </el-button>
                </div>
              </div>
            </div>
          </div>
          <div
            v-for="d in dramas"
            :key="d.id"
            class="project-card"
            @click="openProject(d.id)"
          >
            <div class="project-card-actions" @click.stop>
              <el-button size="small" circle :icon="Download" title="导出项目" :loading="exportingId === d.id" @click="onExport(d)" />
              <el-button size="small" circle :icon="Edit" title="编辑" @click="openEditDialog(d)" />
              <el-button size="small" type="danger" plain circle :icon="Delete" title="删除" @click="onDelete(d)" />
            </div>
            <div class="project-card-body">
              <h3 class="project-title">{{ d.title || '未命名项目' }}</h3>
              <p class="project-desc">{{ d.description || '暂无描述' }}</p>
              <div class="project-badges">
                <span class="badge badge-status" :class="'badge-status--' + (d.status || 'draft')">{{ formatStatus(d.status) }}</span>
                <span v-if="d.episodes?.length" class="badge badge-episodes">{{ d.episodes.length }} 集</span>
                <span v-if="totalStoryboards(d) > 0" class="badge badge-storyboards">{{ totalStoryboards(d) }} 分镜</span>
                <span v-if="d.metadata?.aspect_ratio" class="badge badge-ratio">{{ d.metadata.aspect_ratio }}</span>
                <span v-if="d.style" class="badge badge-style">{{ formatStyle(d.style) }}</span>
                <span v-if="d.genre" class="badge badge-genre">{{ formatGenre(d.genre) }}</span>
              </div>
              <p class="project-meta">{{ formatDate(d.updated_at) }}</p>
            </div>
          </div>
        </div>
      </div>
      </section>

        <!-- 项目汇总视图 -->
        <section v-show="mainView === 'projects'" class="view">
          <div class="view-head"><h2 class="view-title">短片项目</h2></div>
          <ShortFilmGrid
            :films="shortFilms"
            :loading="shortFilmsLoading"
            empty-text="还没有短片项目，回到首页开始创作"
            @open="openShortFilm"
            @del="onDeleteShortFilm"
          />
          <div class="view-head"><h2 class="view-title">短剧项目</h2></div>
          <div v-loading="loading" class="projects-wrap">
            <div class="project-grid">
              <!-- 操作卡片：始终作为第一个格子 -->
              <div class="project-card action-card">
                <div class="action-card-inner">
                  <h3 class="action-card-title">快速开始</h3>
                  <div class="action-card-buttons">
                    <el-button type="primary" size="large" class="action-btn action-btn-new" @click="goNewProject">
                      <el-icon><Plus /></el-icon>新建短剧项目
                    </el-button>
                    <el-button size="large" class="action-btn action-btn-import" :loading="importing" @click="triggerImport">
                      <el-icon><Upload /></el-icon>导入短剧项目
                    </el-button>
                  </div>
                  <div v-if="exampleList.length > 0" class="action-card-example">
                    <div class="example-hint">
                      <el-icon class="example-hint-icon"><QuestionFilled /></el-icon>
                      <span class="example-hint-text">新手？试试导入示例项目快速体验</span>
                    </div>
                    <div class="example-list">
                      <el-button
                        v-for="ex in exampleList"
                        :key="ex.filename"
                        size="small"
                        class="example-btn"
                        :loading="importingExample === ex.filename"
                        @click="onImportExample(ex)"
                      >
                        <el-icon><FolderOpened /></el-icon>{{ ex.name }}
                      </el-button>
                    </div>
                  </div>
                </div>
              </div>
              <div
                v-for="d in dramas"
                :key="d.id"
                class="project-card"
                @click="openProject(d.id)"
              >
                <div class="project-card-actions" @click.stop>
                  <el-button size="small" circle :icon="Download" title="导出项目" :loading="exportingId === d.id" @click="onExport(d)" />
                  <el-button size="small" circle :icon="Edit" title="编辑" @click="openEditDialog(d)" />
                  <el-button size="small" type="danger" plain circle :icon="Delete" title="删除" @click="onDelete(d)" />
                </div>
                <div class="project-card-body">
                  <h3 class="project-title">{{ d.title || '未命名项目' }}</h3>
                  <p class="project-desc">{{ d.description || '暂无描述' }}</p>
                  <div class="project-badges">
                    <span class="badge badge-status" :class="'badge-status--' + (d.status || 'draft')">{{ formatStatus(d.status) }}</span>
                    <span v-if="d.episodes?.length" class="badge badge-episodes">{{ d.episodes.length }} 集</span>
                    <span v-if="totalStoryboards(d) > 0" class="badge badge-storyboards">{{ totalStoryboards(d) }} 分镜</span>
                    <span v-if="d.metadata?.aspect_ratio" class="badge badge-ratio">{{ d.metadata.aspect_ratio }}</span>
                    <span v-if="d.style" class="badge badge-style">{{ formatStyle(d.style) }}</span>
                    <span v-if="d.genre" class="badge badge-genre">{{ formatGenre(d.genre) }}</span>
                  </div>
                  <p class="project-meta">{{ formatDate(d.updated_at) }}</p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>

    <!-- 新建项目：先填标题和描述 -->
    <el-dialog
      v-model="showNewDialog"
      title="新建项目"
      width="480px"
      :close-on-click-modal="false"
      @closed="resetNewForm"
    >
      <el-form :model="newForm" label-width="80px" label-position="top">
        <el-form-item label="标题" required>
          <el-input v-model="newForm.title" placeholder="输入项目标题" maxlength="100" show-word-limit />
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="newForm.description" type="textarea" :rows="3" placeholder="输入项目描述（选填）" />
        </el-form-item>
        <el-form-item label="画面比例">
          <el-select v-model="newForm.aspect_ratio" style="width: 100%">
            <el-option label="16:9 横屏（默认）" value="16:9" />
            <el-option label="9:16 竖屏（短视频）" value="9:16" />
            <el-option label="3:4 竖版" value="3:4" />
            <el-option label="1:1 方形" value="1:1" />
            <el-option label="4:3 传统横屏" value="4:3" />
            <el-option label="21:9 宽银幕" value="21:9" />
          </el-select>
          <p style="margin: 4px 0 0; font-size: 12px; color: #71717a;">影响分镜图和视频的生成比例，短视频选 9:16</p>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showNewDialog = false">取消</el-button>
        <el-button type="primary" :loading="newSaving" :disabled="!newForm.title?.trim()" @click="submitNew">确定</el-button>
      </template>
    </el-dialog>

    <!-- 模板效果查看弹窗 -->
    <el-dialog v-model="effectView.open" :title="`效果示例 · ${effectView.title}`" width="760px">
      <div class="fx-grid">
        <template v-if="effectView.type === 'image'">
          <el-image
            v-for="(u, i) in effectView.items"
            :key="i"
            :src="u"
            :initial-index="i"
            :preview-src-list="effectView.items"
            fit="cover"
            class="fx-item"
          />
        </template>
        <template v-else>
          <div v-for="(u, i) in effectView.items" :key="i" class="fx-item fx-video">
            <video :src="u" controls preload="metadata"></video>
          </div>
        </template>
      </div>
    </el-dialog>

    <!-- 图片生成进度/结果弹窗 -->
    <el-dialog v-model="showImageGenDialog" title="图片生成" width="520px">
      <div class="imggen-body">
        <div v-if="imageGen?.error" class="imggen-error">{{ imageGen.error }}</div>
        <div v-else-if="imageGen?.url" class="imggen-done">
          <img :src="imageGen.url" class="imggen-img" />
          <div class="imggen-actions">
            <a :href="imageGen.url" target="_blank" rel="noopener">
              <el-button size="small"><el-icon><Download /></el-icon>查看原图</el-button>
            </a>
          </div>
        </div>
        <div v-else class="imggen-loading">
          <el-icon class="spin"><Loading /></el-icon>
          <p>图片生成中，约需 10～60 秒…</p>
        </div>
      </div>
    </el-dialog>

    <!-- AI 配置弹窗 -->
    <el-dialog v-model="showAiConfigDialog" title="AI 配置" width="90%" destroy-on-close>
      <AIConfigContent v-if="showAiConfigDialog" />
    </el-dialog>

    <!-- 公共角色库 -->
    <el-dialog v-model="showCharLibrary" title="素材库 · 角色" width="720px" destroy-on-close class="library-dialog" @open="loadCharLibraryList">
      <div class="library-toolbar">
        <el-input v-model="charLibraryKeyword" placeholder="搜索名称或描述" clearable style="width: 200px" @input="debouncedLoadCharLibrary()" />
      </div>
      <div v-loading="charLibraryLoading" class="library-list">
        <div v-for="item in charLibraryList" :key="item.id" class="library-item">
          <div class="library-item-cover" @click="openImagePreview(assetImageUrl(item))">
            <img v-if="item.image_url || item.local_path" :src="assetImageUrl(item)" alt="" />
            <span v-else class="library-item-placeholder">暂无图</span>
          </div>
          <div class="library-item-info">
            <div class="library-item-name">{{ item.name || '未命名' }}</div>
            <div class="library-item-desc">{{ (item.description || '').slice(0, 60) }}{{ (item.description || '').length > 60 ? '…' : '' }}</div>
            <div class="library-item-actions">
              <el-button size="small" @click="openEditCharLibrary(item)">编辑</el-button>
              <el-button size="small" type="danger" plain @click="onDeleteCharLibrary(item)">删除</el-button>
            </div>
          </div>
        </div>
        <div v-if="!charLibraryLoading && charLibraryList.length === 0" class="library-empty">素材库暂无角色，可在项目中将角色「加入素材库」后在此查看</div>
      </div>
      <div class="library-pagination">
        <el-pagination v-model:current-page="charLibraryPage" v-model:page-size="charLibraryPageSize" :total="charLibraryTotal" :page-sizes="[10, 20, 50]" layout="total, sizes, prev, pager, next" @current-change="loadCharLibraryList" @size-change="loadCharLibraryList" />
      </div>
      <template #footer><el-button @click="showCharLibrary = false">关闭</el-button></template>
    </el-dialog>
    <!-- 编辑公共角色 -->
    <el-dialog v-model="showEditCharLibrary" title="编辑素材角色" width="480px" @close="editCharLibraryForm = null">
      <el-form v-if="editCharLibraryForm" label-width="80px">
        <el-form-item label="图片">
          <div class="lib-img-editor">
            <div class="lib-img-thumb" @click="openImagePreview(assetImageUrl(editCharLibraryForm))">
              <img v-if="editCharLibraryForm.image_url || editCharLibraryForm.local_path" :src="assetImageUrl(editCharLibraryForm)" />
              <div v-else class="lib-img-empty"><el-icon><PictureFilled /></el-icon></div>
            </div>
            <div class="lib-img-btns">
              <el-button size="small" :loading="editCharLibraryForm.imgUploading" @click="charLibFileRef.click()">上传图片</el-button>
              <el-button size="small" type="primary" :loading="editCharLibraryForm.imgGenerating" @click="doGenerateLibImg(editCharLibraryForm, (editCharLibraryForm.name + (editCharLibraryForm.description ? ', ' + editCharLibraryForm.description : '')), characterLibraryAPI, loadCharLibraryList)">AI 生成</el-button>
            </div>
          </div>
          <input ref="charLibFileRef" type="file" accept="image/*" style="display:none" @change="e => doUploadLibImg(e, editCharLibraryForm, characterLibraryAPI, loadCharLibraryList)" />
        </el-form-item>
        <el-form-item label="名称"><el-input v-model="editCharLibraryForm.name" placeholder="角色名称" /></el-form-item>
        <el-form-item label="分类"><el-input v-model="editCharLibraryForm.category" placeholder="可选" /></el-form-item>
        <el-form-item label="描述"><el-input v-model="editCharLibraryForm.description" type="textarea" :rows="3" placeholder="可选" /></el-form-item>
        <el-form-item label="标签"><el-input v-model="editCharLibraryForm.tags" placeholder="可选，逗号分隔" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showEditCharLibrary = false">取消</el-button>
        <el-button type="primary" :loading="editCharLibrarySaving" @click="submitEditCharLibrary">保存</el-button>
      </template>
    </el-dialog>

    <!-- 公共场景库 -->
    <el-dialog v-model="showSceneLibrary" title="素材库 · 场景" width="720px" destroy-on-close class="library-dialog" @open="loadSceneLibraryList">
      <div class="library-toolbar">
        <el-input v-model="sceneLibraryKeyword" placeholder="搜索地点或描述" clearable style="width: 200px" @input="debouncedLoadSceneLibrary()" />
      </div>
      <div v-loading="sceneLibraryLoading" class="library-list">
        <div v-for="item in sceneLibraryList" :key="item.id" class="library-item">
          <div class="library-item-cover" @click="openImagePreview(assetImageUrl(item))">
            <img v-if="item.image_url || item.local_path" :src="assetImageUrl(item)" alt="" />
            <span v-else class="library-item-placeholder">暂无图</span>
          </div>
          <div class="library-item-info">
            <div class="library-item-name">{{ item.location || item.time || '未命名' }}</div>
            <div class="library-item-desc">{{ (item.description || item.prompt || '').slice(0, 60) }}{{ (item.description || item.prompt || '').length > 60 ? '…' : '' }}</div>
            <div class="library-item-actions">
              <el-button size="small" @click="openEditSceneLibrary(item)">编辑</el-button>
              <el-button size="small" type="danger" plain @click="onDeleteSceneLibrary(item)">删除</el-button>
            </div>
          </div>
        </div>
        <div v-if="!sceneLibraryLoading && sceneLibraryList.length === 0" class="library-empty">素材库暂无场景，可在项目中将场景「加入素材库」后在此查看</div>
      </div>
      <div class="library-pagination">
        <el-pagination v-model:current-page="sceneLibraryPage" v-model:page-size="sceneLibraryPageSize" :total="sceneLibraryTotal" :page-sizes="[10, 20, 50]" layout="total, sizes, prev, pager, next" @current-change="loadSceneLibraryList" @size-change="loadSceneLibraryList" />
      </div>
      <template #footer><el-button @click="showSceneLibrary = false">关闭</el-button></template>
    </el-dialog>
    <!-- 编辑公共场景 -->
    <el-dialog v-model="showEditSceneLibrary" title="编辑素材场景" width="480px" @close="editSceneLibraryForm = null">
      <el-form v-if="editSceneLibraryForm" label-width="80px">
        <el-form-item label="图片">
          <div class="lib-img-editor">
            <div class="lib-img-thumb" @click="openImagePreview(assetImageUrl(editSceneLibraryForm))">
              <img v-if="editSceneLibraryForm.image_url || editSceneLibraryForm.local_path" :src="assetImageUrl(editSceneLibraryForm)" />
              <div v-else class="lib-img-empty"><el-icon><PictureFilled /></el-icon></div>
            </div>
            <div class="lib-img-btns">
              <el-button size="small" :loading="editSceneLibraryForm.imgUploading" @click="sceneLibFileRef.click()">上传图片</el-button>
              <el-button size="small" type="primary" :loading="editSceneLibraryForm.imgGenerating" @click="doGenerateLibImg(editSceneLibraryForm, ([editSceneLibraryForm.location, editSceneLibraryForm.time, editSceneLibraryForm.description].filter(Boolean).join(', ')), sceneLibraryAPI, loadSceneLibraryList)">AI 生成</el-button>
            </div>
          </div>
          <input ref="sceneLibFileRef" type="file" accept="image/*" style="display:none" @change="e => doUploadLibImg(e, editSceneLibraryForm, sceneLibraryAPI, loadSceneLibraryList)" />
        </el-form-item>
        <el-form-item label="地点"><el-input v-model="editSceneLibraryForm.location" placeholder="场景地点" /></el-form-item>
        <el-form-item label="时间"><el-input v-model="editSceneLibraryForm.time" placeholder="如：浅色/夜晚" /></el-form-item>
        <el-form-item label="分类"><el-input v-model="editSceneLibraryForm.category" placeholder="可选" /></el-form-item>
        <el-form-item label="描述"><el-input v-model="editSceneLibraryForm.description" type="textarea" :rows="3" placeholder="可选" /></el-form-item>
        <el-form-item label="标签"><el-input v-model="editSceneLibraryForm.tags" placeholder="可选，逗号分隔" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showEditSceneLibrary = false">取消</el-button>
        <el-button type="primary" :loading="editSceneLibrarySaving" @click="submitEditSceneLibrary">保存</el-button>
      </template>
    </el-dialog>

    <!-- 公共道具库 -->
    <el-dialog v-model="showPropLibrary" title="素材库 · 道具" width="720px" destroy-on-close class="library-dialog" @open="loadPropLibraryList">
      <div class="library-toolbar">
        <el-input v-model="propLibraryKeyword" placeholder="搜索名称或描述" clearable style="width: 200px" @input="debouncedLoadPropLibrary()" />
      </div>
      <div v-loading="propLibraryLoading" class="library-list">
        <div v-for="item in propLibraryList" :key="item.id" class="library-item">
          <div class="library-item-cover" @click="openImagePreview(assetImageUrl(item))">
            <img v-if="item.image_url || item.local_path" :src="assetImageUrl(item)" alt="" />
            <span v-else class="library-item-placeholder">暂无图</span>
          </div>
          <div class="library-item-info">
            <div class="library-item-name">{{ item.name || '未命名' }}</div>
            <div class="library-item-desc">{{ (item.description || item.prompt || '').slice(0, 60) }}{{ (item.description || item.prompt || '').length > 60 ? '…' : '' }}</div>
            <div class="library-item-actions">
              <el-button size="small" @click="openEditPropLibrary(item)">编辑</el-button>
              <el-button size="small" type="danger" plain @click="onDeletePropLibrary(item)">删除</el-button>
            </div>
          </div>
        </div>
        <div v-if="!propLibraryLoading && propLibraryList.length === 0" class="library-empty">素材库暂无道具，可在项目中将道具「加入素材库」后在此查看</div>
      </div>
      <div class="library-pagination">
        <el-pagination v-model:current-page="propLibraryPage" v-model:page-size="propLibraryPageSize" :total="propLibraryTotal" :page-sizes="[10, 20, 50]" layout="total, sizes, prev, pager, next" @current-change="loadPropLibraryList" @size-change="loadPropLibraryList" />
      </div>
      <template #footer><el-button @click="showPropLibrary = false">关闭</el-button></template>
    </el-dialog>
    <!-- 编辑公共道具 -->
    <el-dialog v-model="showEditPropLibrary" title="编辑素材道具" width="480px" @close="editPropLibraryForm = null">
      <el-form v-if="editPropLibraryForm" label-width="80px">
        <el-form-item label="图片">
          <div class="lib-img-editor">
            <div class="lib-img-thumb" @click="openImagePreview(assetImageUrl(editPropLibraryForm))">
              <img v-if="editPropLibraryForm.image_url || editPropLibraryForm.local_path" :src="assetImageUrl(editPropLibraryForm)" />
              <div v-else class="lib-img-empty"><el-icon><PictureFilled /></el-icon></div>
            </div>
            <div class="lib-img-btns">
              <el-button size="small" :loading="editPropLibraryForm.imgUploading" @click="propLibFileRef.click()">上传图片</el-button>
              <el-button size="small" type="primary" :loading="editPropLibraryForm.imgGenerating" @click="doGenerateLibImg(editPropLibraryForm, (editPropLibraryForm.name + (editPropLibraryForm.description ? ', ' + editPropLibraryForm.description : '')), propLibraryAPI, loadPropLibraryList)">AI 生成</el-button>
            </div>
          </div>
          <input ref="propLibFileRef" type="file" accept="image/*" style="display:none" @change="e => doUploadLibImg(e, editPropLibraryForm, propLibraryAPI, loadPropLibraryList)" />
        </el-form-item>
        <el-form-item label="名称"><el-input v-model="editPropLibraryForm.name" placeholder="道具名称" /></el-form-item>
        <el-form-item label="分类"><el-input v-model="editPropLibraryForm.category" placeholder="可选" /></el-form-item>
        <el-form-item label="描述"><el-input v-model="editPropLibraryForm.description" type="textarea" :rows="3" placeholder="可选" /></el-form-item>
        <el-form-item label="标签"><el-input v-model="editPropLibraryForm.tags" placeholder="可选，逗号分隔" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showEditPropLibrary = false">取消</el-button>
        <el-button type="primary" :loading="editPropLibrarySaving" @click="submitEditPropLibrary">保存</el-button>
      </template>
    </el-dialog>

    <!-- 图片放大预览 -->
    <Teleport to="body">
      <div v-if="previewImageUrl" class="image-preview-overlay" @click="previewImageUrl = null">
        <img :src="previewImageUrl" alt="" class="image-preview-img" @click.stop="previewImageUrl = null" />
      </div>
    </Teleport>

    <!-- 编辑项目：修改标题和故事 -->
    <el-dialog
      v-model="showEditDialog"
      title="编辑项目"
      width="480px"
      :close-on-click-modal="false"
      @closed="resetEditForm"
    >
      <el-form :model="editForm" label-width="80px" label-position="top">
        <el-form-item label="标题" required>
          <el-input v-model="editForm.title" placeholder="输入项目标题" maxlength="100" show-word-limit />
        </el-form-item>
        <el-form-item label="故事">
          <el-input v-model="editForm.description" type="textarea" :rows="3" placeholder="输入故事梗概（选填）" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showEditDialog = false">取消</el-button>
        <el-button type="primary" :loading="editSaving" :disabled="!editForm.title?.trim()" @click="submitEdit">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Edit, Delete, Setting, Plus, User, PictureFilled, Box, Sunny, Moon, Download, Upload, QuestionFilled, FolderOpened, MagicStick, Files, Film, HomeFilled, VideoPlay, Loading } from '@element-plus/icons-vue'
import ShortFilmGrid from '@/components/ShortFilmGrid.vue'
import { useTheme } from '@/composables/useTheme'
import { dramaAPI } from '@/api/drama'
import { characterLibraryAPI } from '@/api/characterLibrary'
import { sceneLibraryAPI } from '@/api/sceneLibrary'
import { propLibraryAPI } from '@/api/propLibrary'
import AIConfigContent from '@/components/AIConfigContent.vue'
import { uploadAPI } from '@/api/upload'
import { aiAPI } from '@/api/ai'
import { imagesAPI } from '@/api/images'
import { taskAPI } from '@/api/task'
import { shortFilmAPI } from '@/api/shortFilm'
import { templateAPI } from '@/api/template'
import { getUser, clearAuth } from '@/utils/auth'
import { getStyleLabel } from '@/constants/styleOptions'

const router = useRouter()
const { isDark, toggle: toggleTheme } = useTheme()

// 库编辑图片 – 文件输入 refs
const charLibFileRef  = ref(null)
const sceneLibFileRef = ref(null)
const propLibFileRef  = ref(null)

// 共享：上传图片
async function doUploadLibImg(event, form, api, reloadFn) {
  const file = event.target?.files?.[0]
  if (event.target) event.target.value = ''
  if (!file || !form?.id) return
  form.imgUploading = true
  try {
    const res = await uploadAPI.uploadImage(file)
    const data = res?.data ?? res
    const url = data?.url || data?.path || data?.local_path
    if (!url) { ElMessage.error('上传未返回地址'); return }
    form.image_url = url
    form.local_path = data?.local_path ?? null
    await api.update(form.id, { image_url: url, local_path: null })
    reloadFn()
    ElMessage.success('图片已更新')
  } catch (e) { ElMessage.error(e.message || '上传失败') }
  finally { form.imgUploading = false }
}

// 共享：AI 生成图片
async function doGenerateLibImg(form, prompt, api, reloadFn) {
  if (!prompt?.trim()) { ElMessage.warning('请先填写名称或描述'); return }
  form.imgGenerating = true
  try {
    const res = await imagesAPI.create({ prompt: prompt.trim(), drama_id: null })
    const imgData = res?.data ?? res
    const taskId = imgData?.task_id
    if (!taskId) throw new Error('未返回任务ID')
    let task = null
    for (let i = 0; i < 300; i++) {
      await new Promise(r => setTimeout(r, 1500))
      const tr = await taskAPI.get(taskId)
      task = tr?.data ?? tr
      if (task.status === 'completed') break
      if (task.status === 'failed') throw new Error(task.error || '生成失败')
    }
    if (!task || task.status !== 'completed') throw new Error('生成超时')
    const result = task.result
    const imageUrl = result?.image_url
    const localPath = result?.local_path ?? null
    if (!imageUrl && !localPath) throw new Error('未获取到图片地址')
    form.image_url = imageUrl || ''
    form.local_path = localPath
    await api.update(form.id, { image_url: imageUrl || null, local_path: localPath })
    reloadFn()
    ElMessage.success('AI 图片已生成')
  } catch (e) { ElMessage.error(e.message || '生成失败') }
  finally { form.imgGenerating = false }
}

const loading = ref(false)
const dramas = ref([])
const total = ref(0)

const showAiConfigDialog = ref(false)
const vendorLockEnabled = ref(false)
const user = ref(getUser())

function onLogout() {
  clearAuth()
  window.location.href = '/login'
}

// 图片预览
const previewImageUrl = ref(null)
function assetImageUrl(item) {
  if (!item) return ''
  if (typeof item === 'string') return item.startsWith('http') ? item : item
  const localPath = item.local_path && String(item.local_path).trim()
  if (localPath) return '/static/' + localPath.replace(/^\//, '')
  return item.image_url || ''
}
function openImagePreview(url) {
  if (url) previewImageUrl.value = url
}

// 公共角色库
const showCharLibrary = ref(false)
const charLibraryList = ref([])
const charLibraryLoading = ref(false)
const charLibraryPage = ref(1)
const charLibraryPageSize = ref(20)
const charLibraryTotal = ref(0)
const charLibraryKeyword = ref('')
const showEditCharLibrary = ref(false)
const editCharLibraryForm = ref(null)
const editCharLibrarySaving = ref(false)
let charLibraryKeywordTimer = null

async function loadCharLibraryList() {
  charLibraryLoading.value = true
  try {
    const res = await characterLibraryAPI.list({ page: charLibraryPage.value, page_size: charLibraryPageSize.value, keyword: charLibraryKeyword.value || undefined, global: 1 })
    charLibraryList.value = res?.items ?? []
    const p = res?.pagination ?? {}
    charLibraryTotal.value = p.total ?? 0
    if (p.page != null) charLibraryPage.value = p.page
    if (p.page_size != null) charLibraryPageSize.value = p.page_size
  } catch { charLibraryList.value = [] } finally { charLibraryLoading.value = false }
}
function debouncedLoadCharLibrary() {
  if (charLibraryKeywordTimer) clearTimeout(charLibraryKeywordTimer)
  charLibraryKeywordTimer = setTimeout(() => { charLibraryPage.value = 1; loadCharLibraryList() }, 300)
}
function openEditCharLibrary(item) {
  editCharLibraryForm.value = { id: item.id, name: item.name ?? '', category: item.category ?? '', description: item.description ?? '', tags: item.tags ?? '', image_url: item.image_url ?? '', local_path: item.local_path ?? null, imgUploading: false, imgGenerating: false }
  showEditCharLibrary.value = true
}
async function submitEditCharLibrary() {
  if (!editCharLibraryForm.value?.id) return
  editCharLibrarySaving.value = true
  try {
    await characterLibraryAPI.update(editCharLibraryForm.value.id, { name: editCharLibraryForm.value.name, category: editCharLibraryForm.value.category || null, description: editCharLibraryForm.value.description || null, tags: editCharLibraryForm.value.tags || null, image_url: editCharLibraryForm.value.image_url || null, local_path: editCharLibraryForm.value.local_path ?? null })
    ElMessage.success('已保存')
    showEditCharLibrary.value = false
    loadCharLibraryList()
  } catch (e) { ElMessage.error(e.message || '保存失败') } finally { editCharLibrarySaving.value = false }
}
async function onDeleteCharLibrary(item) {
  try { await ElMessageBox.confirm(`确定删除公共角色「${(item.name || '未命名').slice(0, 20)}」吗？`, '删除确认', { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' }) } catch { return }
  try { await characterLibraryAPI.delete(item.id); ElMessage.success('已删除'); loadCharLibraryList() } catch (e) { ElMessage.error(e.message || '删除失败') }
}

// 公共场景库
const showSceneLibrary = ref(false)
const sceneLibraryList = ref([])
const sceneLibraryLoading = ref(false)
const sceneLibraryPage = ref(1)
const sceneLibraryPageSize = ref(20)
const sceneLibraryTotal = ref(0)
const sceneLibraryKeyword = ref('')
const showEditSceneLibrary = ref(false)
const editSceneLibraryForm = ref(null)
const editSceneLibrarySaving = ref(false)
let sceneLibraryKeywordTimer = null

async function loadSceneLibraryList() {
  sceneLibraryLoading.value = true
  try {
    const res = await sceneLibraryAPI.list({ page: sceneLibraryPage.value, page_size: sceneLibraryPageSize.value, keyword: sceneLibraryKeyword.value || undefined, global: 1 })
    sceneLibraryList.value = res?.items ?? []
    const p = res?.pagination ?? {}
    sceneLibraryTotal.value = p.total ?? 0
    if (p.page != null) sceneLibraryPage.value = p.page
    if (p.page_size != null) sceneLibraryPageSize.value = p.page_size
  } catch { sceneLibraryList.value = [] } finally { sceneLibraryLoading.value = false }
}
function debouncedLoadSceneLibrary() {
  if (sceneLibraryKeywordTimer) clearTimeout(sceneLibraryKeywordTimer)
  sceneLibraryKeywordTimer = setTimeout(() => { sceneLibraryPage.value = 1; loadSceneLibraryList() }, 300)
}
function openEditSceneLibrary(item) {
  editSceneLibraryForm.value = { id: item.id, location: item.location ?? '', time: item.time ?? '', category: item.category ?? '', description: item.description ?? '', tags: item.tags ?? '', image_url: item.image_url ?? '', local_path: item.local_path ?? null, imgUploading: false, imgGenerating: false }
  showEditSceneLibrary.value = true
}
async function submitEditSceneLibrary() {
  if (!editSceneLibraryForm.value?.id) return
  editSceneLibrarySaving.value = true
  try {
    await sceneLibraryAPI.update(editSceneLibraryForm.value.id, { location: editSceneLibraryForm.value.location, time: editSceneLibraryForm.value.time || null, category: editSceneLibraryForm.value.category || null, description: editSceneLibraryForm.value.description || null, tags: editSceneLibraryForm.value.tags || null, image_url: editSceneLibraryForm.value.image_url || null, local_path: editSceneLibraryForm.value.local_path ?? null })
    ElMessage.success('已保存')
    showEditSceneLibrary.value = false
    loadSceneLibraryList()
  } catch (e) { ElMessage.error(e.message || '保存失败') } finally { editSceneLibrarySaving.value = false }
}
async function onDeleteSceneLibrary(item) {
  const name = (item.location || item.time || '未命名').slice(0, 20)
  try { await ElMessageBox.confirm(`确定删除公共场景「${name}」吗？`, '删除确认', { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' }) } catch { return }
  try { await sceneLibraryAPI.delete(item.id); ElMessage.success('已删除'); loadSceneLibraryList() } catch (e) { ElMessage.error(e.message || '删除失败') }
}

// 公共道具库
const showPropLibrary = ref(false)
const propLibraryList = ref([])
const propLibraryLoading = ref(false)
const propLibraryPage = ref(1)
const propLibraryPageSize = ref(20)
const propLibraryTotal = ref(0)
const propLibraryKeyword = ref('')
const showEditPropLibrary = ref(false)
const editPropLibraryForm = ref(null)
const editPropLibrarySaving = ref(false)
let propLibraryKeywordTimer = null

async function loadPropLibraryList() {
  propLibraryLoading.value = true
  try {
    const res = await propLibraryAPI.list({ page: propLibraryPage.value, page_size: propLibraryPageSize.value, keyword: propLibraryKeyword.value || undefined, global: 1 })
    propLibraryList.value = res?.items ?? []
    const p = res?.pagination ?? {}
    propLibraryTotal.value = p.total ?? 0
    if (p.page != null) propLibraryPage.value = p.page
    if (p.page_size != null) propLibraryPageSize.value = p.page_size
  } catch { propLibraryList.value = [] } finally { propLibraryLoading.value = false }
}
function debouncedLoadPropLibrary() {
  if (propLibraryKeywordTimer) clearTimeout(propLibraryKeywordTimer)
  propLibraryKeywordTimer = setTimeout(() => { propLibraryPage.value = 1; loadPropLibraryList() }, 300)
}
function openEditPropLibrary(item) {
  editPropLibraryForm.value = { id: item.id, name: item.name ?? '', category: item.category ?? '', description: item.description ?? '', tags: item.tags ?? '', image_url: item.image_url ?? '', local_path: item.local_path ?? null, imgUploading: false, imgGenerating: false }
  showEditPropLibrary.value = true
}
async function submitEditPropLibrary() {
  if (!editPropLibraryForm.value?.id) return
  editPropLibrarySaving.value = true
  try {
    await propLibraryAPI.update(editPropLibraryForm.value.id, { name: editPropLibraryForm.value.name, category: editPropLibraryForm.value.category || null, description: editPropLibraryForm.value.description || null, tags: editPropLibraryForm.value.tags || null, image_url: editPropLibraryForm.value.image_url || null, local_path: editPropLibraryForm.value.local_path ?? null })
    ElMessage.success('已保存')
    showEditPropLibrary.value = false
    loadPropLibraryList()
  } catch (e) { ElMessage.error(e.message || '保存失败') } finally { editPropLibrarySaving.value = false }
}
async function onDeletePropLibrary(item) {
  try { await ElMessageBox.confirm(`确定删除公共道具「${(item.name || '未命名').slice(0, 20)}」吗？`, '删除确认', { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' }) } catch { return }
  try { await propLibraryAPI.delete(item.id); ElMessage.success('已删除'); loadPropLibraryList() } catch (e) { ElMessage.error(e.message || '删除失败') }
}

const showNewDialog = ref(false)
const newForm = ref({ title: '', description: '', aspect_ratio: '16:9' })
const newSaving = ref(false)
const exportingId = ref(null)
const importing = ref(false)
const importFileInput = ref(null)

const exampleList = ref([])
const importingExample = ref(null)

function loadExamples() {
  dramaAPI.listExamples()
    .then(res => { exampleList.value = Array.isArray(res) ? res : (res?.data ?? []) })
    .catch(() => { exampleList.value = [] })
}

async function onImportExample(ex) {
  importingExample.value = ex.filename
  try {
    const data = await dramaAPI.importExample(ex.filename)
    ElMessage.success(`示例导入成功：${data?.title || ex.name}`)
    loadList()
  } catch (e) {
    const msg = e.response?.data?.message || e.message || '导入失败'
    ElMessage.error(msg)
  } finally {
    importingExample.value = null
  }
}

const showEditDialog = ref(false)
const editForm = ref({ id: null, title: '', description: '' })
const editSaving = ref(false)

function loadList() {
  loading.value = true
  dramaAPI
    .list({ page: 1, page_size: 50 })
    .then((res) => {
      dramas.value = res?.items ?? []
      total.value = res?.pagination?.total ?? 0
    })
    .catch(() => {
      dramas.value = []
    })
    .finally(() => {
      loading.value = false
    })
}

function formatDate(val) {
  if (!val) return ''
  const d = new Date(val)
  return d.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function formatStatus(status) {
  const map = { draft: '草稿', published: '已发布', archived: '已归档', generating: '生成中' }
  return map[status] || status || '草稿'
}

function formatStyle(style) {
  const aliases = { anime: 'anime style', sci_fi: 'sci-fi' }
  const key = aliases[style] || style
  return getStyleLabel(key)
}

function formatGenre(genre) {
  const map = { drama: '剧情', comedy: '喜剧', adventure: '冒险', romance: '爱情', thriller: '悬疑', action: '动作', horror: '恐怖' }
  return map[genre] || genre
}

function totalStoryboards(d) {
  return (d.episodes || []).reduce((sum, ep) => sum + (ep.storyboards?.length || 0), 0)
}

function goNewProject() {
  showNewDialog.value = true
}

function resetNewForm() {
  newForm.value = { title: '', description: '', aspect_ratio: '16:9' }
}

async function submitNew() {
  const title = newForm.value.title?.trim()
  if (!title) return
  newSaving.value = true
  try {
    const drama = await dramaAPI.create({ title, description: newForm.value.description?.trim() || undefined, metadata: { aspect_ratio: newForm.value.aspect_ratio || '16:9' } })
    showNewDialog.value = false
    ElMessage.success('项目已创建')
    loadList()
    router.push('/film/' + drama.id)
  } catch (e) {
    ElMessage.error(e.message || '创建失败')
  } finally {
    newSaving.value = false
  }
}

function openEditDialog(d) {
  editForm.value = { id: d.id, title: d.title || '', description: d.description || '' }
  showEditDialog.value = true
}

function resetEditForm() {
  editForm.value = { id: null, title: '', description: '' }
}

async function submitEdit() {
  const title = editForm.value.title?.trim()
  if (!title || editForm.value.id == null) return
  editSaving.value = true
  try {
    await dramaAPI.update(editForm.value.id, { title, description: editForm.value.description?.trim() || undefined })
    showEditDialog.value = false
    ElMessage.success('已保存')
    loadList()
  } catch (e) {
    ElMessage.error(e.message || '保存失败')
  } finally {
    editSaving.value = false
  }
}

function openProject(id) {
  router.push('/drama/' + id)
}

function onExport(d) {
  if (exportingId.value) return
  exportingId.value = d.id
  try {
    // 大 ZIP 用浏览器原生下载，避免 axios blob 经 dev proxy 整包缓冲导致 ERR_FAILED
    const a = document.createElement('a')
    a.href = `/api/v1/dramas/${d.id}/export`
    a.download = `${d.title || 'drama'}.zip`
    a.rel = 'noopener'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    ElMessage.success('开始下载')
  } catch (e) {
    ElMessage.error(e.message || '导出失败')
  } finally {
    exportingId.value = null
  }
}

function triggerImport() {
  importFileInput.value?.click()
}

async function onImportFile(e) {
  const file = e.target.files?.[0]
  if (!file) return
  e.target.value = ''
  if (!file.name.endsWith('.zip')) {
    ElMessage.error('请选择 .zip 格式的文件')
    return
  }
  importing.value = true
  try {
    const data = await dramaAPI.importDrama(file)
    ElMessage.success(`导入成功：${data?.title || '项目'}`) 
    loadList()
  } catch (e) {
    const msg = e.response?.data?.message || e.message || '导入失败'
    ElMessage.error(msg)
  } finally {
    importing.value = false
  }
}

async function onDelete(d) {
  try {
    await ElMessageBox.confirm(
      `确定要删除项目「${(d.title || '未命名').slice(0, 20)}${(d.title && d.title.length > 20) ? '…' : ''}」吗？此操作不可恢复。`,
      '删除确认',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' }
    )
  } catch {
    return
  }
  try {
    await dramaAPI.delete(d.id)
    ElMessage.success('已删除')
    loadList()
  } catch (e) {
    ElMessage.error(e.message || '删除失败')
  }
}

// ===== 短片项目（首页创作入口：文本 + 参考图 → 生成视频） =====
const heroPrompt = ref('')
const heroFiles = ref([])
const heroFilePreviews = ref([])
const heroDuration = ref(5)
const heroRatio = ref('16:9')
const creatingShortFilm = ref(false)
const mainView = ref('home')
const shortFilms = ref([])
const shortFilmsLoading = ref(false)
const sideNav = [
  { key: 'home', label: '首页', icon: HomeFilled },
  { key: 'shorts', label: '创意短片', icon: Film },
  { key: 'dramas', label: '短剧', icon: VideoPlay },
  { key: 'resources', label: '资源', icon: Files },
  { key: 'projects', label: '项目', icon: FolderOpened },
]
const viewTitle = computed(() => ({ home: '首页', shorts: '创意短片', dramas: '短剧', resources: '资源', projects: '项目' }[mainView.value] || '首页'))
function switchView(key) {
  mainView.value = key
  if (key === 'home' || key === 'shorts' || key === 'projects') loadShortFilms(true)
}
const heroChips = {
  image: [
    'ins风3D海报，甜酷少女感，粉银灰主色',
    '赛博朋克城市夜景人像，霓虹反光',
    '电商产品主图，白色流体背景，广告质感',
    '国风水墨少女插画，留白意境',
    '复古胶片街拍，颗粒感暖调',
  ],
  video: [
    '雨夜霓虹街头，赛博朋克风人物走过水洼',
    '金色麦浪微风拂过，日落延时摄影',
    '白色流体在纯黑背景旋转，产品广告质感',
    '一只橘猫在窗台看雨，温馨治愈风',
    '太空站舷窗外地球升起，电影感',
  ],
}
const currentChips = computed(() => heroChips[heroMode.value] || [])

// ===== 首页双模式创作（图片 / 视频） =====
const heroMode = ref('image')
const heroImageRatio = ref('1:1')
const heroRefUrls = ref([])
const imageGenBusy = ref(false)
const showImageGenDialog = ref(false)
const imageGen = ref(null)

const heroBusy = computed(() => (heroMode.value === 'image' ? imageGenBusy.value : creatingShortFilm.value))

// ===== 推荐模板 =====
const templates = ref([])
const templatesLoading = ref(false)
const templateFilter = ref('all')
const templateCats = computed(() => {
  const t = heroMode.value === 'image' ? 'image' : 'video'
  return [...new Set(templates.value.filter((x) => x.type === t).map((x) => x.category).filter(Boolean))]
})
const visibleTemplates = computed(() => {
  const t = heroMode.value === 'image' ? 'image' : 'video'
  return templates.value.filter(
    (x) => x.type === t && (templateFilter.value === 'all' || x.category === templateFilter.value)
  )
})

async function loadTemplates(silent = false) {
  if (!silent) templatesLoading.value = true
  try {
    templates.value = (await templateAPI.list({})) || []
  } catch (_) {} finally {
    if (!silent) templatesLoading.value = false
  }
}

function switchHeroMode(m) {
  if (heroMode.value === m) return
  heroMode.value = m
  heroPrompt.value = ''
  heroRefUrls.value = []
  templateFilter.value = 'all'
  heroFilePreviews.value.forEach((u) => URL.revokeObjectURL(u))
  heroFiles.value = []
  heroFilePreviews.value = []
  loadTemplates(true)
}

/** 制作同款：把模板提示词（文本 + 图片等）填充到输入框 */
function applyTemplate(t) {
  heroMode.value = t.type
  heroPrompt.value = t.prompt_text || ''
  heroRefUrls.value = Array.isArray(t.prompt_images) ? t.prompt_images.filter(Boolean) : []
  templateFilter.value = 'all'
  heroFilePreviews.value.forEach((u) => URL.revokeObjectURL(u))
  heroFiles.value = []
  heroFilePreviews.value = []
  ElMessage.success('已填充模板提示词，可继续编辑后生成')
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function hasEffects(t) {
  return Array.isArray(t.effect_images) && t.effect_images.length
    ? true
    : Array.isArray(t.effect_videos) && t.effect_videos.length > 0
}
const effectView = ref({ open: false, title: '', type: 'image', items: [] })
function openEffects(t) {
  const items = t.type === 'image' ? (t.effect_images || []) : (t.effect_videos || [])
  effectView.value = { open: true, title: t.title, type: t.type, items }
}

function onHeroSubmit() {
  if (heroMode.value === 'image') onCreateImage()
  else onCreateShortFilm()
}

/** 图片模式生成：走 imagesAPI.create + 任务轮询 */
async function onCreateImage() {
  const prompt = heroPrompt.value.trim()
  if (!prompt) { ElMessage.warning('请先输入创作描述'); return }
  imageGenBusy.value = true
  showImageGenDialog.value = true
  imageGen.value = { status: 'pending', url: '', error: '' }
  try {
    const payload = { prompt, drama_id: null, aspect_ratio: heroImageRatio.value }
    if (heroRefUrls.value.length) payload.reference_images = heroRefUrls.value
    const data = await imagesAPI.create(payload)
    const taskId = data?.task_id
    if (!taskId) throw new Error('未返回任务ID')
    for (let i = 0; i < 300; i++) {
      await new Promise((r) => setTimeout(r, 2000))
      const tr = await taskAPI.get(taskId)
      const task = tr?.data ?? tr
      imageGen.value.status = task?.status || 'pending'
      if (task?.status === 'completed') {
        const result = task.result || {}
        const lp = String(result.local_path || '').trim()
        imageGen.value.url = lp ? '/static/' + lp.replace(/^\//, '') : (result.image_url || '')
        break
      }
      if (task?.status === 'failed') {
        imageGen.value.error = task.error || '生成失败'
        break
      }
    }
  } catch (e) {
    imageGen.value = { status: 'failed', url: '', error: e.message || '生成失败' }
  } finally {
    imageGenBusy.value = false
  }
}

let shortFilmTimer = null

function onHeroFilesChange(file) {
  const raw = file?.raw
  if (!raw) return
  if (!String(raw.type || '').startsWith('image/')) { ElMessage.warning('只能上传图片文件'); return }
  if (heroFiles.value.length >= 9) { ElMessage.warning('参考图最多 9 张'); return }
  heroFiles.value.push(raw)
  heroFilePreviews.value.push(URL.createObjectURL(raw))
}
function removeHeroFile(i) {
  URL.revokeObjectURL(heroFilePreviews.value[i])
  heroFiles.value.splice(i, 1)
  heroFilePreviews.value.splice(i, 1)
}
function onHeroKeydown(e) {
  if (e.isComposing || e.keyCode === 229) return
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onCreateShortFilm() }
}
async function onCreateShortFilm() {
  const prompt = heroPrompt.value.trim()
  if (!prompt) { ElMessage.warning('请先输入创作描述'); return }
  creatingShortFilm.value = true
  try {
    const fd = new FormData()
    fd.append('prompt', prompt)
    fd.append('title', prompt.slice(0, 20))
    fd.append('duration', String(heroDuration.value))
    fd.append('aspect_ratio', heroRatio.value)
    if (heroRefUrls.value.length) fd.append('ref_urls', JSON.stringify(heroRefUrls.value))
    for (const f of heroFiles.value) fd.append('files', f)
    const data = await shortFilmAPI.create(fd)
    ElMessage.success('短片项目已创建，生成任务已开始')
    heroPrompt.value = ''
    heroFilePreviews.value.forEach((u) => URL.revokeObjectURL(u))
    heroFiles.value = []
    heroFilePreviews.value = []
    router.push(`/short-films/${data.id}`)
  } catch (e) {
    ElMessage.error(e.message || '创建失败')
  } finally {
    creatingShortFilm.value = false
  }
}
async function loadShortFilms(silent = false) {
  if (!silent) shortFilmsLoading.value = true
  try {
    const res = await shortFilmAPI.list({ page: 1, pageSize: 50 })
    shortFilms.value = res?.items ?? []
  } catch (_) {} finally { if (!silent) shortFilmsLoading.value = false }
}
function openShortFilm(id) { router.push(`/short-films/${id}`) }
async function onDeleteShortFilm(f) {
  try {
    await ElMessageBox.confirm('确定删除该短片项目吗？', '删除确认', { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' })
  } catch { return }
  try {
    await shortFilmAPI.remove(f.id)
    ElMessage.success('已删除')
    loadShortFilms()
  } catch (e) { ElMessage.error(e.message || '删除失败') }
}
function startShortFilmPolling() {
  shortFilmTimer = setInterval(() => {
    if (['home', 'shorts', 'projects'].includes(mainView.value) && shortFilms.value.some((f) => f.status === 'processing' || f.status === 'queued')) {
      loadShortFilms(true)
    }
  }, 6000)
}

onMounted(async () => {
  loadList()
  loadExamples()
  loadShortFilms(true)
  loadTemplates(true)
  startShortFilmPolling()
  try {
    const lock = await aiAPI.getVendorLock()
    vendorLockEnabled.value = !!lock?.enabled
  } catch (_) {}
})
onUnmounted(() => {
  if (shortFilmTimer) clearInterval(shortFilmTimer)
})
</script>

<style scoped>
.film-list {
  min-height: 100vh;
  background: #08080d;
  color: #e4e4e7;
  background-image:
    radial-gradient(ellipse 70% 45% at 50% -10%, rgba(99, 102, 241, 0.18) 0%, transparent 70%),
    radial-gradient(ellipse 50% 35% at 85% 55%, rgba(139, 92, 246, 0.1) 0%, transparent 60%),
    radial-gradient(ellipse 40% 30% at 10% 80%, rgba(79, 70, 229, 0.08) 0%, transparent 60%);
}
.header {
  background: rgba(12, 12, 18, 0.82);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border-bottom: 1px solid rgba(99, 102, 241, 0.18);
  padding: 12px 24px;
  position: sticky;
  top: 0;
  z-index: 100;
  box-shadow: 0 1px 0 rgba(99, 102, 241, 0.08), 0 4px 24px rgba(0, 0, 0, 0.3);
}
.header-inner {
  max-width: min(1400px, 96vw);
  margin: 0 auto;
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}
.logo {
  margin: 0;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 1px;
  line-height: 1;
}
.logo-main {
  font-size: 1.1rem;
  font-weight: 700;
  letter-spacing: -0.01em;
  background: linear-gradient(135deg, #a5b4fc 0%, #c084fc 50%, #f0abfc 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  filter: drop-shadow(0 0 10px rgba(168, 85, 247, 0.35));
}
.logo-sub {
  font-size: 0.68rem;
  font-weight: 400;
  letter-spacing: 0.02em;
  color: #6d6d7a;
  -webkit-text-fill-color: #6d6d7a;
  filter: none;
}
.page-title {
  color: #a1a1aa;
  font-size: 0.95rem;
}
.header-library {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: 20px;
}
.header-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 6px;
}

/* 资源库按钮 —— 靛紫调 */
.btn-library {
  --el-button-bg-color: rgba(99, 102, 241, 0.12);
  --el-button-border-color: rgba(99, 102, 241, 0.35);
  --el-button-text-color: #a5b4fc;
  --el-button-hover-bg-color: rgba(99, 102, 241, 0.22);
  --el-button-hover-border-color: rgba(99, 102, 241, 0.55);
  --el-button-hover-text-color: #c7d2fe;
  --el-button-active-bg-color: rgba(99, 102, 241, 0.3);
  --el-button-active-border-color: rgba(99, 102, 241, 0.7);
}
html.light .btn-library {
  --el-button-bg-color: rgba(79, 70, 229, 0.08);
  --el-button-border-color: rgba(79, 70, 229, 0.3);
  --el-button-text-color: #3730a3;
  --el-button-hover-bg-color: rgba(79, 70, 229, 0.14);
  --el-button-hover-border-color: rgba(79, 70, 229, 0.5);
  --el-button-hover-text-color: #312e81;
  --el-button-active-bg-color: rgba(79, 70, 229, 0.2);
  --el-button-active-border-color: rgba(79, 70, 229, 0.65);
}

/* 主题切换按钮 */
.btn-theme {
  --el-button-bg-color: rgba(148, 163, 184, 0.1);
  --el-button-border-color: rgba(148, 163, 184, 0.3);
  --el-button-text-color: #94a3b8;
  --el-button-hover-bg-color: rgba(148, 163, 184, 0.2);
  --el-button-hover-border-color: rgba(148, 163, 184, 0.5);
  --el-button-hover-text-color: #cbd5e1;
  transition: all 0.2s;
}
html.light .btn-theme {
  --el-button-bg-color: rgba(99, 102, 241, 0.08);
  --el-button-border-color: rgba(99, 102, 241, 0.3);
  --el-button-text-color: #6366f1;
  --el-button-hover-bg-color: rgba(99, 102, 241, 0.15);
  --el-button-hover-border-color: rgba(99, 102, 241, 0.5);
  --el-button-hover-text-color: #4f46e5;
}

/* AI配置按钮 —— 琥珀调 */
.btn-settings {
  --el-button-bg-color: rgba(234, 179, 8, 0.1);
  --el-button-border-color: rgba(234, 179, 8, 0.32);
  --el-button-text-color: #fcd34d;
  --el-button-hover-bg-color: rgba(234, 179, 8, 0.2);
  --el-button-hover-border-color: rgba(234, 179, 8, 0.5);
  --el-button-hover-text-color: #fde68a;
  --el-button-active-bg-color: rgba(234, 179, 8, 0.28);
  --el-button-active-border-color: rgba(234, 179, 8, 0.65);
}
html.light .btn-settings {
  --el-button-bg-color: rgba(180, 83, 9, 0.07);
  --el-button-border-color: rgba(180, 83, 9, 0.28);
  --el-button-text-color: #92400e;
  --el-button-hover-bg-color: rgba(180, 83, 9, 0.12);
  --el-button-hover-border-color: rgba(180, 83, 9, 0.45);
  --el-button-hover-text-color: #78350f;
  --el-button-active-bg-color: rgba(180, 83, 9, 0.18);
  --el-button-active-border-color: rgba(180, 83, 9, 0.6);
}

/* 导入按钮 —— 亮色模式下提升可读性 */
html.light .btn-import {
  --el-button-text-color: #374151;
  --el-button-border-color: #d1d5db;
  --el-button-hover-text-color: #1f2937;
  --el-button-hover-border-color: #9ca3af;
}

.main {
  max-width: min(1400px, 96vw);
  margin: 0 auto;
  padding: 24px 16px 48px;
}
.projects-wrap {
  min-height: 200px;
}
.empty {
  text-align: center;
  padding: 48px 24px;
}
.empty-title {
  font-size: 1.1rem;
  color: #e4e4e7;
  margin: 0 0 8px;
}
.empty-desc {
  color: #71717a;
  font-size: 0.9rem;
  margin: 0 0 20px;
}
.project-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  gap: 18px;
}
.project-card {
  position: relative;
  background: rgba(24, 24, 30, 0.75);
  border: 1px solid rgba(63, 63, 70, 0.6);
  border-radius: 14px;
  padding: 20px;
  cursor: pointer;
  transition: border-color 0.25s, background 0.25s, transform 0.25s, box-shadow 0.25s;
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  overflow: hidden;
}
.project-card::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 14px;
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.04) 0%, transparent 60%);
  pointer-events: none;
}
.project-card:hover {
  border-color: rgba(99, 102, 241, 0.55);
  background: rgba(28, 28, 36, 0.9);
  transform: translateY(-3px);
  box-shadow: 0 12px 40px rgba(99, 102, 241, 0.15), 0 0 0 1px rgba(99, 102, 241, 0.1), 0 2px 8px rgba(0, 0, 0, 0.4);
}

/* 操作卡片 */
.action-card {
  cursor: default;
  border-style: dashed;
  border-color: rgba(99, 102, 241, 0.4);
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.06) 0%, rgba(139, 92, 246, 0.04) 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: inset 0 0 40px rgba(99, 102, 241, 0.04);
}
.action-card:hover {
  border-color: rgba(99, 102, 241, 0.65);
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.1) 0%, rgba(139, 92, 246, 0.07) 100%);
  transform: translateY(-2px);
  box-shadow: 0 8px 30px rgba(99, 102, 241, 0.12), inset 0 0 40px rgba(99, 102, 241, 0.06);
}
.action-card::before {
  display: none;
}
.action-card-inner {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
}
.action-card-title {
  font-size: 1rem;
  font-weight: 600;
  color: #a5b4fc;
  margin: 0;
}
.action-card-buttons {
  display: flex;
  gap: 12px;
  width: 100%;
  justify-content: center;
}
.action-btn {
  min-width: 150px;
}
.action-btn-new {
  --el-button-bg-color: var(--el-color-primary);
}
.action-btn-import {
  --el-button-bg-color: rgba(99, 102, 241, 0.12);
  --el-button-border-color: rgba(99, 102, 241, 0.35);
  --el-button-text-color: #a5b4fc;
  --el-button-hover-bg-color: rgba(99, 102, 241, 0.22);
  --el-button-hover-border-color: rgba(99, 102, 241, 0.55);
  --el-button-hover-text-color: #c7d2fe;
}
.action-card-example {
  width: 100%;
  padding-top: 8px;
  border-top: 1px solid rgba(99, 102, 241, 0.15);
}
.example-hint {
  display: flex;
  align-items: center;
  gap: 6px;
  justify-content: center;
  margin-bottom: 8px;
}
.example-hint-icon {
  color: #a5b4fc;
  font-size: 15px;
}
.example-hint-text {
  font-size: 0.8rem;
  color: #71717a;
}
.example-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: center;
}
.example-btn {
  --el-button-bg-color: rgba(34, 197, 94, 0.1);
  --el-button-border-color: rgba(34, 197, 94, 0.3);
  --el-button-text-color: #4ade80;
  --el-button-hover-bg-color: rgba(34, 197, 94, 0.2);
  --el-button-hover-border-color: rgba(34, 197, 94, 0.5);
  --el-button-hover-text-color: #22c55e;
}
.project-card-body {
  padding-right: 56px;
}
.project-title {
  font-size: 1.05rem;
  margin: 0 0 8px;
  color: #fafafa;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.project-desc {
  font-size: 0.875rem;
  color: #a1a1aa;
  margin: 0 0 12px;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.project-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0 0 10px;
}
.badge {
  display: inline-flex;
  align-items: center;
  font-size: 0.72rem;
  padding: 2px 8px;
  border-radius: 99px;
  font-weight: 500;
  line-height: 1.5;
  white-space: nowrap;
}
.badge-status--draft {
  background: rgba(113, 113, 122, 0.15);
  color: #a1a1aa;
  border: 1px solid rgba(113, 113, 122, 0.3);
}
.badge-status--published {
  background: rgba(34, 197, 94, 0.12);
  color: #4ade80;
  border: 1px solid rgba(34, 197, 94, 0.3);
}
.badge-status--generating {
  background: rgba(234, 179, 8, 0.12);
  color: #fcd34d;
  border: 1px solid rgba(234, 179, 8, 0.3);
}
.badge-status--archived {
  background: rgba(99, 102, 241, 0.1);
  color: #a5b4fc;
  border: 1px solid rgba(99, 102, 241, 0.25);
}
.badge-episodes {
  background: rgba(14, 165, 233, 0.12);
  color: #38bdf8;
  border: 1px solid rgba(14, 165, 233, 0.28);
}
.badge-storyboards {
  background: rgba(20, 184, 166, 0.12);
  color: #2dd4bf;
  border: 1px solid rgba(20, 184, 166, 0.28);
}
.badge-ratio {
  background: rgba(251, 146, 60, 0.1);
  color: #fb923c;
  border: 1px solid rgba(251, 146, 60, 0.25);
  font-family: monospace;
}
.badge-style {
  background: rgba(168, 85, 247, 0.1);
  color: #c084fc;
  border: 1px solid rgba(168, 85, 247, 0.25);
}
.badge-genre {
  background: rgba(249, 115, 22, 0.1);
  color: #fb923c;
  border: 1px solid rgba(249, 115, 22, 0.25);
}
.project-meta {
  font-size: 0.75rem;
  color: #71717a;
  margin: 0;
}
.project-card-actions {
  position: absolute;
  top: 12px;
  right: 12px;
  display: flex;
  gap: 6px;
}
.project-card-actions .el-button {
  --el-button-size: 28px;
  padding: 0;
}
.project-card-actions .el-button .el-icon {
  font-size: 14px;
}

/* 公共库弹窗 */
:global(.library-dialog .el-dialog__body) { padding-top: 8px; }

/* 编辑弹框内图片区 */
.lib-img-editor { display: flex; align-items: center; gap: 14px; }
.lib-img-thumb { width: 88px; height: 88px; border-radius: 8px; overflow: hidden; cursor: zoom-in; background: var(--bg-inner, #1c1c1e); border: 1px solid var(--border-color, #27272a); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.lib-img-thumb img { width: 100%; height: 100%; object-fit: cover; }
.lib-img-empty { color: var(--text-faint, #52525b); font-size: 26px; }
.lib-img-btns { display: flex; flex-direction: column; gap: 8px; }
.library-toolbar { margin-bottom: 12px; }
.library-list {
  min-height: 200px;
  max-height: 420px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.library-item {
  display: flex;
  gap: 12px;
  padding: 10px;
  background: #1c1c1e;
  border: 1px solid #27272a;
  border-radius: 8px;
}
.library-item-cover {
  width: 72px;
  height: 72px;
  flex-shrink: 0;
  border-radius: 6px;
  overflow: hidden;
  background: #27272a;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.library-item-cover img { width: 100%; height: 100%; object-fit: cover; }
.library-item-placeholder { font-size: 0.8rem; color: #71717a; }
.library-item-info { flex: 1; min-width: 0; }
.library-item-name { font-weight: 500; margin-bottom: 4px; color: #fafafa; }
.library-item-desc { font-size: 0.85rem; color: #a1a1aa; margin-bottom: 8px; }
.library-item-actions { display: flex; gap: 8px; }
.library-empty { text-align: center; color: #71717a; padding: 40px 20px; }
.library-pagination { margin-top: 12px; display: flex; justify-content: center; }

/* ===== 亮色模式适配 ===== */
html.light .film-list {
  background: #f5f3ff;
  color: #1e1b4b;
  background-image:
    radial-gradient(ellipse 70% 45% at 50% -10%, rgba(99, 102, 241, 0.1) 0%, transparent 70%),
    radial-gradient(ellipse 50% 35% at 85% 55%, rgba(139, 92, 246, 0.06) 0%, transparent 60%);
}
html.light .header {
  background: rgba(248, 246, 255, 0.88);
  border-bottom-color: rgba(99, 102, 241, 0.2);
  box-shadow: 0 1px 0 rgba(99, 102, 241, 0.1), 0 4px 16px rgba(99, 102, 241, 0.06);
}
html.light .logo-main {
  background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 50%, #9333ea 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  filter: drop-shadow(0 0 8px rgba(99, 102, 241, 0.2));
}
html.light .logo-sub {
  color: #9ca3af;
  -webkit-text-fill-color: #9ca3af;
}
html.light .project-card {
  background: rgba(255, 255, 255, 0.9);
  border-color: rgba(199, 210, 254, 0.8);
  box-shadow: 0 1px 4px rgba(99, 102, 241, 0.06), 0 2px 12px rgba(0, 0, 0, 0.04);
  backdrop-filter: none;
}
html.light .project-card::before {
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.03) 0%, transparent 60%);
}
html.light .project-card:hover {
  border-color: rgba(99, 102, 241, 0.5);
  background: rgba(255, 255, 255, 0.98);
  box-shadow: 0 12px 36px rgba(99, 102, 241, 0.12), 0 0 0 1px rgba(99, 102, 241, 0.12), 0 2px 8px rgba(0, 0, 0, 0.06);
}
html.light .action-card {
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.06) 0%, rgba(139, 92, 246, 0.04) 100%);
  border-color: rgba(99, 102, 241, 0.35);
}
html.light .action-card:hover {
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.1) 0%, rgba(139, 92, 246, 0.07) 100%);
  border-color: rgba(99, 102, 241, 0.55);
}
html.light .action-card-title { color: #4f46e5; }
html.light .project-title { color: #1e1b4b; }
html.light .project-desc { color: #4b5563; }
html.light .project-meta { color: #6b7280; }
html.light .example-hint-text { color: #6b7280; }
html.light .library-item {
  background: #faf9ff;
  border-color: #e5e7eb;
}
html.light .library-item-name { color: #1e1b4b; }
html.light .library-item-desc { color: #4b5563; }
html.light .library-empty { color: #6b7280; }
html.light .lib-img-thumb {
  background: #f3f4f6;
  border-color: #e5e7eb;
}
html.light .lib-img-empty { color: #9ca3af; }
html.light .badge-status--draft {
  background: rgba(107, 114, 128, 0.1);
  color: #4b5563;
  border-color: rgba(107, 114, 128, 0.25);
}

/* ===== 图片放大预览 ===== */
.image-preview-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0,0,0,.85);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  cursor: zoom-out;
}
.image-preview-img {
  max-width: 90vw;
  max-height: 90vh;
  border-radius: 8px;
  object-fit: contain;
}

/* ===== 首页创作区（短片） ===== */
.hero-create {
  padding: 36px 24px 8px;
}
.hero-inner {
  max-width: min(760px, 94vw);
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
}
.hero-mode-tag {
  font-size: 13px;
  padding: 5px 18px;
  border-radius: 999px;
  background: rgba(132, 204, 22, 0.16);
  border: 1px solid rgba(132, 204, 22, 0.45);
  color: #a3e635;
  font-weight: 600;
}
.hero-card {
  width: 100%;
  background: rgba(17, 17, 26, 0.78);
  border: 1px solid rgba(99, 102, 241, 0.25);
  border-radius: 18px;
  padding: 16px 16px 12px;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.35);
}
.hero-input {
  width: 100%;
  box-sizing: border-box;
  background: transparent;
  border: none;
  outline: none;
  resize: none;
  color: #e4e4e7;
  font-size: 15px;
  line-height: 1.6;
  font-family: inherit;
}
.hero-input::placeholder { color: #64748b; }
.hero-input:disabled { opacity: 0.6; }
.hero-previews {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 10px 2px 0;
}
.hero-preview-item {
  position: relative;
  width: 64px;
  height: 64px;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid rgba(99, 102, 241, 0.3);
}
.hero-preview-item img { width: 100%; height: 100%; object-fit: cover; }
.hero-preview-remove {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.65);
  color: #f87171;
  font-size: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.hero-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 10px;
  border-top: 1px solid rgba(148, 163, 184, 0.14);
  margin-top: 10px;
  flex-wrap: wrap;
}
.hero-toolbar-left {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.hero-tool-btn {
  --el-button-bg-color: transparent;
  --el-button-border-color: rgba(148, 163, 184, 0.35);
  --el-button-text-color: #a1a1aa;
}
.hero-select { width: 96px; }
.hero-send {
  --el-button-bg-color: #84cc16;
  --el-button-border-color: #84cc16;
  --el-button-text-color: #0c1210;
  --el-button-hover-bg-color: #a3e635;
  --el-button-hover-border-color: #a3e635;
  font-weight: 700;
  min-width: 110px;
}
.hero-chips {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}
.hero-chip {
  font-size: 12px;
  padding: 5px 14px;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.08);
  border: 1px solid rgba(148, 163, 184, 0.25);
  color: #a1a1aa;
  cursor: pointer;
  transition: all 0.15s;
}
.hero-chip:hover { color: #c7d2fe; border-color: rgba(99, 102, 241, 0.5); background: rgba(99, 102, 241, 0.12); }

/* ===== 项目类型页签 ===== */
.project-tabs {
  max-width: min(1400px, 96vw);
  margin: 0 auto 16px;
  display: flex;
  gap: 6px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.15);
}
.project-tab {
  appearance: none;
  background: transparent;
  border: none;
  border-bottom: 2px solid transparent;
  color: #94a3b8;
  font-size: 14px;
  padding: 10px 18px;
  cursor: pointer;
  transition: all 0.15s;
  font-family: inherit;
}
.project-tab:hover { color: #c7d2fe; }
.project-tab.active {
  color: #a5b4fc;
  border-bottom-color: #818cf8;
  font-weight: 600;
}

/* ===== 短片项目卡片 ===== */
.shortfilms-wrap { max-width: min(1400px, 96vw); margin: 0 auto; }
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

/* ===== 浅色模式适配（短片相关） ===== */
html.light .hero-card {
  background: rgba(255, 255, 255, 0.92);
  border-color: rgba(99, 102, 241, 0.25);
  box-shadow: 0 8px 32px rgba(79, 70, 229, 0.12);
}
html.light .hero-input { color: #1e293b; }
html.light .hero-input::placeholder { color: #94a3b8; }
html.light .hero-toolbar { border-top-color: rgba(100, 116, 139, 0.2); }
html.light .hero-mode-tag { background: rgba(132, 204, 22, 0.14); color: #4d7c0f; }
html.light .hero-chip { color: #475569; background: rgba(100, 116, 139, 0.06); }
html.light .project-tab { color: #64748b; }
html.light .project-tab.active { color: #4f46e5; }
html.light .project-tabs { border-bottom-color: rgba(100, 116, 139, 0.2); }
html.light .shortfilm-card { background: rgba(255, 255, 255, 0.9); border-color: rgba(99, 102, 241, 0.2); }
html.light .shortfilm-title { color: #1e293b; }
html.light .shortfilm-prompt { color: #64748b; }

/* 用户徽标 */
.user-chip {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: #a1a1aa;
  padding: 6px 12px;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.08);
  border: 1px solid rgba(148, 163, 184, 0.2);
  white-space: nowrap;
}
html.light .user-chip { color: #475569; background: rgba(100, 116, 139, 0.06); border-color: rgba(100, 116, 139, 0.25); }

/* ===== 侧边栏布局 ===== */
.film-list { display: flex; }
.sidebar {
  width: 216px;
  flex: none;
  background: rgba(12, 12, 18, 0.9);
  border-right: 1px solid rgba(99, 102, 241, 0.16);
  padding: 18px 14px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  position: sticky;
  top: 0;
  height: 100vh;
  box-sizing: border-box;
}
.side-brand {
  padding: 4px 8px 10px;
  border-bottom: 1px solid rgba(99, 102, 241, 0.14);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.side-brand-main { font-size: 16px; font-weight: 700; color: #e4e4e7; }
.side-brand-sub { font-size: 11px; color: #52525b; letter-spacing: 0.04em; }
.side-new {
  display: flex;
  align-items: center;
  gap: 8px;
  background: rgba(99, 102, 241, 0.14);
  border: 1px solid rgba(99, 102, 241, 0.4);
  color: #c7d2fe;
  border-radius: 10px;
  padding: 10px 14px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  font-family: inherit;
  transition: all 0.15s;
}
.side-new:hover { background: rgba(99, 102, 241, 0.24); }
.side-nav { display: flex; flex-direction: column; gap: 4px; flex: 1; }
.side-item {
  display: flex;
  align-items: center;
  gap: 10px;
  background: transparent;
  border: none;
  color: #94a3b8;
  font-size: 14px;
  padding: 10px 12px;
  border-radius: 10px;
  cursor: pointer;
  text-align: left;
  font-family: inherit;
  transition: all 0.15s;
}
.side-item:hover { color: #c7d2fe; background: rgba(99, 102, 241, 0.1); }
.side-item.active { color: #e0e7ff; background: rgba(99, 102, 241, 0.2); font-weight: 600; }
.side-footer { border-top: 1px solid rgba(99, 102, 241, 0.14); padding-top: 12px; display: flex; flex-direction: column; gap: 8px; }
.side-user-name { font-size: 13px; color: #c7d2fe; font-weight: 600; }
.side-user-org { font-size: 11px; color: #64748b; }
.side-logout {
  appearance: none;
  background: transparent;
  border: 1px solid rgba(148, 163, 184, 0.25);
  color: #94a3b8;
  font-size: 12px;
  padding: 7px 0;
  border-radius: 8px;
  cursor: pointer;
  font-family: inherit;
  transition: all 0.15s;
}
.side-logout:hover { color: #f87171; border-color: rgba(239, 68, 68, 0.4); }
.layout-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.topbar {
  background: rgba(12, 12, 18, 0.82);
  backdrop-filter: blur(16px);
  border-bottom: 1px solid rgba(99, 102, 241, 0.16);
  padding: 10px 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  position: sticky;
  top: 0;
  z-index: 100;
}
.crumb { font-size: 13px; color: #a1a1aa; }
.crumb-sep { color: #3f3f46; margin: 0 6px; }
.topbar-actions { display: flex; align-items: center; gap: 8px; }
.topbar-btn {
  --el-button-bg-color: rgba(99, 102, 241, 0.08);
  --el-button-border-color: rgba(99, 102, 241, 0.25);
  --el-button-text-color: #a1a1aa;
}
.main { padding: 22px 28px 60px; flex: 1; }
.view { max-width: min(1400px, 96vw); margin: 0 auto; }
.view-head { margin: 18px 0 14px; }
.view-title { margin: 0; font-size: 17px; font-weight: 700; color: #e4e4e7; }
.gallery-head { margin: 30px 0 14px; }
.gallery-title { margin: 0; font-size: 17px; font-weight: 700; color: #e4e4e7; }
.res-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 18px; }
.res-card {
  background: rgba(17, 17, 26, 0.72);
  border: 1px solid rgba(99, 102, 241, 0.2);
  border-radius: 14px;
  padding: 24px 20px;
  cursor: pointer;
  transition: transform 0.15s, border-color 0.15s;
}
.res-card:hover { transform: translateY(-3px); border-color: rgba(99, 102, 241, 0.55); }
.res-icon { font-size: 30px; color: #818cf8; }
.res-title { margin: 12px 0 6px; font-size: 15px; color: #e4e4e7; }
.res-desc { margin: 0; font-size: 12px; color: #64748b; }
html.light .sidebar { background: rgba(255, 255, 255, 0.92); border-right-color: rgba(99, 102, 241, 0.15); }
html.light .side-brand-main { color: #1e293b; }
html.light .side-item { color: #64748b; }
html.light .side-item.active { color: #4f46e5; background: rgba(99, 102, 241, 0.1); }
html.light .topbar { background: rgba(255, 255, 255, 0.9); }
html.light .view-title, html.light .gallery-title { color: #1e293b; }
html.light .res-card { background: rgba(255, 255, 255, 0.9); }
html.light .res-title { color: #1e293b; }

/* ===== 首页模式页签（图片/视频） ===== */
.hero-mode-tabs {
  display: flex;
  background: rgba(99, 102, 241, 0.08);
  border: 1px solid rgba(99, 102, 241, 0.2);
  border-radius: 999px;
  padding: 4px;
  gap: 4px;
}
.hero-tab {
  appearance: none;
  border: none;
  background: transparent;
  color: #8b98a5;
  font-size: 14px;
  padding: 8px 26px;
  border-radius: 999px;
  cursor: pointer;
  font-family: inherit;
  transition: all 0.15s;
}
.hero-tab.active {
  background: #6366f1;
  color: #fff;
  font-weight: 700;
}

/* ===== 推荐模板区 ===== */
.tpl-section { margin-top: 26px; }
.tpl-cats {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-bottom: 16px;
}
.tpl-cat {
  appearance: none;
  background: rgba(148, 163, 184, 0.08);
  border: 1px solid rgba(148, 163, 184, 0.25);
  color: #a1a1aa;
  font-size: 13px;
  padding: 6px 16px;
  border-radius: 999px;
  cursor: pointer;
  font-family: inherit;
  transition: all 0.15s;
}
.tpl-cat:hover { color: #c7d2fe; }
.tpl-cat.active {
  background: rgba(99, 102, 241, 0.22);
  border-color: rgba(99, 102, 241, 0.55);
  color: #e0e7ff;
  font-weight: 600;
}
.tpl-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 16px;
}
.tpl-card { cursor: pointer; }
.tpl-cover {
  position: relative;
  aspect-ratio: 16/11;
  border-radius: 14px;
  overflow: hidden;
  border: 1px solid rgba(99, 102, 241, 0.2);
  background: rgba(99, 102, 241, 0.06);
  transition: border-color 0.15s, transform 0.15s;
}
.tpl-card:hover .tpl-cover { border-color: rgba(99, 102, 241, 0.6); transform: translateY(-2px); }
.tpl-cover img, .tpl-cover video {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.tpl-cover-fallback {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(129, 140, 248, 0.5);
  font-size: 32px;
}
.tpl-type {
  position: absolute;
  top: 8px;
  left: 8px;
  font-size: 12px;
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.62);
  backdrop-filter: blur(4px);
}
.tpl-type.image { color: #a3e635; }
.tpl-type.video { color: #c7d2fe; }
.tpl-overlay {
  position: absolute;
  inset: 0;
  background: linear-gradient(to top, rgba(0, 0, 0, 0.6) 0%, rgba(0, 0, 0, 0.1) 45%, transparent 70%);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: 8px;
  padding-bottom: 14px;
  opacity: 0;
  transition: opacity 0.18s;
}
.tpl-card:hover .tpl-overlay { opacity: 1; }
.tpl-make, .tpl-view {
  appearance: none;
  border: none;
  background: rgba(255, 255, 255, 0.92);
  color: #18181b;
  font-size: 14px;
  font-weight: 700;
  padding: 9px 22px;
  border-radius: 10px;
  cursor: pointer;
  font-family: inherit;
  transition: background 0.15s;
}
.tpl-view { background: rgba(255, 255, 255, 0.78); font-weight: 600; }
.tpl-make:hover, .tpl-view:hover { background: #fff; }
.fx-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 12px;
  max-height: 60vh;
  overflow: auto;
}
.fx-item { width: 100%; aspect-ratio: 16/11; border-radius: 10px; overflow: hidden; border: 1px solid rgba(99, 102, 241, 0.25); }
.fx-item img { width: 100%; height: 100%; object-fit: cover; display: block; }
.fx-video video { width: 100%; height: 100%; object-fit: contain; display: block; background: #000; }
.tpl-title {
  margin: 8px 2px 0;
  font-size: 13px;
  color: #a1a1aa;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tpl-empty {
  grid-column: 1 / -1;
  text-align: center;
  color: #64748b;
  padding: 50px 0;
  font-size: 14px;
}

/* ===== 图片生成弹窗 ===== */
.imggen-body { min-height: 220px; display: flex; align-items: center; justify-content: center; }
.imggen-loading { text-align: center; color: #a5b4fc; }
.imggen-loading .spin { font-size: 30px; animation: spin 1.2s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.imggen-loading p { margin: 12px 0 0; color: #94a3b8; font-size: 13px; }
.imggen-done { width: 100%; display: flex; flex-direction: column; gap: 12px; }
.imggen-img { width: 100%; border-radius: 12px; display: block; }
.imggen-actions { display: flex; justify-content: flex-end; }
.imggen-error { color: #f87171; font-size: 14px; }
html.light .hero-tab { color: #64748b; }
html.light .tpl-cat { color: #64748b; }
html.light .tpl-cat.active { color: #4f46e5; }
html.light .tpl-card .tpl-title { color: #475569; }
</style>
