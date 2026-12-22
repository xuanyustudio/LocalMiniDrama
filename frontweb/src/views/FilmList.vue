<template>
  <div class="film-list">
    <aside class="sidebar">
      <div class="side-brand">
        <span class="side-brand-main">AI创作平台</span>
        <span class="side-brand-sub">LocalMiniDrama</span>
      </div>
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
        <div class="crumb">
          工作台 <span class="crumb-sep">/</span> {{ viewTitle }}
          <el-button v-if="mainView === 'v2b'" size="small" class="topbar-btn" @click="openV2bInNewTab">新窗口打开</el-button>
        </div>
        <div class="topbar-actions">
          <el-button v-if="user && user.role === 'admin'" class="topbar-btn" @click="$router.push('/admin-templates')">
            <el-icon><MagicStick /></el-icon>模板管理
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
                <div v-if="heroVideoPreviews.length" class="hero-previews">
                  <div v-for="(p, i) in heroVideoPreviews" :key="'v' + i" class="hero-preview-item video">
                    <video :src="p" muted preload="metadata"></video>
                    <el-icon class="hero-preview-remove" @click="removeHeroVideo(i)"><Delete /></el-icon>
                  </div>
                </div>
                <div v-if="heroAudioNames.length" class="hero-audios">
                  <span v-for="(n, i) in heroAudioNames" :key="'a' + i" class="hero-audio-chip">
                    {{ n }}
                    <el-icon class="hero-audio-del" @click="removeHeroAudio(i)"><Delete /></el-icon>
                  </span>
                </div>
                <div v-if="heroRefVideos.length || heroRefAudios.length" class="hero-previews">
                  <div v-for="(u, i) in heroRefVideos" :key="'rv' + i" class="hero-preview-item video">
                    <video :src="u" muted preload="metadata"></video>
                    <el-icon class="hero-preview-remove" @click="removeHeroRefVideo(i)"><Delete /></el-icon>
                  </div>
                  <span v-for="(u, i) in heroRefAudios" :key="'ra' + i" class="hero-audio-chip">
                    模板音频 {{ i + 1 }}
                    <el-icon class="hero-audio-del" @click="removeHeroRefAudio(i)"><Delete /></el-icon>
                  </span>
                </div>
                <div v-if="hasHeroRefMaterials" class="hero-ref-notes-wrap">
                  <p class="hero-ref-notes-hint">素材指代（在冒号后填写每个素材的用途，生成时按标签传给模型）：</p>
                  <textarea
                    v-model="heroRefNotes"
                    class="hero-ref-notes"
                    rows="3"
                    placeholder="<Picture 1>：女主角形象参考&#10;<Video 1>：城市夜景运镜参考"
                  ></textarea>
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
                      <el-upload :show-file-list="false" :auto-upload="false" accept="video/mp4,video/quicktime,video/webm" multiple :on-change="onHeroVideoChange">
                        <el-button size="small" class="hero-tool-btn" :disabled="heroBusy">
                          <el-icon><VideoPlay /></el-icon>参考视频{{ heroVideoFiles.length ? ` ${heroVideoFiles.length}/3` : '' }}
                        </el-button>
                      </el-upload>
                      <el-upload :show-file-list="false" :auto-upload="false" accept="audio/*" multiple :on-change="onHeroAudioChange">
                        <el-button size="small" class="hero-tool-btn" :disabled="heroBusy">
                          <el-icon><Mic /></el-icon>参考音频{{ heroAudioFiles.length ? ` ${heroAudioFiles.length}/3` : '' }}
                        </el-button>
                      </el-upload>
                      <el-select
                        v-model="heroVideoModel"
                        size="small"
                        class="hero-select"
                        style="width: 170px"
                        placeholder="默认模型"
                        clearable
                        :disabled="heroBusy"
                      >
                        <el-option-group v-for="g in heroVideoModelGroups" :key="g.label" :label="g.label">
                          <el-option v-for="m in g.models" :key="m" :label="m" :value="m" />
                        </el-option-group>
                      </el-select>
                      <!-- 参数随所选模型变化：分辨率 / 时长 / 画幅均由 heroVideoCaps 提供 -->
                      <el-select
                        v-model="heroVideoResolution"
                        size="small"
                        class="hero-select"
                        style="width: 104px"
                        :disabled="heroBusy || !heroVideoCaps.resolutions.length"
                      >
                        <el-option
                          v-for="r in heroVideoCaps.resolutions"
                          :key="r"
                          :label="r === 'auto' ? (heroVideoCaps.autoLabel || '默认清晰度') : r"
                          :value="r"
                        />
                      </el-select>
                      <el-select v-model="heroDuration" size="small" class="hero-select" :disabled="heroBusy">
                        <el-option
                          v-for="d in heroVideoCaps.durations"
                          :key="d"
                          :label="d === 'auto' ? '智能时长' : d + ' 秒'"
                          :value="d"
                        />
                      </el-select>
                      <el-select v-model="heroRatio" size="small" class="hero-select" :disabled="heroBusy">
                        <el-option
                          v-for="r in heroVideoCaps.ratios"
                          :key="r"
                          :label="r === 'adaptive' ? '自适应' : r"
                          :value="r"
                        />
                      </el-select>
                    </template>
                    <el-select
                      v-if="heroMode !== 'video'"
                      v-model="heroImageModel"
                      size="small"
                      class="hero-select"
                      style="width: 170px"
                      placeholder="默认模型"
                      clearable
                      :disabled="heroBusy"
                    >
                      <el-option-group v-for="g in heroImageModelGroups" :key="g.label" :label="g.label">
                        <el-option v-for="m in g.models" :key="m" :label="m" :value="m" />
                      </el-option-group>
                    </el-select>
                    <el-select v-if="heroMode !== 'video'" v-model="heroImageRatio" size="small" class="hero-select" :disabled="heroBusy">
                      <el-option label="1:1" value="1:1" />
                      <el-option label="16:9" value="16:9" />
                      <el-option label="9:16" value="9:16" />
                      <el-option label="4:3" value="4:3" />
                      <el-option label="3:4" value="3:4" />
                    </el-select>
                    <el-select
                      v-if="heroMode !== 'video'"
                      v-model="heroImageResolution"
                      size="small"
                      class="hero-select"
                      style="width: 92px"
                      :disabled="heroBusy"
                    >
                      <el-option label="2K" value="2K" />
                      <el-option label="4K" value="4K" />
                    </el-select>
                  </div>
                  <el-button
                    round
                    class="hero-send"
                    :loading="heroBusy"
                    :disabled="heroBusy"
                    :title="heroMode === 'image' ? '生成图片' : '生成短片'"
                    :aria-label="heroMode === 'image' ? '生成图片' : '生成短片'"
                    @click="onHeroSubmit"
                  >
                    <el-icon v-if="!heroBusy" class="hero-send-icon"><ArrowUp /></el-icon>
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
            <div class="tpl-bar">
              <div class="tpl-cats">
                <button class="tpl-cat" :class="{ active: templateFilter === 'featured' }" @click="templateFilter = 'featured'">推荐</button>
                <button class="tpl-cat" :class="{ active: templateFilter === 'all' }" @click="templateFilter = 'all'">全部</button>
                <button class="tpl-cat" v-for="c in templateCats" :key="c" :class="{ active: templateFilter === c }" @click="templateFilter = c">{{ c }}</button>
              </div>
              <button class="tpl-more" v-if="filteredTemplates.length > 8" @click="showAllTemplates = !showAllTemplates">
                {{ showAllTemplates ? '收起' : '查看更多' }}
              </button>
            </div>
            <div v-loading="templatesLoading" class="tpl-grid tpl-grid-desk">
              <div v-for="t in visibleTemplates" :key="t.id" class="tpl-card" @click="openTemplateDialog(t)">
                <div class="tpl-cover">
                  <video
                    v-if="tplCoverIsVideo(t)"
                    :src="tplCoverUrl(t)"
                    muted
                    loop
                    playsinline
                    preload="metadata"
                    @mouseenter="e => e.target.play && e.target.play().catch(() => {})"
                    @mouseleave="e => { if (e.target) { e.target.pause(); e.target.currentTime = 0 } }"
                  ></video>
                  <img v-else-if="tplCoverUrl(t)" :src="tplCoverUrl(t)" alt="" />
                  <div v-else class="tpl-cover-fallback"><el-icon><MagicStick /></el-icon></div>
                  <span class="tpl-type" :class="t.type">
                    <el-icon v-if="t.type === 'video'"><VideoPlay /></el-icon>
                    <el-icon v-else><PictureFilled /></el-icon>
                    {{ t.type === 'image' ? '图片' : '视频' }}
                  </span>
                  <div class="tpl-overlay">
                    <button class="tpl-make" @click.stop="applyTemplate(t)">制作同款</button>
                  </div>
                </div>
                <p class="tpl-name">{{ t.title }}</p>
              </div>
              <div v-if="!templatesLoading && visibleTemplates.length === 0" class="tpl-empty">
                暂无{{ templateFilter === 'featured' ? '推荐模板，可在模板管理里设置权重' : heroMode === 'image' ? '图片' : '视频' }}模板
              </div>
            </div>
          </div>
        </section>

        <!-- 创意短片视图 -->
        <section v-show="mainView === 'shorts'" class="view">
          <div class="view-head"><h2 class="view-title">创意短片</h2></div>
          <div class="grid-clip">
          <div v-loading="loading" class="project-grid">
            <!-- 快速开始：新建创意短片（单集成片） -->
            <div class="project-card action-card" @click="openShortNewDialog">
              <div class="action-card-inner">
                <h3 class="action-card-title">快速开始</h3>
                <p style="margin: 0; font-size: 13px; color: #94a3b8; text-align: center;">
                  探店 / 产品种草 / 品牌宣传 / 教育科普 / 校园纪实 / 活动快剪…
                </p>
                <div class="action-card-buttons">
                  <el-button type="primary" size="large" class="action-btn">
                    <el-icon><Plus /></el-icon>新建创意短片
                  </el-button>
                </div>
              </div>
            </div>
            <!-- 创意短片项目 -->
            <div
              v-for="d in shortVideoDramas"
              :key="'sv-' + d.id"
              class="project-card"
              @click="openProject(d.id)"
            >
              <div class="project-card-actions" @click.stop>
                <el-button size="small" circle :icon="Edit" title="编辑" @click="openEditDialog(d)" />
                <el-button size="small" type="danger" plain circle :icon="Delete" title="删除" @click="onDelete(d)" />
              </div>
              <div class="project-card-body">
                <h3 class="project-title">{{ d.title || '未命名短片' }}</h3>
                <p class="project-desc">{{ d.description || '暂无短片梗概' }}</p>
                <div class="project-badges">
                  <span class="badge badge-status" :class="'badge-status--' + (d.status || 'draft')">{{ formatStatus(d.status) }}</span>
                  <span class="badge badge-kind">创意短片</span>
                  <span v-if="d.metadata?.aspect_ratio" class="badge badge-ratio">{{ d.metadata.aspect_ratio }}</span>
                </div>
                <p class="project-meta">{{ formatDate(d.updated_at) }}</p>
              </div>
            </div>
          </div>
          </div>
          <div class="grid-more">
            <el-button link type="primary" @click="switchView('projects')">查看全部项目 →</el-button>
          </div>
          <div v-if="!loading && shortVideoDramas.length === 0" class="empty">
            还没有创意短片，点击上方「快速开始」创建第一条
          </div>

          <!-- 行业模板（创意短片） -->
          <div class="tpl-section">
            <div class="tpl-bar">
              <div class="tpl-cats">
                <button class="tpl-cat" :class="{ active: svTplFilter === 'featured' }" @click="svTplFilter = 'featured'">推荐</button>
                <button class="tpl-cat" :class="{ active: svTplFilter === 'all' }" @click="svTplFilter = 'all'">全部</button>
                <button
                  v-for="c in svTplCats"
                  :key="c"
                  class="tpl-cat"
                  :class="{ active: svTplFilter === c }"
                  @click="svTplFilter = c"
                >{{ svKindLabel(c) }}</button>
              </div>
              <button class="tpl-more" v-if="filteredSvTemplates.length > 8" @click="showAllSvTemplates = !showAllSvTemplates">
                {{ showAllSvTemplates ? '收起' : '查看更多' }}
              </button>
            </div>
            <div v-loading="templatesLoading" class="tpl-grid tpl-grid-desk">
              <div v-for="t in visibleSvTemplates" :key="'svt-' + t.id" class="tpl-card" @click="openSvTplDetail(t)">
                <div class="tpl-cover">
                  <video
                    v-if="tplMediaVideo(t)"
                    :src="tplMediaVideo(t)"
                    muted loop playsinline preload="metadata"
                    @mouseenter="(e) => e.target.play && e.target.play().catch(() => {})"
                    @mouseleave="(e) => { if (e.target) { e.target.pause(); e.target.currentTime = 0 } }"
                  ></video>
                  <!-- 静态时显示封面图（视频首帧常是黑场/片头），悬停淡出播放视频 -->
                  <img v-if="tplMediaVideo(t) && tplMediaImage(t)" class="tpl-poster" :src="tplMediaImage(t)" alt="" />
                  <img v-else-if="tplMediaImage(t)" :src="tplMediaImage(t)" alt="" />
                  <div v-else class="tpl-cover-fallback"><el-icon><MagicStick /></el-icon></div>
                  <span class="tpl-type"><el-icon><VideoPlay /></el-icon>{{ svKindLabel(t.category) }}</span>
                  <div class="tpl-overlay">
                    <button class="tpl-make" @click.stop="applySvTemplate(t)">制作同款</button>
                  </div>
                </div>
                <p class="tpl-name">{{ t.title }}</p>
              </div>
              <div v-if="!templatesLoading && visibleSvTemplates.length === 0" class="tpl-empty">
                暂无创意短片模板，可在「模板管理」中添加
              </div>
            </div>
          </div>

        </section>

        <!-- 资源视图 -->
        <section v-show="mainView === 'resources'" class="view view-res">
          <div class="view-head res-head">
            <div class="res-tabs">
              <button class="res-tab" :class="{ active: resTab === 'character' }" @click="switchResTab('character')">角色</button>
              <button class="res-tab" :class="{ active: resTab === 'scene' }" @click="switchResTab('scene')">场景</button>
              <button class="res-tab" :class="{ active: resTab === 'prop' }" @click="switchResTab('prop')">道具</button>
            </div>
            <div class="res-toolbar">
              <el-input
                v-model="resKeyword"
                placeholder="搜索名称或描述"
                clearable
                style="width: 200px"
                @keyup.enter="doResSearch"
                @clear="doResSearch"
              />
              <el-button class="topbar-btn" @click="doResSearch">
                <el-icon><Search /></el-icon>搜索
              </el-button>
            </div>
          </div>
          <div v-loading="resLoading" class="res-grid res-grid--assets">
            <div v-for="item in resList" :key="resTab + '-' + item.id" class="rcard" @click="openResDetail(item)">
              <div class="rcard-cover">
                <img v-if="item.image_url || item.local_path" :src="assetImageUrl(item)" alt="" />
                <div v-else class="rcard-fallback"><el-icon><PictureFilled /></el-icon></div>
                <span class="rcard-type">{{ resTabLabel }}</span>
              </div>
              <div class="rcard-body">
                <h3 class="rcard-title">{{ resItemName(item) }}</h3>
                <p class="rcard-desc">{{ resItemDesc(item) }}</p>
              </div>
            </div>
            <div v-if="!resLoading && resList.length === 0" class="res-empty">
              暂无{{ resTabLabel }}素材，可在项目中将素材「加入素材库」后在此查看
            </div>
          </div>
          <div class="res-pagination">
            <el-pagination
              v-model:current-page="resPage"
              v-model:page-size="resPageSize"
              :total="resTotal"
              :page-sizes="[12, 24, 48]"
              layout="total, sizes, prev, pager, next"
              @current-change="loadResList"
              @size-change="loadResList"
            />
          </div>
        </section>

        <!-- 短剧视图 -->
        <section v-show="mainView === 'dramas'" class="view">
          <div class="view-head"><h2 class="view-title">短剧工作台</h2></div>
          <div class="grid-clip">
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
            v-for="d in dramaOnlyProjects"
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
                <span v-if="d.kind === 'short_video'" class="badge badge-kind">创意短片</span>
                <span v-if="d.kind !== 'short_video' && d.episodes?.length" class="badge badge-episodes">{{ d.episodes.length }} 集</span>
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
      </div>
      <div class="grid-more">
        <el-button link type="primary" @click="switchView('projects')">查看全部项目 →</el-button>
      </div>

          <!-- 行业模板（短剧） -->
          <div class="tpl-section">
            <div class="tpl-bar">
              <div class="tpl-cats">
                <button class="tpl-cat" :class="{ active: dramaTplFilter === 'featured' }" @click="dramaTplFilter = 'featured'">推荐</button>
                <button class="tpl-cat" :class="{ active: dramaTplFilter === 'all' }" @click="dramaTplFilter = 'all'">全部</button>
                <button
                  v-for="c in dramaTplCats"
                  :key="c"
                  class="tpl-cat"
                  :class="{ active: dramaTplFilter === c }"
                  @click="dramaTplFilter = c"
                >{{ c }}</button>
              </div>
              <button class="tpl-more" v-if="filteredDramaTemplates.length > 8" @click="showAllDramaTemplates = !showAllDramaTemplates">
                {{ showAllDramaTemplates ? '收起' : '查看更多' }}
              </button>
            </div>
            <div v-loading="templatesLoading" class="tpl-grid tpl-grid-desk">
              <div v-for="t in visibleDramaTemplates" :key="'dt-' + t.id" class="tpl-card" @click="openDramaTplDetail(t)">
                <div class="tpl-cover">
                  <video
                    v-if="tplMediaVideo(t)"
                    :src="tplMediaVideo(t)"
                    muted loop playsinline preload="metadata"
                    @mouseenter="(e) => e.target.play && e.target.play().catch(() => {})"
                    @mouseleave="(e) => { if (e.target) { e.target.pause(); e.target.currentTime = 0 } }"
                  ></video>
                  <!-- 静态时显示封面图，悬停淡出播放视频 -->
                  <img v-if="tplMediaVideo(t) && tplMediaImage(t)" class="tpl-poster" :src="tplMediaImage(t)" alt="" />
                  <img v-else-if="tplMediaImage(t)" :src="tplMediaImage(t)" alt="" />
                  <div v-else class="tpl-cover-fallback"><el-icon><MagicStick /></el-icon></div>
                  <span class="tpl-type"><el-icon><VideoPlay /></el-icon>{{ (t.episodes || []).length || '短剧' }} 条</span>
                  <!-- 短剧模板：卡片上不展示「一键同款」，改为点入详情后操作 -->
                </div>
                <p class="tpl-name">{{ t.title }}</p>
              </div>
              <div v-if="!templatesLoading && visibleDramaTemplates.length === 0" class="tpl-empty">
                暂无短剧模板，可在「模板管理」中添加（含作品介绍与选集）
              </div>
            </div>
          </div>
      </section>

        <!-- 项目汇总视图 -->
        <section v-show="mainView === 'projects'" class="view">
          <div class="view-head"><h2 class="view-title">我的短片</h2></div>
          <div v-loading="loading" class="projects-wrap">
            <div class="project-grid">
              <div
                v-for="d in shortVideoDramas"
                :key="'pv-sv-' + d.id"
                class="project-card"
                @click="openProject(d.id)"
              >
                <div class="project-card-actions" @click.stop>
                  <el-button size="small" circle :icon="Edit" title="编辑" @click="openEditDialog(d)" />
                  <el-button size="small" type="danger" plain circle :icon="Delete" title="删除" @click="onDelete(d)" />
                </div>
                <div class="project-card-body">
                  <h3 class="project-title">{{ d.title || '未命名短片' }}</h3>
                  <p class="project-desc">{{ d.description || '暂无短片梗概' }}</p>
                  <div class="project-badges">
                    <span class="badge badge-status" :class="'badge-status--' + (d.status || 'draft')">{{ formatStatus(d.status) }}</span>
                    <span class="badge badge-kind">创意短片</span>
                    <span v-if="d.episodes?.length" class="badge badge-episodes">{{ d.episodes.length }} 条</span>
                    <span v-if="totalStoryboards(d) > 0" class="badge badge-storyboards">{{ totalStoryboards(d) }} 分镜</span>
                    <span v-if="d.metadata?.aspect_ratio" class="badge badge-ratio">{{ d.metadata.aspect_ratio }}</span>
                    <span v-if="d.style" class="badge badge-style">{{ formatStyle(d.style) }}</span>
                  </div>
                  <p class="project-meta">{{ formatDate(d.updated_at) }}</p>
                </div>
              </div>
              <div v-if="!loading && shortVideoDramas.length === 0" class="res-empty">
                还没有创意短片，可在「创意短片」菜单中创建
              </div>
            </div>
          </div>
          <div class="view-head"><h2 class="view-title">我的短剧</h2></div>
          <div v-loading="loading" class="projects-wrap">
            <div class="project-grid">
              <div v-if="!loading && dramaOnlyProjects.length === 0" class="res-empty">
                还没有短剧项目，可在「短剧工作台」中创建
              </div>
              <div
                v-for="d in dramaOnlyProjects"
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
                    <span v-if="d.kind === 'short_video'" class="badge badge-kind">创意短片</span>
                    <span v-if="d.kind !== 'short_video' && d.episodes?.length" class="badge badge-episodes">{{ d.episodes.length }} 集</span>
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

          <!-- 我的图片 -->
          <div class="view-head"><h2 class="view-title">我的图片</h2></div>
          <div v-loading="myImagesLoading" class="res-grid res-grid--images">
            <div
              v-for="img in myImages"
              :key="'img-' + img.id"
              class="rcard"
              @click="onMyImageClick(img)"
            >
              <div class="rcard-cover">
                <img v-if="assetImageUrl(img)" :src="assetImageUrl(img)" alt="" />
                <div v-else class="rcard-processing">
                  <el-icon v-if="isGenerating(img)" class="spin"><Loading /></el-icon>
                  <el-icon v-else><PictureFilled /></el-icon>
                </div>
                <span v-if="isGenerating(img)" class="rcard-status">生成中</span>
                <span v-else-if="img.status === 'failed'" class="rcard-status rcard-status--fail">生成失败</span>
                <span v-else-if="assetImageUrl(img)" class="rcard-type">图片</span>
              </div>
              <div class="rcard-body">
                <p class="rcard-desc" style="min-height: 0;">{{ img.prompt || '无提示词' }}</p>
              </div>
            </div>
            <div v-if="!myImagesLoading && myImages.length === 0" class="res-empty">
              还没有图片，去首页生成一张试试
            </div>
            </div>

            <!-- 我的视频（首页视频创作生成记录） -->
            <div class="view-head">
              <h2 class="view-title">我的视频</h2>
              <el-button
                size="small"
                plain
                :loading="checkingLibrary"
                @click="runLibraryCheck"
                :title="'检查分辨率（长边≥3840）与字幕情况，只出报告不删除'"
              >
                片库检查
              </el-button>
            </div>
            <div v-loading="myVideosLoading" class="res-grid res-grid--videos">
              <div
                v-for="v in myVideos"
                :key="'vid-' + v.id"
                class="rcard"
                @click="onMyVideoClick(v)"
              >
                <div class="rcard-cover">
                  <video
                    v-if="videoMediaUrl(v)"
                    :src="videoMediaUrl(v)"
                    muted loop playsinline preload="metadata"
                    @mouseenter="(e) => e.target.play && e.target.play().catch(() => {})"
                    @mouseleave="(e) => { if (e.target) { e.target.pause(); e.target.currentTime = 0 } }"
                  ></video>
                  <div v-else class="rcard-processing">
                    <el-icon v-if="isGenerating(v)" class="spin"><Loading /></el-icon>
                    <el-icon v-else><VideoPlay /></el-icon>
                  </div>
                  <!-- 片库检查结果角标（只做提示，不删素材） -->
                  <span
                    v-if="libraryCheckMap[v.id]"
                    class="rcard-check"
                    :class="'rcard-check--' + libraryCheckMap[v.id].verdict"
                    :title="(libraryCheckMap[v.id].reasons || []).join('\n')"
                  >
                    {{ checkBadgeText(libraryCheckMap[v.id]) }}
                  </span>
                  <span v-if="isGenerating(v)" class="rcard-status">生成中</span>
                  <span v-else-if="v.status === 'failed'" class="rcard-status rcard-status--fail">生成失败</span>
                  <span v-else class="rcard-type">视频</span>
                </div>
                <div class="rcard-body">
                  <p class="rcard-desc" style="min-height: 0;">{{ v.prompt || '无提示词' }}</p>
                </div>
              </div>
              <div v-if="!myVideosLoading && myVideos.length === 0" class="res-empty">
                还没有视频，去首页「视频创作」生成一条试试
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
        <el-form-item label="图片/视频风格">
          <el-select v-model="newForm.style" style="width: 100%">
            <el-option-group v-for="g in generationStyleOptions" :key="g.label" :label="g.label">
              <el-option v-for="o in g.options" :key="o.value" :label="o.label" :value="o.value" />
            </el-option-group>
          </el-select>
          <p style="margin: 4px 0 0; font-size: 12px; color: #71717a;">全剧统一的画面画风，决定角色/场景/分镜图与视频的生成风格，进入项目后仍可修改</p>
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

    <!-- 视频播放弹窗 -->
    <el-dialog v-model="showVideoPreview" title="视频预览" width="860px" top="6vh" @closed="previewVideoUrl = ''">
      <video
        v-if="previewVideoUrl"
        :src="previewVideoUrl"
        controls
        autoplay
        playsinline
        style="width: 100%; max-height: 68vh; background: #000; border-radius: 10px; display: block;"
      ></video>
    </el-dialog>

    <!-- 短剧模板详情：左媒体 + 右作品介绍与选集 -->
    <el-dialog v-model="showDramaTplDetail" :title="dramaTplDetail?.title || '短剧模板'" width="1040px" top="5vh" class="dtpl-dialog">
      <div v-if="dramaTplDetail" class="dtpl-body">
        <div class="dtpl-media">
          <video
            v-if="dramaTplEpisodeMedia"
            :key="dramaTplEpisodeMedia + '#' + dramaTplSelectedEp"
            :src="dramaTplEpisodeMedia"
            controls
            autoplay
            playsinline
          ></video>
          <img v-else-if="tplMediaImage(dramaTplDetail)" :src="tplMediaImage(dramaTplDetail)" alt="" />
          <div v-else class="tpl-cover-fallback"><el-icon><MagicStick /></el-icon></div>
        </div>
        <div class="dtpl-side">
          <h3 class="dtpl-title">{{ dramaTplDetail.title }}</h3>
          <p v-if="dramaTplDetail.author" class="dtpl-author">{{ dramaTplDetail.author }}</p>
          <div class="dtpl-sec-title">作品介绍</div>
          <p class="dtpl-intro">{{ dramaTplDetail.intro || '暂无介绍' }}</p>
          <div class="dtpl-sec-title">
            选集
            <span class="dtpl-ep-count">{{ (dramaTplDetail.episodes || []).length }} 条</span>
          </div>
          <div class="dtpl-eps">
            <div
              v-for="(ep, i) in dramaTplDetail.episodes"
              :key="i"
              class="dtpl-ep"
              :class="{ active: dramaTplSelectedEp === i }"
              @click="selectDramaTplEpisode(i)"
            >
              <div class="dtpl-ep-cover">
                <video v-if="ep.video_url" :src="ep.video_url" muted preload="metadata"></video>
                <img v-else-if="ep.cover_url" :src="ep.cover_url" alt="" />
                <div v-else class="tpl-cover-fallback"><el-icon><VideoPlay /></el-icon></div>
                <span class="dtpl-ep-no">第 {{ i + 1 }} 条</span>
                <span v-if="dramaTplSelectedEp === i" class="dtpl-ep-playing">播放中</span>
              </div>
              <div class="dtpl-ep-meta">
                <span class="dtpl-ep-title">{{ ep.title || '未命名' }}</span>
                <span v-if="ep.duration" class="dtpl-ep-dur">{{ fmtDuration(ep.duration) }}</span>
              </div>
            </div>
            <div v-if="!(dramaTplDetail.episodes || []).length" class="tpl-empty" style="padding: 16px 0;">暂无选集</div>
          </div>
        </div>
      </div>
      <template #footer>
        <el-button @click="showDramaTplDetail = false">关闭</el-button>
      </template>
    </el-dialog>

    <!-- 创意短片模板详情 -->
    <el-dialog v-model="showSvTplDetail" :title="svTplDetail?.title || '短片模板'" width="900px" top="8vh" class="dtpl-dialog">
      <div v-if="svTplDetail" class="dtpl-body">
        <div class="dtpl-media">
          <video v-if="tplMediaVideo(svTplDetail)" :src="tplMediaVideo(svTplDetail)" controls playsinline></video>
          <img v-else-if="tplMediaImage(svTplDetail)" :src="tplMediaImage(svTplDetail)" alt="" />
          <div v-else class="tpl-cover-fallback"><el-icon><MagicStick /></el-icon></div>
        </div>
        <div class="dtpl-side">
          <h3 class="dtpl-title">{{ svTplDetail.title }}</h3>
          <div class="dtpl-rows">
            <div class="dtpl-row"><span class="dtpl-k">内容类型</span><span>{{ svKindLabel(svTplDetail.category) }}</span></div>
            <div v-if="svTplDetail.duration" class="dtpl-row"><span class="dtpl-k">目标时长</span><span>{{ svTplDetail.duration }} 秒</span></div>
            <div v-if="svTplDetail.aspect_ratio" class="dtpl-row"><span class="dtpl-k">画幅</span><span>{{ svTplDetail.aspect_ratio }}</span></div>
            <div class="dtpl-row dtpl-row-top">
              <span class="dtpl-k">短片梗概</span>
              <span class="dtpl-pre">{{ svTplDetail.prompt_text || '暂无' }}</span>
            </div>
          </div>
        </div>
      </div>
      <template #footer>
        <el-button @click="showSvTplDetail = false">关闭</el-button>
        <el-button type="primary" @click="applySvTemplate(svTplDetail)">制作同款</el-button>
      </template>
    </el-dialog>

    <!-- 新建创意短片（单集成片） -->
    <el-dialog
      v-model="showShortNewDialog"
      title="新建创意短片"
      width="520px"
      :close-on-click-modal="false"
      @closed="resetShortNewForm"
    >
      <el-form :model="shortNewForm" label-width="80px" label-position="top">
        <el-form-item label="标题" required>
          <el-input v-model="shortNewForm.title" placeholder="例如：小吃街探店 45 秒" maxlength="100" show-word-limit />
        </el-form-item>
        <el-form-item label="短片梗概">
          <el-input
            v-model="shortNewForm.description"
            type="textarea"
            :rows="3"
            placeholder="一句话说明这条短片要拍什么：钩子、场景、卖点、CTA（选填，制作页可再细化）"
          />
        </el-form-item>
        <el-form-item label="内容类型">
          <el-select v-model="shortNewForm.style_preset" style="width: 100%">
            <el-option v-for="k in shortVideoKinds" :key="k.value" :label="k.label + '（' + k.desc + '）'" :value="k.value" />
          </el-select>
        </el-form-item>
        <el-form-item label="视觉风格">
          <el-select v-model="shortNewForm.visual_style" style="width: 100%">
            <el-option-group v-for="g in generationStyleOptions" :key="g.label" :label="g.label">
              <el-option v-for="o in g.options" :key="o.value" :label="o.label" :value="o.value" />
            </el-option-group>
          </el-select>
          <p style="margin: 4px 0 0; font-size: 12px; color: #71717a;">真人实拍选「写实」，卡通选「动漫/卡通」分组，决定全片画面一致性</p>
        </el-form-item>
        <el-form-item label="目标时长">
          <el-select v-model="shortNewForm.target_duration" style="width: 100%">
            <el-option label="15 秒" :value="15" />
            <el-option label="30 秒" :value="30" />
            <el-option label="45 秒" :value="45" />
            <el-option label="60 秒" :value="60" />
            <el-option label="90 秒" :value="90" />
          </el-select>
        </el-form-item>
        <p style="margin: 0; font-size: 12px; color: #71717a;">创意短片固定竖屏 9:16，一个项目可制作多条成片，创建后进入制作页</p>
      </el-form>
      <template #footer>
        <el-button @click="showShortNewDialog = false">取消</el-button>
        <el-button type="primary" :loading="shortNewSaving" :disabled="!shortNewForm.title?.trim()" @click="submitShortNew">
          创建并进入
        </el-button>
      </template>
    </el-dialog>

    <!-- 模板详情弹窗：左媒体预览 + 右提示词/参数 -->
    <el-dialog v-model="tplDetailOpen" title="制作同款" width="960px" top="6vh" class="tpld-dialog">
      <div class="tpld-body" v-if="tplDetail.t">
        <div class="tpld-media">
          <video
            v-if="tplDetail.isVideo && tplDetail.url"
            :src="tplDetail.url"
            controls
            preload="metadata"
            class="tpld-video"
          ></video>
          <el-image
            v-else-if="tplDetail.url"
            :src="tplDetail.url"
            :preview-src-list="tplDetail.gallery"
            :initial-index="0"
            fit="contain"
            class="tpld-img"
          />
          <div v-else class="tpld-empty">暂无展示素材</div>
        </div>
        <div class="tpld-side">
          <h2 class="tpld-title">{{ tplDetail.t.title }}</h2>
          <div class="tpld-prompt">{{ tplDetail.t.prompt_text || '（无提示词）' }}</div>
          <div class="tpld-foot">
            <div class="tpld-params">
              自动 · {{ tplDetail.t.aspect_ratio || (tplDetail.isVideo ? '16:9' : '1:1') }}
              <template v-if="tplDetail.isVideo"> · {{ tplDetail.t.duration || 5 }}秒</template>
            </div>
            <el-button type="primary" round class="tpld-make" @click="applyTemplate(tplDetail.t)">制作同款</el-button>
          </div>
        </div>
      </div>
    </el-dialog>

    <!-- 白模工作台整页嵌入层（fixed 定位覆盖右侧内容区，不依赖布局链；顶部从平台顶栏下缘开始，避免遮挡两侧功能条） -->
    <div
      v-if="mainView === 'v2b'"
      :style="{ position: 'fixed', top: v2bTop + 'px', left: '216px', right: '0', bottom: '0', zIndex: 90, background: '#fff' }"
    >
      <iframe
        v-if="v2bFrameSrc"
        :src="v2bFrameSrc"
        title="白模工作台"
        referrerpolicy="no-referrer"
        style="width: 100%; height: 100%; border: none; background: #fff; display: block;"
        @load="onV2bFrameLoad"
      ></iframe>
      <div
        v-if="!v2bFrameLoaded || v2bFrameError"
        style="position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; background: #f8fafc; color: #64748b; font-size: 14px; z-index: 10; padding: 20px; text-align: center;"
      >
        <template v-if="v2bFrameError">
          <div style="color: #dc2626; font-weight: 600;">白模工作台页面内部报错：</div>
          <div style="max-width: 90%; word-break: break-all; font-family: monospace; font-size: 12px; color: #334155; background: #f1f5f9; padding: 10px; border-radius: 8px;">{{ v2bFrameError }}</div>
          <div style="font-size: 12px;">把上面的错误信息发给开发即可定位</div>
        </template>
        <template v-else>
          白模工作台加载中…
          <div v-if="v2bLastReq" style="font-family: monospace; font-size: 12px; color: #475569;">最近请求：{{ v2bLastReq }}</div>
        </template>
      </div>
    </div>

    <!-- 素材详情弹窗 -->
    <el-dialog v-model="showResDetail" :title="resDetail?.name || '素材详情'" width="760px" class="resd-dialog">
      <div v-if="resDetail" class="resd-body">
        <div
          class="resd-cover"
          @click="resDetail.image_url || resDetail.local_path ? openImagePreview(assetImageUrl(resDetail)) : null"
        >
          <img v-if="resDetail.image_url || resDetail.local_path" :src="assetImageUrl(resDetail)" alt="" />
          <div v-else class="rcard-fallback" style="height: 100%;"><el-icon><PictureFilled /></el-icon></div>
        </div>
        <div class="resd-info">
          <h3 class="resd-name">{{ resItemName(resDetail) }}</h3>
          <div class="resd-rows">
            <div v-if="resDetail.category" class="resd-row">
              <span class="resd-k">分类</span><span>{{ resDetail.category }}</span>
            </div>
            <div v-if="resDetail.tags" class="resd-row">
              <span class="resd-k">标签</span>
              <span class="resd-tags">
                <span v-for="tg in resDetailTagList" :key="tg" class="resd-tag">{{ tg }}</span>
              </span>
            </div>
            <div class="resd-row resd-row-top">
              <span class="resd-k">描述</span>
              <span class="resd-desc-full">{{ resItemDesc(resDetail) }}</span>
            </div>
            <div v-if="resDetail.created_at" class="resd-row">
              <span class="resd-k">创建时间</span><span>{{ formatDate(resDetail.created_at) }}</span>
            </div>
          </div>
        </div>
      </div>
      <template #footer>
        <el-button type="danger" plain style="float: left;" @click="onResDetailDelete">删除</el-button>
        <el-button @click="showResDetail = false">关闭</el-button>
        <el-button type="primary" @click="onResDetailEdit">编辑</el-button>
      </template>
    </el-dialog>

    <!-- 白模工作台会话重建弹窗 -->
    <el-dialog v-model="v2bLoginDialog" title="登录白模工作台" width="380px">
      <p class="v2b-login-hint">
        认证中心会话已过期，输入账号密码重新建立（12 小时内免登录，不影响当前平台登录状态）
      </p>
      <el-form label-width="80px" @submit.prevent>
        <el-form-item label="账号">
          <el-input v-model="v2bLoginForm.username" placeholder="认证中心账号" />
        </el-form-item>
        <el-form-item label="密码">
          <el-input
            v-model="v2bLoginForm.password"
            type="password"
            show-password
            placeholder="认证中心密码"
            @keydown.enter="onV2bLogin"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="v2bLoginDialog = false">取消</el-button>
        <el-button type="primary" :loading="v2bLoginBusy" @click="onV2bLogin">登录并打开</el-button>
      </template>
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
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { toastError } from '@/utils/error'
import { Edit, Delete, Setting, Plus, User, PictureFilled, Box, Sunny, Moon, Download, Upload, QuestionFilled, FolderOpened, MagicStick, Files, Film, HomeFilled, VideoPlay, Loading, Mic, Monitor, Search, ArrowUp } from '@element-plus/icons-vue'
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
import { videosAPI } from '@/api/videos'
import { mediaCheckAPI } from '@/api/mediaCheck'
import { templateAPI } from '@/api/template'
import { shortVideoKinds, SHORT_VIDEO_DEFAULT_ASPECT, getShortVideoKind } from '@/constants/shortVideoPresets'
import { resolveVideoCaps, pickSupported, resolutionForApi } from '@/constants/videoModelCaps'
import { generationStyleOptions } from '@/constants/styleOptions'
import { authAPI } from '@/api/auth'
import { getUser, clearAuth, getToken } from '@/utils/auth'
import { getStyleLabel } from '@/constants/styleOptions'

