/**
 * 片库检查：对已入库的视频做质检，只出报告（不删除、不改库）。
 *
 * POST /api/v1/media/check
 *   body: { source?: 'assets' | 'videos', ids?: number[], limit?: number }
 *     - source=assets（默认）：assets 表中 type='video' 的记录
 *     - source=videos：video_generations 表中有本地文件的记录
 *     - ids 不传则按最近 limit 条（默认 50）
 */
const path = require('path');
const response = require('../response');
const { loadConfig } = require('../config');
const mediaCheckService = require('../services/mediaCheckService');

function storageRoot() {
  const cfg = loadConfig();
  const p = cfg.storage?.local_path || './data/storage';
  return path.isAbsolute(p) ? p : path.join(process.cwd(), p);
}

function routes({ db, log }) {
  return {
    check: async (req, res) => {
      try {
        const body = req.body || {};
        const source = String(body.source || 'assets');
        const ids = Array.isArray(body.ids) ? body.ids.map(Number).filter((n) => n > 0) : [];
        const limit = Math.min(200, Math.max(1, Number(body.limit) || 50));

        let rows = [];
        if (source === 'videos') {
          const sql =
            "SELECT id, prompt AS name, local_path FROM video_generations " +
            "WHERE deleted_at IS NULL AND local_path IS NOT NULL AND TRIM(local_path) <> ''" +
            (ids.length ? ` AND id IN (${ids.map(() => '?').join(',')})` : '') +
            ' ORDER BY id DESC LIMIT ?';
          rows = db.prepare(sql).all(...ids, limit);
        } else {
          const sql =
            "SELECT id, name, local_path FROM assets " +
            "WHERE deleted_at IS NULL AND type = 'video' AND local_path IS NOT NULL AND TRIM(local_path) <> ''" +
            (ids.length ? ` AND id IN (${ids.map(() => '?').join(',')})` : '') +
            ' ORDER BY id DESC LIMIT ?';
          rows = db.prepare(sql).all(...ids, limit);
        }

        if (!rows.length) {
          return response.success(res, { items: [], summary: { total: 0, pass: 0, fail: 0, manual: 0 }, rule: { minLongSide: mediaCheckService.MIN_LONG_SIDE } });
        }

        const result = await mediaCheckService.checkMany(db, log, rows, storageRoot());
        log.info('media check done', { source, ...result.summary });
        response.success(res, result);
      } catch (err) {
        log.error('media check', { error: err.message });
        response.internalError(res, err.message);
      }
    },
  };
}

module.exports = routes;