const router = useRouter()
const route = useRoute()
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
  } catch (e) { toastError(e, '上传失败') }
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
  } catch (e) { toastError(e, '生成失败') }
  finally { form.imgGenerating = false }
}

const loading = ref(false)
const dramas = ref([])
const total = ref(0)

const showAiConfigDialog = ref(false)
const vendorLockEnabled = ref(false)
const user = ref(getUser())

// ===== 片库检查（我的视频 / 资源）：只出报告，不删除 =====
const checkingLibrary = ref(false)
const libraryCheckMap = ref({}) // id → { verdict, width, height, longSide, is4k, subtitleStreams, reasons }
function checkBadgeText(r) {
  if (!r) return ''
  if (r.verdict === 'fail') return r.longSide ? `${r.width}×${r.height}` : '无法解析'
  if (r.verdict === 'pass') return '4K'
  return r.is4k ? '4K·待确认字幕' : '待确认'
}
async function runLibraryCheck() {
  if (checkingLibrary.value) return
  checkingLibrary.value = true
  try {
    // 我的视频来自 video_generations
    const res = await mediaCheckAPI.check({ source: 'videos', limit: 100 })
    const map = {}
    for (const it of res?.items || []) map[it.id] = it
    libraryCheckMap.value = map
    const s = res?.summary || {}
    ElMessage.success(`检查完成：${s.total || 0} 条，分辨率不合格 ${s.fail || 0} 条，待人工确认 ${s.manual || 0} 条`)
  } catch (e) {
    toastError(e, '片库检查失败')
  } finally {
    checkingLibrary.value = false
  }
}

async function onLogout() {
  // 先同步注销认证中心会话（白模工作台一并登出），失败也不阻塞本地退出
  try {
    await authAPI.logout()
  } catch (_) {}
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

// ===== 我的视频（项目页：首页视频创作的生成记录） =====
const myVideos = ref([])
const myVideosLoading = ref(false)
const previewVideoUrl = ref('')
const showVideoPreview = ref(false)
function videoMediaUrl(v) {
  if (!v) return ''
  const lp = v.local_path && String(v.local_path).trim()
  if (lp) return '/static/' + lp.replace(/^\//, '')
  return v.video_url || ''
}
function openVideoPreview(v) {
  const url = videoMediaUrl(v)
  if (!url) return
  previewVideoUrl.value = url
  showVideoPreview.value = true
}
function isGenerating(item) {
  return !!item && (item.status === 'pending' || item.status === 'processing')
}
/** 我的图片：生成中/失败给出提示，完成后预览 */
function onMyImageClick(img) {
  if (isGenerating(img)) { ElMessage.info('图片正在生成中，请稍候（列表每 5 秒自动刷新）'); return }
  if (img.status === 'failed') { ElMessage.error(img.error_msg || '这张图片生成失败'); return }
  const url = assetImageUrl(img)
  if (url) openImagePreview(url)
}
/** 我的视频：同上 */
function onMyVideoClick(v) {
  if (isGenerating(v)) { ElMessage.info('视频正在生成中，请稍候（列表每 5 秒自动刷新）'); return }
  if (v.status === 'failed') { ElMessage.error(v.error_msg || '这条视频生成失败'); return }
  openVideoPreview(v)
}
/** 有生成中的记录时，每 5 秒刷新一次「我的图片/我的视频」 */
let myMediaTimer = null
function scheduleMyMediaRefresh() {
  if (myMediaTimer) { clearInterval(myMediaTimer); myMediaTimer = null }
  if (mainView.value !== 'projects') return
  const any = [...myImages.value, ...myVideos.value].some(isGenerating)
  if (!any) return
  myMediaTimer = setInterval(() => {
    loadMyImages(true)
    loadMyVideos(true)
  }, 5000)
}
async function loadMyVideos(silent = false) {
  if (!silent) myVideosLoading.value = true
  try {
    // 只取首页「视频创作」的产物（不含短剧/创意短片的分镜视频）
    const res = await videosAPI.list({ page: 1, page_size: 24, home_only: 1 })
    myVideos.value = res?.items ?? []
  } catch { if (!silent) myVideos.value = [] } finally {
    if (!silent) myVideosLoading.value = false
    scheduleMyMediaRefresh()
  }
}

// ===== 我的图片（项目页：用户生成的图片列表） =====
const myImages = ref([])
const myImagesLoading = ref(false)
async function loadMyImages(silent = false) {
  if (!silent) myImagesLoading.value = true
  try {
    // 只取首页「图片创作」的产物（不含分镜图、首尾帧、短剧/短片素材）
    const res = await imagesAPI.list({ page: 1, page_size: 24, home_only: 1 })
    myImages.value = res?.items ?? []
  } catch { if (!silent) myImages.value = [] } finally {
    if (!silent) myImagesLoading.value = false
    scheduleMyMediaRefresh()
  }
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
    loadResList()
  } catch (e) { toastError(e, '保存失败') } finally { editCharLibrarySaving.value = false }
}
async function onDeleteCharLibrary(item) {
  try { await ElMessageBox.confirm(`确定删除公共角色「${(item.name || '未命名').slice(0, 20)}」吗？`, '删除确认', { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' }) } catch { return }
  try { await characterLibraryAPI.delete(item.id); ElMessage.success('已删除'); loadCharLibraryList() } catch (e) { toastError(e, '删除失败') }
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

// ===== 资源中心（角色/场景/道具标签页浏览） =====
const resTab = ref('character')
const resList = ref([])
const resLoading = ref(false)
const resPage = ref(1)
const resPageSize = ref(12)
const resTotal = ref(0)
const resKeyword = ref('')
const showResDetail = ref(false)
const resDetail = ref(null)
const resTabLabel = computed(() => ({ character: '角色', scene: '场景', prop: '道具' }[resTab.value] || '素材'))
const resDetailTagList = computed(() =>
  String(resDetail.value?.tags || '').split(/[,，、\s]+/).filter(Boolean)
)
const resApiByTab = { character: characterLibraryAPI, scene: sceneLibraryAPI, prop: propLibraryAPI }
function switchResTab(t) {
  if (resTab.value === t) return
  resTab.value = t
  resPage.value = 1
  loadResList()
}
async function loadResList() {
  resLoading.value = true
  try {
    const res = await resApiByTab[resTab.value].list({
      page: resPage.value,
      page_size: resPageSize.value,
      keyword: resKeyword.value || undefined,
      global: 1,
    })
    resList.value = res?.items ?? []
    const p = res?.pagination ?? {}
    resTotal.value = p.total ?? 0
    if (p.page != null) resPage.value = p.page
    if (p.page_size != null) resPageSize.value = p.page_size
  } catch { resList.value = [] } finally { resLoading.value = false }
}
function doResSearch() {
  resPage.value = 1
  loadResList()
}
function openResDetail(item) {
  resDetail.value = item
  showResDetail.value = true
}
function onResDetailEdit() {
  const it = resDetail.value
  if (!it) return
  showResDetail.value = false
  if (resTab.value === 'character') openEditCharLibrary(it)
  else if (resTab.value === 'scene') openEditSceneLibrary(it)
  else openEditPropLibrary(it)
}
/**
 * 「我的资源」条目名称/描述：场景表没有 name 字段（用 location），角色/道具有 name。
 * 统一在这里兜底，避免出现「未命名」。
 */
function resItemName(item) {
  if (!item) return '未命名'
  if (resTab.value === 'scene') {
    return String(item.location || '').trim() || String(item.name || '').trim() || String(item.time || '').trim() || `场景 ${item.id}`
  }
  return String(item.name || '').trim() || String(item.title || '').trim() || `${resTabLabel.value} ${item.id}`
}
function resItemDesc(item) {
  if (!item) return '暂无描述'
  if (resTab.value === 'scene') {
    return String(item.description || '').trim() || String(item.prompt || '').trim() || '暂无描述'
  }
  return String(item.description || '').trim() || '暂无描述'
}

async function onResDetailDelete() {
  const it = resDetail.value
  if (!it) return
  try {
    await ElMessageBox.confirm(
      `确定删除${resTabLabel.value}「${resItemName(it)}」吗？删除后不可恢复`,
      '删除确认',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' }
    )
  } catch { return }
  try {
    // 三个库 API 的方法名是 delete（不是 remove）
    await resApiByTab[resTab.value].delete(it.id)
    ElMessage.success('已删除')
    showResDetail.value = false
    loadResList()
  } catch (e) { toastError(e, '删除失败') }
}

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
    loadResList()
  } catch (e) { toastError(e, '保存失败') } finally { editSceneLibrarySaving.value = false }
}
async function onDeleteSceneLibrary(item) {
  const name = (item.location || item.time || '未命名').slice(0, 20)
  try { await ElMessageBox.confirm(`确定删除公共场景「${name}」吗？`, '删除确认', { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' }) } catch { return }
  try { await sceneLibraryAPI.delete(item.id); ElMessage.success('已删除'); loadSceneLibraryList() } catch (e) { toastError(e, '删除失败') }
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
    loadResList()
  } catch (e) { toastError(e, '保存失败') } finally { editPropLibrarySaving.value = false }
}
async function onDeletePropLibrary(item) {
  try { await ElMessageBox.confirm(`确定删除公共道具「${(item.name || '未命名').slice(0, 20)}」吗？`, '删除确认', { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' }) } catch { return }
  try { await propLibraryAPI.delete(item.id); ElMessage.success('已删除'); loadPropLibraryList() } catch (e) { toastError(e, '删除失败') }
}

const showNewDialog = ref(false)
const newForm = ref({
  kind: 'drama',
  title: '',
  description: '',
  aspect_ratio: '16:9',
  style: 'realistic',
})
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
  newForm.value = {
    kind: 'drama',
    title: '',
    description: '',
    aspect_ratio: '16:9',
    style: 'realistic',
  }
}

async function submitNew() {
  const title = newForm.value.title?.trim()
  if (!title) return
  newSaving.value = true
  try {
    const drama = await dramaAPI.create({
      title,
      description: newForm.value.description?.trim() || undefined,
      kind: 'drama',
      style: newForm.value.style || 'realistic',
      metadata: { aspect_ratio: newForm.value.aspect_ratio || '16:9' },
    })
    showNewDialog.value = false
    ElMessage.success('项目已创建')
    loadList()
    router.push('/film/' + drama.id)
  } catch (e) {
    toastError(e, '创建失败')
  } finally {
    newSaving.value = false
  }
}

// ===== 创意短片：菜单下的「快速开始」新建（kind=short_video，单集成片） =====
const showShortNewDialog = ref(false)
const shortNewSaving = ref(false)
const shortNewForm = ref({
  title: '',
  description: '',
  style_preset: 'shop_visit',
  visual_style: 'realistic',
  target_duration: 45,
})
const shortVideoDramas = computed(() => dramas.value.filter((d) => d.kind === 'short_video'))
const dramaOnlyProjects = computed(() => dramas.value.filter((d) => d.kind !== 'short_video'))

// ===== 工作台行业模板（短剧 / 创意短片） =====
const dramaTemplates = computed(() => templates.value.filter((t) => t.type === 'drama'))
const dramaTplFilter = ref('featured')
const showAllDramaTemplates = ref(false)
const dramaTplCats = computed(() => [...new Set(dramaTemplates.value.map((t) => t.category).filter(Boolean))])
const filteredDramaTemplates = computed(() => {
  if (dramaTplFilter.value === 'featured') return dramaTemplates.value.filter((t) => Number(t.sort_order) > 0)
  if (dramaTplFilter.value === 'all') return dramaTemplates.value
  return dramaTemplates.value.filter((t) => t.category === dramaTplFilter.value)
})
const visibleDramaTemplates = computed(() =>
  showAllDramaTemplates.value ? filteredDramaTemplates.value : filteredDramaTemplates.value.slice(0, 8)
)

const shortVideoTemplates = computed(() => templates.value.filter((t) => t.type === 'short_video'))
const svTplFilter = ref('featured')
const showAllSvTemplates = ref(false)
const svTplCats = computed(() => [...new Set(shortVideoTemplates.value.map((t) => t.category).filter(Boolean))])
const filteredSvTemplates = computed(() => {
  if (svTplFilter.value === 'featured') return shortVideoTemplates.value.filter((t) => Number(t.sort_order) > 0)
  if (svTplFilter.value === 'all') return shortVideoTemplates.value
  return shortVideoTemplates.value.filter((t) => t.category === svTplFilter.value)
})
const visibleSvTemplates = computed(() =>
  showAllSvTemplates.value ? filteredSvTemplates.value : filteredSvTemplates.value.slice(0, 8)
)
function svKindLabel(v) {
  const k = getShortVideoKind(v)
  return k ? k.label : (v || '短片')
}

/** 模板媒体：display → 效果产物 → 选集 */
function tplMediaVideo(t) {
  if (!t) return ''
  if (t.display_video) return t.display_video
  if (Array.isArray(t.effect_videos) && t.effect_videos.length) return t.effect_videos[0]
  const ep = (t.episodes || []).find((e) => e && e.video_url)
  return ep ? ep.video_url : ''
}
function tplMediaImage(t) {
  if (!t) return ''
  if (t.display_image) return t.display_image
  if (Array.isArray(t.effect_images) && t.effect_images.length) return t.effect_images[0]
  const ep = (t.episodes || []).find((e) => e && e.cover_url)
  return ep ? ep.cover_url : ''
}
function fmtDuration(sec) {
  const s = Math.max(0, Number(sec) || 0)
  const m = Math.floor(s / 60)
  const r = s % 60
  return m + ':' + (r < 10 ? '0' + r : String(r))
}

// 详情弹窗
const showDramaTplDetail = ref(false)
const dramaTplDetail = ref(null)
// 当前播放的选集索引（默认第一集）
const dramaTplSelectedEp = ref(0)
/** 左侧播放器的媒体：优先当前选中集的视频，其次模板主视频，最后封面图兜底由模板判断 */
const dramaTplEpisodeMedia = computed(() => {
  const t = dramaTplDetail.value
  if (!t) return ''
  const ep = (t.episodes || [])[dramaTplSelectedEp.value]
  if (ep && ep.video_url) return ep.video_url
  return tplMediaVideo(t)
})
function selectDramaTplEpisode(i) {
  const eps = dramaTplDetail.value?.episodes || []
  if (i < 0 || i >= eps.length) return
  dramaTplSelectedEp.value = i
}
function openDramaTplDetail(t) {
  dramaTplDetail.value = t
  // 默认选中第一集（有选集时）
  dramaTplSelectedEp.value = (t?.episodes || []).length ? 0 : 0
  showDramaTplDetail.value = true
}
const showSvTplDetail = ref(false)
const svTplDetail = ref(null)
function openSvTplDetail(t) {
  svTplDetail.value = t
  showSvTplDetail.value = true
}

/** 短剧模板制作同款：按模板创建项目（基本信息预填），进入制作页 */
/** 短剧模板制作同款：创建项目 + 按模板分集写入集数与剧本，直接进制作页 */
async function applyDramaTemplate(t) {
  if (!t) return
  const tplEps = Array.isArray(t.episodes) ? t.episodes : []
  try {
    const drama = await dramaAPI.create({
      title: t.title || '短剧模板项目',
      description: t.intro || t.prompt_text || undefined,
      kind: 'drama',
      genre: t.category || undefined,
      metadata: { aspect_ratio: t.aspect_ratio || '9:16' },
    })
    // 模板自带选集：同步创建分集，并把每集描述写成剧本内容，制作页可直接生成分镜
    let firstEpisodeId = null
    if (tplEps.length) {
      const episodes = tplEps.map((ep, i) => ({
        episode_number: i + 1,
        title: ep.title || `第 ${i + 1} 集`,
        description: ep.desc || '',
        script_content: ep.desc || t.intro || '',
        duration: Number(ep.duration) || 90,
      }))
      try {
        const saved = await dramaAPI.saveEpisodes(drama.id, episodes)
        const list = saved?.episodes || (Array.isArray(saved) ? saved : [])
        firstEpisodeId = list[0]?.id ?? null
      } catch (e) {
        console.warn('[短剧模板] 写入分集失败', e)
        ElMessage.warning('项目已创建，但分集写入失败，可在制作页手动添加')
      }
    }
    ElMessage.success(tplEps.length ? `已按模板创建项目（${tplEps.length} 集）` : '已按模板创建项目')
    showDramaTplDetail.value = false
    loadList()
    router.push('/film/' + drama.id + (firstEpisodeId ? `?episode=${firstEpisodeId}` : ''))
  } catch (e) {
    toastError(e, '创建失败')
  }
}

/** 短片模板制作同款：打开新建短片弹窗并预填 */
function applySvTemplate(t) {
  if (!t) return
  showSvTplDetail.value = false
  shortNewForm.value = {
    title: t.title || '',
    description: t.prompt_text || t.intro || '',
    style_preset: t.category || 'shop_visit',
    visual_style: 'realistic',
    target_duration: Number(t.duration) || 45,
  }
  showShortNewDialog.value = true
}
function openShortNewDialog() {
  showShortNewDialog.value = true
}
function resetShortNewForm() {
  shortNewForm.value = {
    title: '',
    description: '',
    style_preset: 'shop_visit',
    visual_style: 'realistic',
    target_duration: 45,
  }
}
async function submitShortNew() {
  const title = shortNewForm.value.title?.trim()
  if (!title) return
  shortNewSaving.value = true
  try {
    const drama = await dramaAPI.create({
      title,
      description: shortNewForm.value.description?.trim() || undefined,
      kind: 'short_video',
      style_preset: shortNewForm.value.style_preset,
      visual_style: shortNewForm.value.visual_style,
      target_duration: Number(shortNewForm.value.target_duration),
      metadata: { aspect_ratio: SHORT_VIDEO_DEFAULT_ASPECT },
    })
    showShortNewDialog.value = false
    ElMessage.success('创意短片已创建')
    loadList()
    router.push('/film/' + drama.id)
  } catch (e) {
    toastError(e, '创建失败')
  } finally {
    shortNewSaving.value = false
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
    toastError(e, '保存失败')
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
    toastError(e, '导出失败')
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
    toastError(e, '删除失败')
  }
}

// ===== 短片项目（首页创作入口：文本 + 参考图 → 生成视频） =====
const heroPrompt = ref('')
const heroFiles = ref([])
const heroFilePreviews = ref([])
const heroVideoFiles = ref([])
const heroVideoPreviews = ref([])
const heroAudioFiles = ref([])
const heroAudioNames = ref([])
const heroRefVideos = ref([])
const heroRefAudios = ref([])
const heroDuration = ref(5)
const heroRatio = ref('16:9')
const creatingShortFilm = ref(false)
const mainView = ref('home')
const shortFilms = ref([])
const shortFilmsLoading = ref(false)
const sideNav = [
  { key: 'home', label: '首页', icon: HomeFilled },
  { key: 'shorts', label: '创意短片', icon: Film },
  { key: 'dramas', label: '短剧工作台', icon: VideoPlay },
  { key: 'v2b', label: '白模工作台', icon: Monitor },
  { key: 'resources', label: '我的资源', icon: Files },
  { key: 'projects', label: '我的项目', icon: FolderOpened },
]
const viewTitle = computed(() => ({ home: '首页', shorts: '创意短片', dramas: '短剧工作台', v2b: '白模工作台', resources: '我的资源', projects: '我的项目' }[mainView.value] || '首页'))
// ===== 白模工作台（hai-v2b 认证中心，同源代理整页嵌入内容区） =====
const v2bFrameSrc = ref('')
const v2bFrameLoaded = ref(false)
const v2bFrameError = ref('')
const v2bLastReq = ref('')
const v2bTop = ref(0)
const v2bLoginDialog = ref(false)
const v2bLoginBusy = ref(false)
const v2bLoginForm = ref({
  org_code: getUser()?.org_code || '',
  username: getUser()?.username || '',
  password: '',
})
function setV2bCookie() {
  const tk = getToken()
  // iframe 子资源（script/css）无法带 Authorization/查询参数，登录态经 lmd_token Cookie 传递
  // （Cookie 按 host 共享、不分端口，独立端口代理 :5678 同样可用）
  document.cookie = 'lmd_token=' + encodeURIComponent(tk)
  return tk
}
let v2bEmbedBase = ''
// 白模会话剩余有效期监测（秒）：≤0 已过期；≤ 300 视为临期
const v2bSessionExpiresIn = ref(0)
let v2bSessionTimer = null
const V2B_SESSION_WARN_SEC = 300

function stopV2bSessionWatch() {
  if (v2bSessionTimer) {
    clearInterval(v2bSessionTimer)
    v2bSessionTimer = null
  }
}

/** 每一分钟检查一次白模会话；过期/临期时提示并弹窗重新登录（不在 iframe 里手动登录，避免作废平台注入的会话） */
function startV2bSessionWatch() {
  stopV2bSessionWatch()
  v2bSessionTimer = setInterval(async () => {
    if (mainView.value !== 'v2b') return
    let left = 0
    try {
      const st = await authAPI.v2bSessionStatus()
      left = Number(st?.expires_in) || 0
    } catch (_) {
      return
    }
    v2bSessionExpiresIn.value = left
    if (left <= 0) {
      stopV2bSessionWatch()
      ElMessage.warning('白模会话已过期，请重新登录')
      v2bLoginForm.value.password = ''
      v2bNeedReloadAfterLogin.value = true
      v2bLoginDialog.value = true
    } else if (left <= V2B_SESSION_WARN_SEC) {
      ElMessage.warning(`白模会话将在 ${Math.max(1, Math.round(left / 60))} 分钟后过期`)
    }
  }, 60000)
}

const v2bNeedReloadAfterLogin = ref(false)

async function switchView(key) {
  if (key === 'v2b') {
    setV2bCookie()
    // 嵌入层顶边 = 平台顶栏的下缘（不遮挡顶栏功能，也不遮 v2b 自己的顶栏）
    const tb = document.querySelector('.topbar')
    v2bTop.value = tb ? Math.ceil(tb.getBoundingClientRect().bottom) : 0
    let ready = false
    let left = 0
    try {
      const st = await authAPI.v2bSessionStatus()
      ready = !!st?.ready
      left = Number(st?.expires_in) || 0
    } catch (_) {}
    v2bSessionExpiresIn.value = left
    if (!ready) {
      // 无认证中心会话：弹窗输入账号密码，静默重建会话（不改平台登录态）
      v2bLoginForm.value.password = ''
      v2bNeedReloadAfterLogin.value = true
      v2bLoginDialog.value = true
      return
    }
    if (left > 0 && left <= V2B_SESSION_WARN_SEC) {
      ElMessage.warning(`白模会话将在 ${Math.max(1, Math.round(left / 60))} 分钟后过期，可稍后重新登录`)
    }
    let embedReady = true
    let embedMode = 'proxy'
    try {
      const info = await authAPI.v2bEmbedUrl()
      if (info?.url) v2bEmbedBase = info.url
      if (info && info.ready === false) embedReady = false
      if (info?.mode) embedMode = info.mode
    } catch (_) {}
    const base = v2bEmbedBase || (location.protocol + '//' + location.hostname + ':5678')
    // 同域直连（mode=direct，如 https://v2b.imar.xin）无需端口探测；代理模式才校验就绪
    if (!embedReady && embedMode !== 'direct') {
      ElMessage.error('白模工作台代理未就绪（端口 ' + (base.split(':').pop() || '5678') + '），请稍后重试或重启后端服务')
      return
    }
    // 同站（同一个父域，如 drama.imar.xin ↔ v2b.imar.xin）时 Cookie 可共享，
    // 直接沿用 iframe；真正跨站时才降级为新标签页，避免 iframe 里永远未登录。
    try {
      const u = new URL(base)
      const siteOf = (h) => {
        const parts = String(h || '').toLowerCase().split('.').filter(Boolean)
        if (/^\d+(\.\d+){3}$/.test(parts.join('.'))) return parts.join('.')
        return parts.slice(-2).join('.')
      }
      if (siteOf(u.hostname) !== siteOf(location.hostname)) {
        window.open(u.origin + '/', '_blank', 'noopener')
        ElMessage.info('白模工作台与当前站点不同域，已在新标签页打开')
        return
      }
    } catch (_) {}
    // 时间戳防缓存：同一 URL 可能命中浏览器磁盘缓存的旧响应，必须每次绕过
    v2bFrameSrc.value = base + '/?t=' + Date.now()
    v2bFrameLoaded.value = false
    v2bFrameError.value = ''
    mainView.value = 'v2b'
    startV2bSessionWatch()
    return
  }
  mainView.value = key
  if (key === 'home' || key === 'shorts' || key === 'projects') loadShortFilms(true)
  if (key === 'projects') { loadMyImages(); loadMyVideos() }
  if (key === 'resources') loadResList()
}
function onV2bFrameLoad() {
  console.log('[白模工作台] iframe 加载完成:', v2bFrameSrc.value)
  v2bFrameLoaded.value = true
}
/** 接收代理注入补丁转发的 iframe 内部错误与请求流转（诊断嵌入白屏） */
function onV2bFrameMessage(e) {
  if (e.data && e.data.__v2bErr) {
    v2bFrameError.value = e.data.__v2bErr
    console.warn('[白模工作台][iframe 内部错误]', e.data.__v2bErr)
  } else if (e.data && e.data.__v2bReq) {
    console.warn('[白模工作台][iframe 请求]', e.data.__v2bReq)
    v2bLastReq.value = e.data.__v2bReq
  }
}
onMounted(() => window.addEventListener('message', onV2bFrameMessage))
function openV2bInNewTab() {
  if (v2bFrameSrc.value) window.open(v2bFrameSrc.value, '_blank', 'noopener')
}
async function onV2bLogin() {
  if (v2bLoginBusy.value) return
  if (!v2bLoginForm.value.username.trim() || !v2bLoginForm.value.password) {
    ElMessage.warning('请填写账号和密码')
    return
  }
  v2bLoginBusy.value = true
  try {
    // 统一登录后企业编码由认证中心按组织判定，无需前端传
    await authAPI.v2bLogin({
      username: v2bLoginForm.value.username.trim(),
      password: v2bLoginForm.value.password,
    })
    v2bLoginDialog.value = false
    // 若已经在白模页（会话过期后再登录）：直接重载 iframe，让新 Cookie 生效，不必重新走 switchView
    if (mainView.value === 'v2b' && v2bFrameSrc.value) {
      const base = v2bFrameSrc.value.replace(/[?&]t=\d+$/, '').replace(/\/*$/, '')
      v2bFrameSrc.value = base + '/?t=' + Date.now()
      v2bFrameLoaded.value = false
      v2bFrameError.value = ''
      startV2bSessionWatch()
    } else {
      await switchView('v2b')
    }
    ElMessage.success('白模工作台已就绪')
  } catch (_) {
    /* 拦截器已提示 */
  } finally {
    v2bLoginBusy.value = false
  }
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
// 生成分辨率：只给 2K/4K 两档，内部按「目标总像素 + 当前画幅」换算成 WxH，
// 宽高各自向下取整到 32 的倍数（HAI 的 VAE 下采样要求）
const heroImageResolution = ref('2K')
const RESOLUTION_TARGET_PX = { '2K': 4000000, '4K': 8294400 }
function computeImageSize(ratio, quality) {
  const targetPx = RESOLUTION_TARGET_PX[quality] || RESOLUTION_TARGET_PX['2K']
  const [rw, rh] = String(ratio || '1:1').split(':').map(Number)
  if (!rw || !rh) return ''
  const r = rw / rh
  const h = Math.sqrt(targetPx / r)
  const w = h * r
  const snap = (v) => Math.max(32, Math.floor(v / 32) * 32)
  return snap(w) + 'x' + snap(h)
}
const heroRefUrls = ref([])
const imageGenBusy = ref(false)
const showImageGenDialog = ref(false)
const imageGen = ref(null)

const heroBusy = computed(() => (heroMode.value === 'image' ? imageGenBusy.value : creatingShortFilm.value))

// ===== 推荐模板 =====
const templates = ref([])
const templatesLoading = ref(false)
const templateFilter = ref('featured')
const showAllTemplates = ref(false)
const templateCats = computed(() => {
  const t = heroMode.value === 'image' ? 'image' : 'video'
  return [...new Set(templates.value.filter((x) => x.type === t).map((x) => x.category).filter(Boolean))]
})
const filteredTemplates = computed(() => {
  const t = heroMode.value === 'image' ? 'image' : 'video'
  const byType = templates.value.filter((x) => x.type === t)
  if (templateFilter.value === 'featured') return byType.filter((x) => Number(x.sort_order) > 0)
  if (templateFilter.value === 'all') return byType
  return byType.filter((x) => x.category === templateFilter.value)
})
const visibleTemplates = computed(() =>
  showAllTemplates.value ? filteredTemplates.value : filteredTemplates.value.slice(0, 8)
)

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
  heroRefVideos.value = []
  heroRefAudios.value = []
  templateFilter.value = 'featured'
  showAllTemplates.value = false
  clearHeroUploads()
  heroRefNotes.value = ''
  loadTemplates(true)
}

/** 模板详情弹窗（点击卡片打开） */
const tplDetailOpen = ref(false)
const tplDetailT = ref(null)
const tplDetail = computed(() => {
  const t = tplDetailT.value
  if (!t) return { open: false, t: null, isVideo: false, url: '', gallery: [] }
  const isVideo = t.type === 'video'
  const effects = isVideo ? (t.effect_videos || []) : (t.effect_images || [])
  let url = effects[0] || ''
  if (!url) url = isVideo ? (t.display_video || '') : (t.display_image || '')
  const gallery = isVideo ? [] : (effects.length ? effects : (t.display_image ? [t.display_image] : []))
  return { open: tplDetailOpen.value, t, isVideo, url, gallery }
})
function openTemplateDialog(t) {
  tplDetailT.value = t
  tplDetailOpen.value = true
}

/** 制作同款：把模板提示词（文本 + 图片等）与参数填充到输入框 */
function applyTemplate(t) {
  heroMode.value = t.type
  heroPrompt.value = t.prompt_text || ''
  heroRefUrls.value = Array.isArray(t.prompt_images) ? t.prompt_images.filter(Boolean) : []
  heroRefVideos.value = t.type === 'video' ? (t.prompt_videos || []).filter(Boolean) : []
  heroRefAudios.value = t.type === 'video' ? (t.prompt_audios || []).filter(Boolean) : []
  clearHeroUploads()
  if (t.type === 'video') {
    heroDuration.value = Number(t.duration) || 5
    heroRatio.value = t.aspect_ratio || '16:9'
  } else {
    heroImageRatio.value = t.aspect_ratio || '1:1'
  }
  tplDetailOpen.value = false
  syncHeroRefNotes()
  ElMessage.success('已填充模板提示词，可继续编辑后生成')
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

/** 模板封面 = 效果配置（图片模板取第一张效果图；视频模板取第一个效果视频，悬停自动播放），旧数据回退展示图 */
function tplCover(t) {
  if (t.type === 'image') {
    const arr = t.effect_images || []
    if (arr.length) return { url: arr[0], video: false }
    return { url: t.display_image || '', video: false }
  }
  const arr = t.effect_videos || []
  if (arr.length) return { url: arr[0], video: true }
  if (t.display_video) return { url: t.display_video, video: true }
  return { url: t.display_image || '', video: false }
}
function tplCoverUrl(t) { return tplCover(t).url }
function tplCoverIsVideo(t) { return tplCover(t).video }

function onHeroSubmit() {
  if (heroMode.value === 'image') onCreateImage()
  else onCreateShortFilm()
}

/** 图片模式生成：提交后提示到「我的项目」查看进度（进度/结果都在我的图片里） */
async function onCreateImage() {
  const prompt = heroPrompt.value.trim()
  if (!prompt) { ElMessage.warning('请先输入创作描述'); return }
  imageGenBusy.value = true
  try {
    const payload = { prompt, drama_id: null, aspect_ratio: heroImageRatio.value }
    // 指定分辨率：2K/4K 内部换算成 WxH，后端优先使用 size（HAI 要求宽高为 32 的倍数）
    const size = computeImageSize(heroImageRatio.value, heroImageResolution.value)
    if (size) payload.size = size
    if (heroImageModel.value) payload.model = heroImageModel.value
    if (heroRefUrls.value.length) payload.reference_images = heroRefUrls.value
    const data = await imagesAPI.create(payload)
    if (!data?.task_id) throw new Error('未返回任务ID')
    ElMessage.success('已提交生成，可在「我的项目 → 我的图片」查看进度')
    if (mainView.value === 'projects') loadMyImages()
  } catch (e) {
    toastError(e, '提交生成失败')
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
  syncHeroRefNotes()
}
function removeHeroFile(i) {
  URL.revokeObjectURL(heroFilePreviews.value[i])
  heroFiles.value.splice(i, 1)
  heroFilePreviews.value.splice(i, 1)
  syncHeroRefNotes()
}
function onHeroVideoChange(file) {
  const raw = file?.raw
  if (!raw) return
  if (!String(raw.type || '').startsWith('video/')) { ElMessage.warning('只能上传视频文件'); return }
  if (heroVideoFiles.value.length >= 3) { ElMessage.warning('参考视频最多 3 个'); return }
  heroVideoFiles.value.push(raw)
  heroVideoPreviews.value.push(URL.createObjectURL(raw))
  syncHeroRefNotes()
}
function removeHeroVideo(i) {
  URL.revokeObjectURL(heroVideoPreviews.value[i])
  heroVideoFiles.value.splice(i, 1)
  heroVideoPreviews.value.splice(i, 1)
}
function onHeroAudioChange(file) {
  const raw = file?.raw
  if (!raw) return
  if (!String(raw.type || '').startsWith('audio/')) { ElMessage.warning('只能上传音频文件'); return }
  if (heroAudioFiles.value.length >= 3) { ElMessage.warning('参考音频最多 3 个'); return }
  heroAudioFiles.value.push(raw)
  heroAudioNames.value.push(raw.name || '音频')
  syncHeroRefNotes()
}
function removeHeroAudio(i) {
  heroAudioFiles.value.splice(i, 1)
  heroAudioNames.value.splice(i, 1)
}
function clearHeroUploads() {
  heroFilePreviews.value.forEach((u) => URL.revokeObjectURL(u))
  heroVideoPreviews.value.forEach((u) => URL.revokeObjectURL(u))
  heroFiles.value = []
  heroFilePreviews.value = []
  heroVideoFiles.value = []
  heroVideoPreviews.value = []
  heroAudioFiles.value = []
  heroAudioNames.value = []
}

// ===== 首页模型选择：读取 AI 配置中的图片 / 视频模型 =====
const heroImageModel = ref('')
const heroVideoModel = ref('')
const heroModelConfigs = ref({ image: [], video: [] })
// 视频生成分辨率（'auto' = 不指定，沿用模型默认）
const heroVideoResolution = ref('auto')

/* 模型能力表来自 constants/videoModelCaps.js（与制作页共用）
   heroVideoEffectiveModel / heroVideoCaps / watch 放在 heroVideoModelGroups 之后定义
   （watch 是 immediate，必须等 groups 就绪，否则触发 TDZ 报错） */
function toConfigList(res) {
  if (Array.isArray(res)) return res
  return res?.items || res?.data || res?.list || []
}
const heroImageModelGroups = computed(() => {
  const out = []
  for (const cfg of heroModelConfigs.value.image || []) {
    const models = Array.isArray(cfg.model) ? cfg.model : (cfg.model ? [cfg.model] : [])
    if (models.length) out.push({ label: cfg.name || cfg.provider || '图片配置', models })
  }
  return out
})
const heroVideoModelGroups = computed(() => {
  const out = []
  for (const cfg of heroModelConfigs.value.video || []) {
    const models = Array.isArray(cfg.model) ? cfg.model : (cfg.model ? [cfg.model] : [])
    if (models.length) out.push({ label: cfg.name || cfg.provider || '视频配置', models })
  }
  return out
})

/** 当前实际生效的视频模型：未显式选择时取第一个可用模型（与后端默认配置一致） */
const heroVideoEffectiveModel = computed(() => {
  if (heroVideoModel.value) return heroVideoModel.value
  for (const g of heroVideoModelGroups.value) {
    if (g.models && g.models.length) return g.models[0]
  }
  return ''
})

/** 当前模型支持的参数集合（分辨率 / 时长 / 画幅） */
const heroVideoCaps = computed(() => resolveVideoCaps(heroVideoEffectiveModel.value))

// 切换模型后校正已选值：不在新模型支持范围内就回退到第一个可选项
watch(
  heroVideoCaps,
  (caps) => {
    if (!caps) return
    if (!caps.resolutions.includes(heroVideoResolution.value)) heroVideoResolution.value = caps.resolutions[0]
    if (!caps.durations.includes(heroDuration.value)) heroDuration.value = caps.durations[0]
    if (!caps.ratios.includes(heroRatio.value)) heroRatio.value = caps.ratios[0]
  },
  { immediate: true }
)
async function loadHeroModels() {
  try {
    const [img, vid] = await Promise.all([
      aiAPI.list('image').catch(() => []),
      aiAPI.list('video').catch(() => []),
    ])
    heroModelConfigs.value = { image: toConfigList(img), video: toConfigList(vid) }
  } catch (_) {
    heroModelConfigs.value = { image: [], video: [] }
  }
}

// ===== 素材指代行：自动按上传顺序列出 <Picture N>/<Video N>/<Audio N>，用户填写每个素材的用途 =====
const heroRefNotes = ref('')
const hasHeroRefMaterials = computed(
  () =>
    heroFiles.value.length + heroRefUrls.value.length + heroVideoFiles.value.length +
    heroRefVideos.value.length + heroAudioFiles.value.length + heroRefAudios.value.length > 0
)
function parseHeroRefNotesDraft() {
  const map = new Map()
  heroRefNotes.value.split('\n').forEach((line) => {
    const m = line.match(/^\s*<(Picture|Video|Audio)\s*(\d+)>\s*[:：]?\s*(.*)$/)
    if (m && m[3].trim()) map.set(m[1].toLowerCase() + m[2], m[3].trim())
  })
  return map
}
/** 重建指代行（尽量保留已填写的用途） */
function syncHeroRefNotes() {
  const saved = parseHeroRefNotesDraft()
  const lines = []
  heroFiles.value.forEach((_, i) => { const k = 'picture' + (i + 1); lines.push(`<Picture ${i + 1}>：` + (saved.get(k) || '')) })
  heroRefUrls.value.forEach((_, i) => { const k = 'picture' + (heroFiles.value.length + i + 1); lines.push(`<Picture ${heroFiles.value.length + i + 1}>：` + (saved.get(k) || '')) })
  heroVideoFiles.value.forEach((_, i) => { const k = 'video' + (i + 1); lines.push(`<Video ${i + 1}>：` + (saved.get(k) || '')) })
  heroRefVideos.value.forEach((_, i) => { const k = 'video' + (heroVideoFiles.value.length + i + 1); lines.push(`<Video ${heroVideoFiles.value.length + i + 1}>：` + (saved.get(k) || '')) })
  heroAudioFiles.value.forEach((_, i) => { const k = 'audio' + (i + 1); lines.push(`<Audio ${i + 1}>：` + (saved.get(k) || '')) })
  heroRefAudios.value.forEach((_, i) => { const k = 'audio' + (heroAudioFiles.value.length + i + 1); lines.push(`<Audio ${heroAudioFiles.value.length + i + 1}>：` + (saved.get(k) || '')) })
  heroRefNotes.value = lines.join('\n')
}
/** 解析指代行 → ref_meta（与后端 ref 数组顺序对齐） */
function parseHeroRefMeta() {
  const totalImages = heroFiles.value.length + heroRefUrls.value.length
  const totalVideos = heroVideoFiles.value.length + heroRefVideos.value.length
  const totalAudios = heroAudioFiles.value.length + heroRefAudios.value.length
  const meta = { images: [], videos: [], audios: [] }
  const ensure = (arr, idx) => { while (arr.length <= idx) arr.push({ note: '' }); return arr }
  heroRefNotes.value.split('\n').forEach((line) => {
    const m = line.match(/^\s*<(Picture|Video|Audio)\s*(\d+)>\s*[:：]?\s*(.+)$/)
    if (!m) return
    const kind = m[1].toLowerCase()
    const idx = Number(m[2]) - 1
    const note = m[3].trim()
    if (!note) return
    if (kind === 'picture' && idx >= 0 && idx < totalImages) { ensure(meta.images, idx); meta.images[idx] = { note } }
    else if (kind === 'video' && idx >= 0 && idx < totalVideos) { ensure(meta.videos, idx); meta.videos[idx] = { note } }
    else if (kind === 'audio' && idx >= 0 && idx < totalAudios) { ensure(meta.audios, idx); meta.audios[idx] = { note } }
  })
  return meta
}
function removeHeroRefVideo(i) { heroRefVideos.value.splice(i, 1); syncHeroRefNotes() }
function removeHeroRefAudio(i) { heroRefAudios.value.splice(i, 1); syncHeroRefNotes() }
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
    // 'auto' / 'adaptive' 表示不指定，避免把非法值传给不同厂商
    if (heroDuration.value !== 'auto') fd.append('duration', String(heroDuration.value))
    if (heroRatio.value && heroRatio.value !== 'adaptive') fd.append('aspect_ratio', heroRatio.value)
    if (heroVideoResolution.value && heroVideoResolution.value !== 'auto') {
      fd.append('resolution', heroVideoResolution.value)
    }
    if (heroVideoModel.value) fd.append('model', heroVideoModel.value)
    if (heroRefUrls.value.length) fd.append('ref_urls', JSON.stringify(heroRefUrls.value))
    if (heroRefVideos.value.length) fd.append('ref_video_urls', JSON.stringify(heroRefVideos.value))
    if (heroRefAudios.value.length) fd.append('ref_audio_urls', JSON.stringify(heroRefAudios.value))
    const refMeta = parseHeroRefMeta()
    if (refMeta.images.some((m) => m.note) || refMeta.videos.some((m) => m.note) || refMeta.audios.some((m) => m.note)) {
      fd.append('ref_meta', JSON.stringify(refMeta))
    }
    for (const f of heroFiles.value) fd.append('files', f)
    for (const f of heroVideoFiles.value) fd.append('videos', f)
    for (const f of heroAudioFiles.value) fd.append('audios', f)
    await shortFilmAPI.create(fd)
    ElMessage.success('已提交生成，可在「我的项目 → 我的视频」查看进度')
    heroPrompt.value = ''
    heroFilePreviews.value.forEach((u) => URL.revokeObjectURL(u))
    heroFiles.value = []
    heroFilePreviews.value = []
    if (mainView.value === 'projects') loadMyVideos()
  } catch (e) {
    toastError(e, '创建失败')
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
  } catch (e) { toastError(e, '删除失败') }
}
function startShortFilmPolling() {
  shortFilmTimer = setInterval(() => {
    if (['home', 'shorts', 'projects'].includes(mainView.value) && shortFilms.value.some((f) => f.status === 'processing' || f.status === 'queued')) {
      loadShortFilms(true)
    }
  }, 6000)
}

onMounted(async () => {
  // 支持 ?view=xxx 直达指定视图（如短剧详情「返回列表」→ 短剧工作台）
  const ALLOWED_VIEWS = ['home', 'shorts', 'dramas', 'resources', 'projects']
  const initialView = String(route.query.view || '')
  loadList()
  loadExamples()
  loadShortFilms(true)
  loadTemplates(true)
  loadHeroModels()
  if (ALLOWED_VIEWS.includes(initialView)) switchView(initialView)
  startShortFilmPolling()
  try {
    const lock = await aiAPI.getVendorLock()
    vendorLockEnabled.value = !!lock?.enabled
  } catch (_) {}
})
onUnmounted(() => {
  if (shortFilmTimer) clearInterval(shortFilmTimer)
  if (myMediaTimer) clearInterval(myMediaTimer)
  if (v2bSessionTimer) clearInterval(v2bSessionTimer)
  window.removeEventListener('message', onV2bFrameMessage)
})
</script>

<style>
/* 全局：滚动条槽位固定，防止页面高度变化时布局左右抖动 */
html { scrollbar-gutter: stable; }
</style>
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
  max-width: none;
  margin: 0;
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
  max-width: none;
  margin: 0;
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
  /* 固定一行 3 个（工作台与我的项目一致）；最多两行由外层 .grid-clip 截断 */
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}
@media (max-width: 1200px) {
  .project-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 820px) {
  .project-grid { grid-template-columns: repeat(1, minmax(0, 1fr)); }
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
.badge-kind {
  background: rgba(236, 72, 153, 0.12);
  color: #f472b6;
  border: 1px solid rgba(236, 72, 153, 0.3);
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
  max-width: min(1080px, 96vw);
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
.hero-preview-item.video video { width: 100%; height: 100%; object-fit: cover; display: block; }
.hero-audios {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 10px 2px 0;
}
.hero-audio-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #4b5563;
  background: rgba(148, 163, 184, 0.12);
  border: 1px solid rgba(148, 163, 184, 0.3);
  border-radius: 999px;
  padding: 5px 12px;
}
.hero-audio-del { cursor: pointer; color: #f87171; font-size: 12px; }
.hero-ref-notes-wrap { width: 100%; padding: 10px 2px 0; }
.hero-ref-notes-hint { margin: 0 0 8px; font-size: 12px; color: #64748b; }
.hero-ref-notes {
  width: 100%;
  box-sizing: border-box;
  background: rgba(148, 163, 184, 0.08);
  border: 1px solid rgba(148, 163, 184, 0.25);
  border-radius: 10px;
  color: #cbd5e1;
  font-size: 12px;
  line-height: 1.8;
  font-family: inherit;
  padding: 10px 12px;
  outline: none;
  resize: vertical;
}
.hero-ref-notes:focus { border-color: rgba(99, 102, 241, 0.55); }
html.light .hero-ref-notes { background: rgba(100, 116, 139, 0.05); border-color: rgba(100, 116, 139, 0.25); color: #334155; }
html.light .hero-ref-notes-hint { color: #64748b; }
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
/* 生成按钮：圆形向上箭头（极简样式） */
.hero-send {
  width: 44px;
  height: 44px;
  min-width: 44px;
  padding: 0;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  --el-button-bg-color: #f1f2f4;
  --el-button-border-color: rgba(15, 23, 42, 0.06);
  --el-button-text-color: #374151;
  --el-button-hover-bg-color: #e5e7eb;
  --el-button-hover-border-color: rgba(15, 23, 42, 0.1);
  --el-button-hover-text-color: #111827;
  --el-button-active-bg-color: #d8dbe0;
  --el-button-disabled-bg-color: #f3f4f6;
  --el-button-disabled-border-color: rgba(15, 23, 42, 0.05);
  --el-button-disabled-text-color: #9ca3af;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
  transition: background 0.15s, color 0.15s, transform 0.15s;
}
.hero-send:not(.is-disabled):hover { transform: translateY(-1px); }
.hero-send-icon { font-size: 19px; font-weight: 700; }
html.dark .hero-send {
  --el-button-bg-color: rgba(255, 255, 255, 0.12);
  --el-button-border-color: rgba(255, 255, 255, 0.16);
  --el-button-text-color: #e5e7eb;
  --el-button-hover-bg-color: rgba(255, 255, 255, 0.2);
  --el-button-hover-text-color: #ffffff;
  box-shadow: none;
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
  max-width: none;
  margin: 0 0 16px;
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
.shortfilms-wrap { max-width: none; margin: 0; }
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
/* 所有视图：占满内容区（不做限宽居中），避免宽屏下右侧留白 */
.main { padding: 22px 28px 60px; flex: 1; max-width: none; margin: 0; }
/* 浅色主题：右侧内容区纯白背景（去掉淡紫底色） */
html.light .main { background: #ffffff; }
/* 全视图左对齐：不居中、不限宽，避免宽屏下内容整体右偏 */
.view { max-width: none; margin: 0; }
.view-head { margin: 18px 0 14px; }
.view-title { margin: 0; font-size: 17px; font-weight: 700; color: #e4e4e7; }
.gallery-head { margin: 30px 0 14px; }
.gallery-title { margin: 0; font-size: 17px; font-weight: 700; color: #e4e4e7; }
/* ===== 工作台项目区：最多两行 + 更多入口 ===== */
.grid-clip {
  position: relative;
  overflow: hidden;
  max-height: 460px;
}
.grid-more { display: flex; justify-content: center; padding: 6px 0 2px; }

/* ===== 行业模板详情弹窗（短剧 / 创意短片） ===== */
.dtpl-body { display: flex; gap: 20px; min-height: 380px; }
.dtpl-media {
  flex: 1.4;
  min-width: 0;
  border-radius: 12px;
  overflow: hidden;
  background: #0f1115;
  display: flex;
  align-items: center;
  justify-content: center;
}
.dtpl-media video, .dtpl-media img { width: 100%; height: 100%; max-height: 560px; object-fit: contain; display: block; }
.dtpl-side {
  flex: 1;
  min-width: 280px;
  max-width: 360px;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  max-height: 560px;
}
.dtpl-title { margin: 0 0 6px; font-size: 18px; font-weight: 700; color: #1e293b; }
.dtpl-author { margin: 0 0 12px; font-size: 12px; color: #64748b; }
.dtpl-sec-title { font-size: 13px; font-weight: 700; color: #334155; margin: 14px 0 8px; display: flex; align-items: center; justify-content: space-between; }
.dtpl-ep-count { font-weight: 400; font-size: 12px; color: #94a3b8; }
.dtpl-intro { margin: 0; font-size: 13px; line-height: 1.8; color: #475569; white-space: pre-wrap; }
.dtpl-eps { display: flex; flex-direction: column; gap: 10px; }
.dtpl-ep { display: flex; flex-direction: column; gap: 4px; cursor: pointer; padding: 4px; border-radius: 12px; border: 1px solid transparent; transition: background 0.15s, border-color 0.15s; }
.dtpl-ep:hover { background: rgba(99, 102, 241, 0.06); }
.dtpl-ep.active { border-color: rgba(99, 102, 241, 0.5); background: rgba(99, 102, 241, 0.08); }
.dtpl-ep.active .dtpl-ep-title { color: #4f46e5; font-weight: 600; }
.dtpl-ep-playing {
  position: absolute;
  right: 6px;
  bottom: 6px;
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(79, 70, 229, 0.92);
  color: #fff;
  font-weight: 600;
}
.dtpl-ep-cover {
  position: relative;
  aspect-ratio: 16 / 9;
  border-radius: 10px;
  overflow: hidden;
  background: #eef2f7;
}
.dtpl-ep-cover video, .dtpl-ep-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.dtpl-ep-no {
  position: absolute;
  left: 6px;
  bottom: 6px;
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.62);
  color: #fff;
}
.dtpl-ep-meta { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.dtpl-ep-title { font-size: 12px; color: #334155; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtpl-ep-dur { font-size: 11px; color: #94a3b8; flex: none; }
.dtpl-rows { display: flex; flex-direction: column; gap: 12px; }
.dtpl-row { display: flex; gap: 12px; font-size: 13px; color: #334155; line-height: 1.7; }
.dtpl-row-top { align-items: flex-start; }
.dtpl-k { flex: none; width: 62px; color: #64748b; }
.dtpl-pre { flex: 1; white-space: pre-wrap; }

/* ===== 资源中心（标签页 + 素材卡片） ===== */
/* 关键：左对齐 + 固定宽度，内容多少不影响布局位置 */
.view-res { max-width: none; width: 100%; margin: 0; box-sizing: border-box; }
.res-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}
.res-tabs { display: flex; align-items: center; gap: 10px; }
.res-tab {
  appearance: none;
  background: transparent;
  border: none;
  color: #4b5563;
  font-size: 14px;
  padding: 5px 14px;
  border-radius: 999px;
  cursor: pointer;
  font-family: inherit;
  transition: color 0.15s, background 0.15s;
}
.res-tab:hover { color: #4f46e5; }
.res-tab.active { background: rgba(99, 102, 241, 0.16); color: #818cf8; }
.res-toolbar { display: flex; align-items: center; justify-content: flex-end; gap: 8px; }
.res-grid {
  display: grid;
  /* 固定 4 列：卡片数量、内容长短、窗口宽窄都不影响布局（窄屏逐级降级） */
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  width: 100%;
  box-sizing: border-box;
}
@media (max-width: 1100px) {
  .res-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 860px) {
  .res-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
.rcard {
  background: rgba(17, 17, 26, 0.72);
  border: 1px solid rgba(99, 102, 241, 0.2);
  border-radius: 14px;
  overflow: hidden;
  cursor: pointer;
  /* 关键防御：grid 项目禁内容撑宽（长标题不再影响轨道宽度） */
  min-width: 0;
  transition: transform 0.15s, border-color 0.15s, box-shadow 0.15s;
}
.rcard:hover {
  transform: translateY(-3px);
  border-color: rgba(99, 102, 241, 0.55);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
}
/* 「我的图片 / 我的视频 / 我的资源」与首页推荐模板卡（.tpl-grid-desk）同尺寸：210px 宽、左对齐、14px 间距 */
.res-grid--images,
.res-grid--videos,
.res-grid--assets {
  grid-template-columns: repeat(auto-fill, 210px);
  justify-content: start;
  gap: 14px;
}
/* 「我的资源」（角色/场景/道具）：裸封面 + 单行文字 */
.res-grid--assets .rcard {
  background: transparent;
  border: none;
  border-radius: 0;
  overflow: visible;
}
.res-grid--assets .rcard-cover {
  aspect-ratio: 3 / 4;
  border-radius: 12px;
  overflow: hidden;
  transition: transform 0.15s, box-shadow 0.15s;
}
.res-grid--assets .rcard:hover .rcard-cover {
  transform: translateY(-2px);
  box-shadow: 0 8px 22px rgba(31, 41, 55, 0.16);
}
.res-grid--assets .rcard-body { padding: 7px 2px 0; background: transparent; }
.res-grid--assets .rcard-title { margin: 0 0 2px; font-size: 12px; }
.res-grid--assets .rcard-desc { font-size: 11.5px; -webkit-line-clamp: 1; line-height: 1.4; }
/* 「我的视频」封面保持 16:9（横版成片不裁切），容器同样去掉 */
.res-grid--videos .rcard {
  background: transparent;
  border: none;
  border-radius: 0;
  overflow: visible;
}
.res-grid--videos .rcard-cover {
  aspect-ratio: 16 / 9;
  border-radius: 12px;
  overflow: hidden;
  transition: transform 0.15s, box-shadow 0.15s;
}
.res-grid--videos .rcard:hover .rcard-cover {
  transform: translateY(-2px);
  box-shadow: 0 8px 22px rgba(31, 41, 55, 0.16);
}
.res-grid--videos .rcard-body { padding: 7px 2px 0; background: transparent; }
.res-grid--videos .rcard-desc { font-size: 12px; -webkit-line-clamp: 1; line-height: 1.4; }
/* 片库检查结果角标（左上角，红=不合格 / 灰蓝=待人工确认） */
.rcard-check {
  position: absolute;
  left: 6px;
  top: 6px;
  z-index: 3;
  max-width: calc(100% - 12px);
  padding: 2px 7px;
  border-radius: 6px;
  font-size: 11px;
  line-height: 1.5;
  font-weight: 600;
  color: #fff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  backdrop-filter: blur(4px);
}
.rcard-check--fail { background: rgba(220, 38, 38, 0.92); }
.rcard-check--pass { background: rgba(22, 163, 74, 0.92); }
.rcard-check--manual { background: rgba(30, 64, 175, 0.88); }
/* 我的视频标题行：标题 + 检查按钮 */
.view-head .el-button { margin-left: auto; }
/* 去掉卡片容器（与首页模板卡一致：裸封面 + 下方名称） */
.res-grid--images .rcard {
  background: transparent;
  border: none;
  border-radius: 0;
  overflow: visible;
}
.res-grid--images .rcard-cover {
  aspect-ratio: 3 / 4;
  border-radius: 12px;
  overflow: hidden;
  transition: transform 0.15s, box-shadow 0.15s;
}
.res-grid--images .rcard:hover .rcard-cover {
  transform: translateY(-2px);
  box-shadow: 0 8px 22px rgba(31, 41, 55, 0.16);
}

.rcard-cover {
  position: relative;
  aspect-ratio: 3 / 4;
  background: rgba(99, 102, 241, 0.06);
  /* 防竖版视频按原始比例撑破卡片 */
  overflow: hidden;
}
.rcard-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
/* 视频封面同样必须裁切填充，否则卡片高度会跟随视频原始比例 */
.rcard-cover video { width: 100%; height: 100%; object-fit: cover; display: block; }
.rcard-fallback {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(129, 140, 248, 0.5);
  font-size: 30px;
}
/* 生成中占位 + 状态角标 */
.rcard-processing {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #6366f1;
  font-size: 26px;
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.1), rgba(139, 92, 246, 0.06));
}
.rcard-processing .spin { animation: rcard-spin 1s linear infinite; }
@keyframes rcard-spin { to { transform: rotate(360deg); } }
.rcard-status {
  position: absolute;
  right: 8px;
  bottom: 8px;
  font-size: 11px;
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(79, 70, 229, 0.9);
  color: #fff;
  font-weight: 600;
  backdrop-filter: blur(4px);
}
.rcard-status--fail { background: rgba(220, 38, 38, 0.9); }
.rcard-type {
  position: absolute;
  top: 8px;
  left: 8px;
  font-size: 12px;
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.62);
  color: #c7d2fe;
  backdrop-filter: blur(4px);
}
.rcard-body { padding: 10px 12px 12px; min-width: 0; overflow: hidden; }
/* 「我的图片」小卡片：文字区对齐首页模板卡的名称行（紧贴封面、单行） */
.res-grid--images .rcard-body { padding: 7px 2px 0; background: transparent; }
.res-grid--images .rcard-desc { font-size: 12px; -webkit-line-clamp: 1; line-height: 1.4; }
.rcard-title {
  margin: 0 0 4px;
  font-size: 14px;
  font-weight: 600;
  color: #e4e4e7;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rcard-desc {
  margin: 0;
  font-size: 12px;
  color: #94a3b8;
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-height: 34px;
}
.res-empty { grid-column: 1 / -1; text-align: center; color: #64748b; padding: 48px 0; font-size: 14px; }
.res-pagination { margin-top: 16px; display: flex; justify-content: center; }
.resd-body { display: flex; gap: 18px; min-height: 320px; }
.resd-cover {
  width: 300px;
  flex: none;
  border-radius: 12px;
  overflow: hidden;
  background: rgba(99, 102, 241, 0.06);
  cursor: zoom-in;
}
.resd-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.resd-info { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.resd-name { margin: 0 0 14px; font-size: 18px; font-weight: 700; color: #e4e4e7; }
.resd-rows { display: flex; flex-direction: column; gap: 12px; }
.resd-row { display: flex; gap: 12px; font-size: 13px; color: #cbd5e1; line-height: 1.7; }
.resd-row-top { align-items: flex-start; }
.resd-k { flex: none; width: 60px; color: #64748b; }
.resd-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.resd-tag {
  font-size: 12px;
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(99, 102, 241, 0.14);
  border: 1px solid rgba(99, 102, 241, 0.3);
  color: #c7d2fe;
}
.resd-desc-full { flex: 1; white-space: pre-wrap; }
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
.tpl-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}
.tpl-cats {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
}
.tpl-cat {
  appearance: none;
  background: transparent;
  border: none;
  color: #4b5563;
  font-size: 14px;
  padding: 5px 14px;
  border-radius: 999px;
  cursor: pointer;
  font-family: inherit;
  transition: color 0.15s, background 0.15s;
}
.tpl-cat:hover { color: #4f46e5; }
.tpl-cat.active {
  background: rgba(132, 204, 22, 0.16);
  color: #65a30d;
  font-weight: 700;
}
.tpl-more {
  appearance: none;
  background: transparent;
  border: none;
  color: #6b7280;
  font-size: 13px;
  cursor: pointer;
  font-family: inherit;
  flex: none;
}
.tpl-more:hover { color: #4f46e5; }
.tpl-grid {
  display: grid;
  /* 首页模板卡：固定约 150px 宽，左对齐，列数随容器自增 */
  grid-template-columns: repeat(auto-fill, 150px);
  justify-content: start;
  gap: 12px;
  min-height: 220px;
}
/* 模板网格（首页 + 创意短片 + 短剧工作台统一）：固定 210px 卡片，左对齐 */
.tpl-grid.tpl-grid-desk {
  grid-template-columns: repeat(auto-fill, 210px);
  justify-content: start;
  gap: 14px;
  min-height: 220px;
}
@media (max-width: 820px) {
  .tpl-grid.tpl-grid-desk { grid-template-columns: repeat(auto-fill, 160px); }
}
@media (max-width: 820px) {
  .tpl-grid.tpl-grid-desk { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
.tpl-card { cursor: pointer; min-width: 0; }
.tpl-name {
  margin: 7px 2px 0;
  font-size: 13px;
  color: #374151;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tpl-cover {
  position: relative;
  aspect-ratio: 3/4;
  border-radius: 12px;
  overflow: hidden;
  background: #eef2f7;
  transition: transform 0.15s, box-shadow 0.15s;
}
.tpl-card:hover .tpl-cover { transform: translateY(-2px); box-shadow: 0 8px 22px rgba(31, 41, 55, 0.16); }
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
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(17, 24, 28, 0.72);
  color: #fff;
  backdrop-filter: blur(4px);
}
.tpl-type .el-icon { font-size: 11px; }
/* 「制作同款」：第一版交互——悬停时封面浮起并出现遮罩，按钮居中 */
.tpl-overlay {
  position: absolute;
  inset: 0;
  background: rgba(17, 24, 39, 0.45);
  display: flex;
  /* 按钮位置：水平居中、距封面底部 10px */
  align-items: flex-end;
  justify-content: center;
  padding-bottom: 10px;
  opacity: 0;
  transition: opacity 0.18s;
}
.tpl-card:hover .tpl-overlay { opacity: 1; }
.tpl-make {
  appearance: none;
  border: none;
  background: #111827;
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  padding: 9px 22px;
  border-radius: 10px;
  cursor: pointer;
  font-family: inherit;
  transition: background 0.15s, transform 0.15s;
}
.tpl-make:hover { background: #000; transform: translateY(-1px); }
.tpl-make {
  appearance: none;
  border: none;
  background: #111827;
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  padding: 9px 22px;
  border-radius: 10px;
  cursor: pointer;
  font-family: inherit;
  transition: background 0.15s;
}
.tpl-make:hover { background: #1f2937; }
/* 视频模板的静态封面：盖在视频上，悬停淡出露出播放 */
.tpl-poster {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  pointer-events: none;
  transition: opacity 0.2s ease;
  z-index: 1;
}
.tpl-card:hover .tpl-poster { opacity: 0; }
/* 短剧模板卡片的常显按钮（封面是视频，悬停遮罩容易被忽略） */
.tpl-make-drama {
  appearance: none;
  position: absolute;
  left: 8px;
  right: 8px;
  bottom: 8px;
  z-index: 3;
  padding: 7px 0;
  border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.24);
  background: rgba(17, 24, 39, 0.72);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  font-family: inherit;
  backdrop-filter: blur(6px);
  transition: background 0.15s, border-color 0.15s;
}
.tpl-make-drama:hover { background: #4f46e5; border-color: #4f46e5; }

/* ===== 模板详情弹窗 ===== */
.tpld-body { display: flex; gap: 20px; min-height: 440px; }
.tpld-media {
  flex: 1.1;
  min-width: 0;
  background: #0b0b0f;
  border-radius: 14px;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}
.tpld-video { width: 100%; max-height: 66vh; display: block; }
.tpld-img { width: 100%; height: 66vh; }
.tpld-empty { color: #94a3b8; padding: 40px; font-size: 13px; }
.tpld-side { flex: 1; display: flex; flex-direction: column; min-width: 0; }
.tpld-title { margin: 0 0 14px; font-size: 22px; font-weight: 700; color: #18181b; }
.tpld-prompt {
  flex: 1;
  overflow: auto;
  background: #f3f4f6;
  border-radius: 12px;
  padding: 16px 18px;
  font-size: 13px;
  line-height: 1.9;
  color: #4b5563;
  white-space: pre-wrap;
  max-height: 48vh;
}
.tpld-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 16px;
  flex-wrap: wrap;
}
.tpld-params {
  font-size: 12px;
  color: #6b7280;
  background: #f3f4f6;
  border: 1px solid #e5e7eb;
  border-radius: 999px;
  padding: 7px 14px;
}
.tpld-make {
  --el-button-bg-color: #18181b;
  --el-button-border-color: #18181b;
  --el-button-text-color: #fff;
  --el-button-hover-bg-color: #27272a;
  --el-button-hover-border-color: #27272a;
  font-weight: 700;
  padding: 12px 28px;
}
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
html.light .hero-mode-tabs { background: rgba(99, 102, 241, 0.08); border-color: rgba(99, 102, 241, 0.18); }
html.light .hero-tab.active { background: #4f46e5; color: #fff; }
html.light .tpl-cat { color: #4b5563; }
html.light .tpl-cat.active { color: #65a30d; }
html.light .tpl-more { color: #6b7280; }
html.light .tpl-cover { background: #eef2f7; }
html.light .res-tab { color: #4b5563; }
html.light .res-tab.active { background: rgba(99, 102, 241, 0.12); color: #4f46e5; }
html.light .rcard { background: rgba(255, 255, 255, 0.9); }
html.light .rcard-title { color: #1e293b; }
html.light .rcard-desc { color: #64748b; }
html.light .rcard-type { background: rgba(30, 41, 59, 0.6); color: #e0e7ff; }
html.light .resd-name { color: #1e293b; }
html.light .resd-row { color: #334155; }
html.light .resd-tag { background: rgba(99, 102, 241, 0.1); color: #4f46e5; border-color: rgba(99, 102, 241, 0.2); }
html.light .res-empty { color: #94a3b8; }
html.light .crumb { color: #64748b; }
html.light .crumb-sep { color: #c4b5fd; }
html.light .topbar-btn {
  --el-button-bg-color: rgba(99, 102, 241, 0.08);
  --el-button-border-color: rgba(99, 102, 241, 0.25);
  --el-button-text-color: #4f46e5;
}
html.light .user-chip { color: #4f46e5; }
.v2b-login-hint { margin: 0 0 14px; font-size: 12px; color: #64748b; line-height: 1.6; }

/* ===== 白模工作台（内容区整页嵌入） ===== */
.sidebar { z-index: 101; }
</style>
