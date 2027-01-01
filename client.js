window.__ModuleLoader__.load({
  id: "dsh-material-space",
  factory(require) {
    const React = require("react")
    const ReactDOM = require("react-dom")
    const h = React.createElement
    const { useState, useEffect, useMemo, useRef, useCallback } = React

    const NS = "materialSpace"
    const API_BASE = "material-space/api"
    const CATEGORY_ORDER = ["all", "image", "video", "ppt", "sheet", "md", "html", "other"]
    const REAL_CATEGORIES = CATEGORY_ORDER.filter((category) => category !== "all")

    const zh = {
      nav: "资料空间",
      title: "资料空间",
      subtitle: "浏览 DSH 在各会话中生成、写入和交付的文件。",
      refresh: "刷新",
      refreshing: "刷新中…",
      total: "共 {count} 个资料",
      "view.label": "显示方式",
      "view.grid": "网格",
      "view.list": "列表",
      "tabs.label": "按类型筛选",
      "cat.all": "全部",
      "cat.image": "图片",
      "cat.video": "视频",
      "cat.ppt": "PPT",
      "cat.sheet": "表格",
      "cat.md": "md",
      "cat.html": "html",
      "cat.other": "其他",
      loading: "正在整理资料…",
      loadingHint: "正在读取会话中的产物记录。",
      "error.title": "无法加载资料空间",
      "error.body": "请求没有成功返回。请确认 DSH 仍在运行，然后重试。",
      "error.banner": "刷新失败，当前展示的是上一次加载的结果。",
      retry: "重试",
      "empty.title": "还没有可展示的资料",
      "empty.body": "在会话中生成、写入或交付文件后，它们会出现在这里。",
      "empty.filterTitle": "此分类暂无资料",
      "empty.filterBody": "切换其他分类看看，或点击刷新。",
      truncated: "资料数量较多，仅展示最新的部分文件。",
      "preview.close": "关闭预览",
      "preview.failed": "无法在应用内预览此文件，可以下载到本地后用其他应用打开。",
      "preview.download": "下载文件",
      "open.failed": "无法获取该文件，可能已被移动或删除。请刷新后重试。",
      dismiss: "关闭",
      "context.reveal": "打开文件目录",
      "context.revealFailed": "无法打开文件目录，请确认桌面文件管理器可用后重试。",
      "footer.note": "仅展示 DSH 会话中生成、写入或交付的文件，不会移动或删除原文件。首次打开会完整整理一次，之后只补充新变化。",
      "error.badge": "!",
    }

    const en = {
      nav: "Material space",
      title: "Material space",
      subtitle: "Browse files that DSH generated, wrote, or delivered across its sessions.",
      refresh: "Refresh",
      refreshing: "Refreshing…",
      total: "{count} items",
      "view.label": "Display mode",
      "view.grid": "Grid",
      "view.list": "List",
      "tabs.label": "Filter by type",
      "cat.all": "All",
      "cat.image": "Images",
      "cat.video": "Videos",
      "cat.ppt": "Slides",
      "cat.sheet": "Spreadsheets",
      "cat.md": "Markdown",
      "cat.html": "HTML",
      "cat.other": "Other",
      loading: "Gathering your files…",
      loadingHint: "Reading artifact records from your sessions.",
      "error.title": "Could not load Material space",
      "error.body": "The request did not return successfully. Make sure DSH is still running, then try again.",
      "error.banner": "Refresh failed. Showing the results from the previous load.",
      retry: "Retry",
      "empty.title": "Nothing here yet",
      "empty.body": "Files generated, written, or delivered in a session will appear here.",
      "empty.filterTitle": "No items in this category",
      "empty.filterBody": "Try another category, or refresh.",
      truncated: "There are many files; only the most recent ones are shown.",
      "preview.close": "Close preview",
      "preview.failed": "This file cannot be previewed here. Download it and open it with another app.",
      "preview.download": "Download file",
      "open.failed": "Could not fetch this file. It may have moved or been deleted. Refresh and try again.",
      dismiss: "Dismiss",
      "context.reveal": "Open file location",
      "context.revealFailed": "Could not open the file location. Make sure the desktop file manager is available and try again.",
      "footer.note": "Only files generated, written, or delivered in DSH sessions are listed. Original files are never moved or deleted. The first open indexes everything once; later opens only pick up new changes.",
      "error.badge": "!",
    }

    const CSS = `
.ms-page {
  box-sizing: border-box;
  height: 100%;
  overflow-y: auto;
  padding: calc(28px + var(--dsh-frame-top-clearance, 0px)) clamp(20px, 4vw, 48px) 56px;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
  font-family: inherit;
}
.ms-shell { max-width: 1120px; margin: 0 auto; display: flex; flex-direction: column; gap: 18px; }
.ms-header { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 16px; }
.ms-brand { display: flex; align-items: flex-start; gap: 14px; min-width: 0; }
.ms-brandIcon {
  width: 48px; height: 48px; flex: none; display: grid; place-items: center; border-radius: 14px;
  color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, var(--dsw-alias-bg-layer-1));
  border: .5px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 24%, transparent);
}
.ms-heading { min-width: 0; }
.ms-title { margin: 0; font-size: 21px; line-height: 28px; font-weight: 600; letter-spacing: -.01em; }
.ms-subtitle { margin: 4px 0 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); max-width: 62ch; }
.ms-headerActions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.ms-btn {
  box-sizing: border-box; height: 34px; padding: 0 13px; border-radius: 10px; border: .5px solid var(--dsw-alias-border-l1);
  display: inline-flex; align-items: center; gap: 6px; font: inherit; font-size: 13px; font-weight: 500; cursor: pointer;
  color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-1);
  transition: background .15s, border-color .15s;
}
.ms-btn:hover:not(:disabled) {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, var(--dsw-alias-bg-layer-1));
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 26%, var(--dsw-alias-border-l1));
}
.ms-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.ms-btn:disabled { opacity: .6; cursor: default; }
.ms-btnPrimary {
  color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, var(--dsw-alias-bg-layer-1));
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, transparent);
}
.ms-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 16px; }
.ms-tabs {
  display: inline-flex; flex-wrap: wrap; gap: 2px; padding: 3px; border-radius: 11px; max-width: 100%;
  background: var(--dsw-alias-bg-layer-2); border: .5px solid var(--dsw-alias-border-l1);
}
.ms-tab {
  box-sizing: border-box; height: 28px; padding: 0 10px; border: none; border-radius: 8px;
  display: inline-flex; align-items: center; gap: 5px; background: transparent; color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 12px; line-height: 18px; font-weight: 500; cursor: pointer; white-space: nowrap;
}
.ms-tab:hover { color: var(--dsw-alias-label-primary); }
.ms-tab:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.ms-tabActive {
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-weight: 600;
  box-shadow: 0 1px 3px color-mix(in srgb, var(--dsw-alias-label-primary) 12%, transparent);
}
.ms-tabCount {
  min-width: 18px; height: 18px; padding: 0 5px; box-sizing: border-box; border-radius: 999px; display: inline-grid; place-items: center;
  font-size: 11px; line-height: 18px; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-secondary);
  background: color-mix(in srgb, var(--dsw-alias-label-secondary) 12%, transparent);
}
.ms-tabActive .ms-tabCount { color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent); }
.ms-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.ms-total { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; white-space: nowrap; }
.ms-viewSwitch {
  display: inline-flex; gap: 2px; padding: 3px; border-radius: 10px;
  background: var(--dsw-alias-bg-layer-2); border: .5px solid var(--dsw-alias-border-l1);
}
.ms-viewBtn {
  box-sizing: border-box; height: 26px; padding: 0 9px; border: none; border-radius: 7px;
  display: inline-flex; align-items: center; gap: 5px; background: transparent; color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 12px; line-height: 18px; font-weight: 500; cursor: pointer; white-space: nowrap;
}
.ms-viewBtn:hover { color: var(--dsw-alias-label-primary); }
.ms-viewBtn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.ms-viewBtnActive {
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-weight: 600;
  box-shadow: 0 1px 3px color-mix(in srgb, var(--dsw-alias-label-primary) 12%, transparent);
}
.ms-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 14px; }
.ms-card {
  box-sizing: border-box; display: flex; flex-direction: column; width: 100%; margin: 0; padding: 0; overflow: hidden;
  text-align: left; font: inherit; color: inherit; background: var(--dsw-alias-bg-layer-1);
  border: .5px solid var(--dsw-alias-border-l1); border-radius: 12px; cursor: pointer; appearance: none;
  transition: border-color .15s, box-shadow .15s;
}
.ms-card:hover {
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 30%, var(--dsw-alias-border-l1));
  box-shadow: 0 4px 14px color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);
}
.ms-card:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.ms-thumb { position: relative; width: 100%; aspect-ratio: 4 / 3; overflow: hidden; background: var(--dsw-alias-bg-layer-2); display: block; }
.ms-thumbFallback { display: grid; place-items: center; }
.ms-thumbMedia { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; background: var(--dsw-alias-bg-layer-2); }
.ms-thumbBadge {
  position: absolute; left: 8px; top: 8px; padding: 2px 5px; border-radius: 5px;
  font-size: 10px; line-height: 14px; font-weight: 600; letter-spacing: .02em; color: var(--dsw-alias-label-primary);
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 78%, transparent); border: .5px solid var(--dsw-alias-border-l1);
}
.ms-playOverlay {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: 40px; height: 40px; border-radius: 999px;
  display: grid; place-items: center; color: var(--dsw-alias-label-primary); pointer-events: none;
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 80%, transparent); border: .5px solid var(--dsw-alias-border-l2);
}
.ms-cardBody { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px 12px; min-width: 0; }
.ms-name {
  font-size: 13px; line-height: 18px; font-weight: 500; color: var(--dsw-alias-label-primary);
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere;
}
.ms-time { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.ms-glyph { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; color: var(--dsw-alias-label-secondary); }
.ms-glyph[data-cat="image"], .ms-glyph[data-cat="video"], .ms-glyph[data-cat="html"] { color: var(--dsw-alias-brand-primary); }
.ms-glyph[data-cat="ppt"] { color: var(--dsw-alias-state-warn-primary); }
.ms-glyph[data-cat="sheet"] { color: var(--dsw-alias-state-success-primary); }
.ms-glyph[data-cat="md"] { color: var(--dsw-alias-state-idle-primary); }
.ms-glyphDoc { display: block; fill: color-mix(in srgb, currentColor 10%, transparent); stroke: currentColor; stroke-width: 1.6; stroke-linejoin: round; stroke-linecap: round; }
.ms-glyphExt { font-size: 11px; line-height: 14px; font-weight: 600; letter-spacing: .06em; color: var(--dsw-alias-label-secondary); text-transform: uppercase; }
.ms-list {
  display: flex; flex-direction: column; overflow: hidden;
  background: var(--dsw-alias-bg-layer-1); border: .5px solid var(--dsw-alias-border-l1); border-radius: 12px;
}
.ms-row {
  box-sizing: border-box; display: flex; align-items: center; gap: 12px; width: 100%; margin: 0; padding: 10px 14px;
  border: none; border-bottom: .5px solid var(--dsw-alias-border-l1); background: transparent; color: inherit; font: inherit;
  text-align: left; cursor: pointer; appearance: none; transition: background .15s;
}
.ms-row:last-child { border-bottom: none; }
.ms-row:hover { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 6%, transparent); }
.ms-row:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; }
.ms-miniGlyph {
  width: 40px; height: 40px; flex: none; display: grid; place-items: center; border-radius: 9px; overflow: hidden;
  font-size: 10px; line-height: 12px; font-weight: 650; letter-spacing: .02em; text-transform: uppercase;
  color: var(--dsw-alias-label-secondary);
  background: color-mix(in srgb, var(--dsw-alias-label-secondary) 12%, var(--dsw-alias-bg-layer-2));
}
.ms-miniGlyph[data-cat="image"], .ms-miniGlyph[data-cat="video"], .ms-miniGlyph[data-cat="html"] {
  color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, var(--dsw-alias-bg-layer-2));
}
.ms-miniGlyph[data-cat="ppt"] {
  color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, var(--dsw-alias-bg-layer-2));
}
.ms-miniGlyph[data-cat="sheet"] {
  color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, var(--dsw-alias-bg-layer-2));
}
.ms-miniGlyph[data-cat="md"] {
  color: var(--dsw-alias-state-idle-primary); background: color-mix(in srgb, var(--dsw-alias-state-idle-primary) 12%, var(--dsw-alias-bg-layer-2));
}
.ms-cover {
  position: relative; width: 40px; height: 40px; flex: none; display: block; border-radius: 9px; overflow: hidden;
  background: var(--dsw-alias-bg-layer-2); border: .5px solid var(--dsw-alias-border-l1);
}
.ms-coverMedia {
  position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block;
  background: var(--dsw-alias-bg-layer-2);
}
.ms-coverPlay {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: 20px; height: 20px; border-radius: 999px;
  display: grid; place-items: center; pointer-events: none; color: var(--dsw-alias-label-primary);
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 80%, transparent); border: .5px solid var(--dsw-alias-border-l2);
}
.ms-rowName {
  flex: 1; min-width: 0; font-size: 13px; line-height: 20px; font-weight: 500; color: var(--dsw-alias-label-primary);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.ms-rowTime { flex: none; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; white-space: nowrap; }
.ms-state {
  display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: 8px; padding: 56px 20px;
  border: .5px dashed var(--dsw-alias-border-l1); border-radius: 14px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 60%, transparent);
}
.ms-stateIcon {
  width: 48px; height: 48px; border-radius: 14px; display: grid; place-items: center; margin-bottom: 4px;
  color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); border: .5px solid var(--dsw-alias-border-l1);
}
.ms-stateTitle { margin: 0; font-size: 15px; line-height: 22px; font-weight: 600; }
.ms-stateText { margin: 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); max-width: 46ch; }
.ms-stateActions { margin-top: 8px; display: flex; gap: 8px; }
.ms-spinner {
  width: 22px; height: 22px; border-radius: 999px; display: inline-block; animation: ms-rotate .8s linear infinite;
  border: 2px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, transparent);
  border-top-color: var(--dsw-alias-brand-primary);
}
.ms-spin { animation: ms-rotate .9s linear infinite; }
.ms-banner {
  display: flex; align-items: center; gap: 10px; padding: 9px 12px; border-radius: 10px; font-size: 12px; line-height: 18px;
  color: var(--dsw-alias-state-error-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 9%, transparent);
  border: .5px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 22%, transparent);
}
.ms-bannerText { flex: 1; min-width: 0; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.ms-banner .ms-btn { height: 26px; padding: 0 9px; font-size: 12px; border-radius: 8px; }
.ms-notice {
  padding: 9px 12px; border-radius: 10px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-bg-layer-1); border: .5px solid var(--dsw-alias-border-l1);
}
.ms-footerNote { margin: 2px 0 0; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary); }
.ms-lightbox {
  position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 24px;
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 78%, transparent);
  -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px);
}
.ms-lightboxPanel {
  display: flex; flex-direction: column; max-width: min(1040px, 100%); max-height: 100%; min-width: 0; overflow: hidden;
  background: var(--dsw-alias-bg-layer-1); border: .5px solid var(--dsw-alias-border-l2); border-radius: 14px;
  box-shadow: 0 18px 48px color-mix(in srgb, var(--dsw-alias-label-primary) 22%, transparent);
}
.ms-lightboxBar {
  display: flex; align-items: center; justify-content: space-between; gap: 12px; box-sizing: border-box; min-height: 48px;
  padding: 8px 10px 8px 16px; border-bottom: .5px solid var(--dsw-alias-border-l1);
}
.ms-lightboxName {
  flex: 1; min-width: 0; font-size: 13px; line-height: 20px; font-weight: 500; color: var(--dsw-alias-label-primary);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.ms-iconBtn {
  width: 30px; height: 30px; flex: none; display: grid; place-items: center; border: none; border-radius: 8px;
  background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer;
}
.ms-iconBtn:hover { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent); color: var(--dsw-alias-label-primary); }
.ms-iconBtn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.ms-lightboxBody { display: flex; align-items: center; justify-content: center; min-height: 0; background: var(--dsw-alias-bg-layer-2); }
.ms-lightboxImg { display: block; max-width: 100%; max-height: calc(100vh - 140px); object-fit: contain; }
.ms-lightboxVideo { display: block; max-width: 100%; max-height: calc(100vh - 140px); background: var(--dsw-alias-bg-layer-2); }
.ms-lightboxFallback {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px;
  padding: 40px 28px; min-width: min(360px, 80vw); box-sizing: border-box; text-align: center;
}
.ms-lightboxFallbackText { margin: 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); max-width: 40ch; }
@keyframes ms-rotate { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .ms-spinner, .ms-spin { animation: none; }
  .ms-card, .ms-row, .ms-btn { transition: none; }
}
@media (max-width: 640px) {
  .ms-page { padding-left: 16px; padding-right: 16px; }
  .ms-grid { grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
  .ms-lightbox { padding: 12px; }
}
`

    function pad2(value) {
      return String(value).padStart(2, "0")
    }

    function formatTime(ms) {
      const date = new Date(ms)
      if (Number.isNaN(date.getTime())) return "—"
      return date.getFullYear() + "-" + pad2(date.getMonth() + 1) + "-" + pad2(date.getDate()) + " " + pad2(date.getHours()) + ":" + pad2(date.getMinutes())
    }

    function isoTime(ms) {
      const date = new Date(ms)
      return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
    }

    function fileUrl(item) {
      return API_BASE + "/file?id=" + encodeURIComponent(item.id)
    }

    async function downloadArtifact(item) {
      const response = await fetch(fileUrl(item), { cache: "no-store" })
      if (!response.ok) throw new Error("HTTP " + response.status)
      const blob = await response.blob()
      const objectUrl = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = objectUrl
      link.download = item.name
      link.rel = "noopener"
      link.style.display = "none"
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(objectUrl), 30000)
    }

    async function revealArtifact(id) {
      const response = await fetch(API_BASE + "/reveal", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ id }),
      })
      let payload = null
      try { payload = await response.json() } catch (parseError) { payload = null }
      if (!response.ok) throw new Error(payload && typeof payload.error === "string" ? payload.error : "HTTP " + response.status)
      return payload
    }

    function artifactTarget(item) {
      return { kind: "material-space.artifact", value: { id: item.id, name: item.name } }
    }

    function normalizeItems(raw) {
      if (!Array.isArray(raw)) return []
      const items = []
      for (const entry of raw) {
        if (!entry || typeof entry !== "object") continue
        if (typeof entry.id !== "string" || typeof entry.name !== "string") continue
        if (typeof entry.mtimeMs !== "number" || !Number.isFinite(entry.mtimeMs)) continue
        const category = REAL_CATEGORIES.includes(entry.category) ? entry.category : "other"
        items.push({
          id: entry.id,
          name: entry.name,
          ext: typeof entry.ext === "string" ? entry.ext : "",
          category,
          size: typeof entry.size === "number" && Number.isFinite(entry.size) ? entry.size : 0,
          mtimeMs: entry.mtimeMs,
        })
      }
      return items
    }

    function BrandIcon({ size = 28 }) {
      return h(
        "svg",
        {
          width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.6,
          strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", focusable: "false", style: { display: "block" },
        },
        h("rect", { x: 2.8, y: 6.6, width: 14.6, height: 12.2, rx: 2.6, opacity: 0.45 }),
        h("rect", { x: 6.8, y: 4.6, width: 14.4, height: 12.8, rx: 2.8 }),
        h("circle", { cx: 11.4, cy: 9.4, r: 1.5, fill: "currentColor", stroke: "none" }),
        h("path", { d: "M9.6 15.2l2.6-2.6 1.8 1.8 1.5-1.5 2.7 2.9" }),
        h("path", { d: "M3.4 19.4h8.2" })
      )
    }

    function SidebarIcon({ size = 18, active = false }) {
      const pixels = size || 18
      return h(
        "svg",
        {
          width: pixels, height: pixels, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.65,
          strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", focusable: "false",
          style: { display: "block", color: "inherit" },
        },
        h("rect", { x: 2.8, y: 6.8, width: 13.8, height: 11.8, rx: 2.6, opacity: active ? 0.9 : 0.5 }),
        h("rect", { x: 6.6, y: 4.4, width: 14.6, height: 12.4, rx: 2.8, fill: active ? "currentColor" : "none", fillOpacity: active ? 0.16 : 0 }),
        h("circle", { cx: 11.2, cy: 9.2, r: 1.4, fill: "currentColor", stroke: "none" }),
        h("path", { d: "M9.4 15l2.5-2.5 1.8 1.8 1.5-1.5 2.7 2.9" })
      )
    }

    function RefreshIcon({ size = 15, spinning = false }) {
      return h(
        "svg",
        {
          className: spinning ? "ms-spin" : undefined,
          width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7,
          strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", focusable: "false", style: { display: "block" },
        },
        h("path", { d: "M20 11a8 8 0 1 0-2.35 6.36" }),
        h("path", { d: "M20 4.5V11h-6.5" })
      )
    }

    function GridIcon({ size = 15 }) {
      return h(
        "svg",
        {
          width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7,
          strokeLinejoin: "round", "aria-hidden": "true", focusable: "false", style: { display: "block" },
        },
        h("rect", { x: 3.5, y: 3.5, width: 7, height: 7, rx: 1.6 }),
        h("rect", { x: 13.5, y: 3.5, width: 7, height: 7, rx: 1.6 }),
        h("rect", { x: 3.5, y: 13.5, width: 7, height: 7, rx: 1.6 }),
        h("rect", { x: 13.5, y: 13.5, width: 7, height: 7, rx: 1.6 })
      )
    }

    function ListIcon({ size = 15 }) {
      return h(
        "svg",
        {
          width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7,
          strokeLinecap: "round", "aria-hidden": "true", focusable: "false", style: { display: "block" },
        },
        h("circle", { cx: 5, cy: 7, r: 1.1, fill: "currentColor", stroke: "none" }),
        h("path", { d: "M9.5 7H20.5" }),
        h("circle", { cx: 5, cy: 12, r: 1.1, fill: "currentColor", stroke: "none" }),
        h("path", { d: "M9.5 12H20.5" }),
        h("circle", { cx: 5, cy: 17, r: 1.1, fill: "currentColor", stroke: "none" }),
        h("path", { d: "M9.5 17H20.5" })
      )
    }

    function CloseIcon({ size = 18 }) {
      return h(
        "svg",
        {
          width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8,
          strokeLinecap: "round", "aria-hidden": "true", focusable: "false", style: { display: "block" },
        },
        h("path", { d: "M6 6l12 12" }),
        h("path", { d: "M18 6L6 18" })
      )
    }

    function PlayIcon({ size = 22 }) {
      return h(
        "svg",
        {
          width: size, height: size, viewBox: "0 0 24 24", fill: "currentColor", stroke: "none",
          "aria-hidden": "true", focusable: "false", style: { display: "block" },
        },
        h("path", { d: "M8.5 5.6v12.8a.8.8 0 0 0 1.22.68l10.2-6.4a.8.8 0 0 0 0-1.36l-10.2-6.4a.8.8 0 0 0-1.22.68Z" })
      )
    }

    function ErrorIcon({ size = 22 }) {
      return h(
        "svg",
        {
          width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7,
          strokeLinecap: "round", "aria-hidden": "true", focusable: "false", style: { display: "block" },
        },
        h("circle", { cx: 12, cy: 12, r: 9 }),
        h("path", { d: "M12 7.5v5.5" }),
        h("circle", { cx: 12, cy: 16.3, r: 0.9, fill: "currentColor", stroke: "none" })
      )
    }

    function RevealIcon({ size = 16 }) {
      return h(
        "svg",
        {
          width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7,
          strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", focusable: "false", style: { display: "block" },
        },
        h("path", { d: "M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z" }),
        h("path", { d: "M9.5 13.2h5.2" }),
        h("path", { d: "M13 11l2.3 2.2L13 15.4" })
      )
    }

    function shortExt(item) {
      const ext = (item.ext || "").toUpperCase()
      if (ext.length === 0) return "FILE"
      return ext.length > 5 ? ext.slice(0, 5) : ext
    }

    function FileGlyph({ item }) {
      return h(
        "div",
        { className: "ms-glyph", "data-cat": item.category, "aria-hidden": "true" },
        h(
          "svg",
          { className: "ms-glyphDoc", width: 48, height: 48, viewBox: "0 0 48 48", fill: "none", "aria-hidden": "true", focusable: "false" },
          h("path", { d: "M13 6h15l9 9v25a4 4 0 0 1-4 4H13a4 4 0 0 1-4-4V10a4 4 0 0 1 4-4Z" }),
          h("path", { d: "M28 6v9h9" })
        ),
        h("span", { className: "ms-glyphExt" }, shortExt(item))
      )
    }

    function MiniGlyph({ item }) {
      return h("span", { className: "ms-miniGlyph", "data-cat": item.category, "aria-hidden": "true" }, shortExt(item))
    }

    // List view: show a real cover for images and videos; other types keep the type glyph.
    function ListCover({ item }) {
      const [failed, setFailed] = useState(false)
      useEffect(() => {
        setFailed(false)
      }, [item.id])
      const isImage = item.category === "image"
      const isVideo = item.category === "video"
      if ((!isImage && !isVideo) || failed) return h(MiniGlyph, { item })
      return h(
        "span",
        { className: "ms-cover", "aria-hidden": "true" },
        isImage
          ? h("img", {
              className: "ms-coverMedia", src: fileUrl(item), alt: "", loading: "lazy", decoding: "async", draggable: false,
              onError: () => setFailed(true),
            })
          : h(
              React.Fragment,
              null,
              h("video", {
                className: "ms-coverMedia", src: fileUrl(item) + "#t=0.1", muted: true, preload: "metadata", playsInline: true,
                tabIndex: -1, onError: () => setFailed(true),
              }),
              h("span", { className: "ms-coverPlay" }, h(PlayIcon, { size: 13 }))
            )
      )
    }

    function Thumb({ item }) {
      const [failed, setFailed] = useState(false)
      useEffect(() => {
        setFailed(false)
      }, [item.id])
      const isImage = item.category === "image"
      const isVideo = item.category === "video"
      if ((!isImage && !isVideo) || failed) {
        return h("div", { className: "ms-thumb ms-thumbFallback" }, h(FileGlyph, { item }))
      }
      if (isImage) {
        return h(
          "div",
          { className: "ms-thumb" },
          h("img", {
            className: "ms-thumbMedia", src: fileUrl(item), alt: "", loading: "lazy", decoding: "async", draggable: false,
            onError: () => setFailed(true),
          }),
          h("span", { className: "ms-thumbBadge", "aria-hidden": "true" }, shortExt(item))
        )
      }
      return h(
        "div",
        { className: "ms-thumb" },
        h("video", {
          className: "ms-thumbMedia", src: fileUrl(item) + "#t=0.1", muted: true, preload: "metadata", playsInline: true,
          tabIndex: -1, "aria-hidden": "true", onError: () => setFailed(true),
        }),
        h("span", { className: "ms-playOverlay", "aria-hidden": "true" }, h(PlayIcon, { size: 22 })),
        h("span", { className: "ms-thumbBadge", "aria-hidden": "true" }, shortExt(item))
      )
    }

    function accessibleLabel(item) {
      return item.name + ", " + formatTime(item.mtimeMs)
    }

    function ArtifactCard({ item, onOpen, triggerProps }) {
      return h(
        "button",
        { type: "button", className: "ms-card", ...triggerProps, onClick: () => onOpen(item), title: item.name, "aria-label": accessibleLabel(item) },
        h(Thumb, { item }),
        h(
          "div",
          { className: "ms-cardBody" },
          h("span", { className: "ms-name" }, item.name),
          h("time", { className: "ms-time", dateTime: isoTime(item.mtimeMs) }, formatTime(item.mtimeMs))
        )
      )
    }

    function ArtifactRow({ item, onOpen, triggerProps }) {
      return h(
        "button",
        { type: "button", className: "ms-row", ...triggerProps, onClick: () => onOpen(item), title: item.name, "aria-label": accessibleLabel(item) },
        h(ListCover, { item }),
        h("span", { className: "ms-rowName" }, item.name),
        h("time", { className: "ms-rowTime", dateTime: isoTime(item.mtimeMs) }, formatTime(item.mtimeMs))
      )
    }

    function Lightbox({ item, t, onClose }) {
      const closeRef = useRef(null)
      const panelRef = useRef(null)
      const [failed, setFailed] = useState(false)
      const [downloadError, setDownloadError] = useState(false)

      useEffect(() => {
        setFailed(false)
        setDownloadError(false)
      }, [item.id])

      useEffect(() => {
        const previous = typeof document !== "undefined" ? document.activeElement : null
        if (closeRef.current) closeRef.current.focus()
        const onKeyDown = (event) => {
          if (event.key === "Escape") {
            event.preventDefault()
            event.stopPropagation()
            onClose()
            return
          }
          if (event.key !== "Tab" || panelRef.current === null) return
          const focusable = Array.from(panelRef.current.querySelectorAll(
            'button, video[controls], a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
          )).filter((node) => !node.disabled && node.getAttribute("aria-hidden") !== "true")
          if (focusable.length === 0) {
            event.preventDefault()
            return
          }
          const first = focusable[0]
          const last = focusable[focusable.length - 1]
          const active = document.activeElement
          if (event.shiftKey) {
            if (active === first || !panelRef.current.contains(active)) {
              event.preventDefault()
              last.focus()
            }
          } else if (active === last || !panelRef.current.contains(active)) {
            event.preventDefault()
            first.focus()
          }
        }
        document.addEventListener("keydown", onKeyDown, true)
        return () => {
          document.removeEventListener("keydown", onKeyDown, true)
          if (previous && typeof previous.focus === "function") {
            try { previous.focus() } catch (error) { /* the previous element may be gone */ }
          }
        }
      }, [onClose])
      let body
      if (failed) {
        body = h(
          "div",
          { className: "ms-lightboxFallback" },
          h("span", { className: "ms-stateIcon", "aria-hidden": "true" }, h(BrandIcon, { size: 24 })),
          h("p", { className: "ms-lightboxFallbackText" }, t("preview.failed")),
          h(
            "button",
            {
              type: "button",
              className: "ms-btn ms-btnPrimary",
              onClick: () => {
                setDownloadError(false)
                downloadArtifact(item).then(
                  () => { setDownloadError(false) },
                  () => { setDownloadError(true) }
                )
              },
            },
            t("preview.download")
          ),
          downloadError ? h("p", { className: "ms-lightboxFallbackText", role: "alert" }, t("open.failed")) : null
        )
      } else if (item.category === "image") {
        body = h("img", { className: "ms-lightboxImg", src: fileUrl(item), alt: item.name, draggable: false, onError: () => setFailed(true) })
      } else {
        body = h("video", { className: "ms-lightboxVideo", src: fileUrl(item), controls: true, autoPlay: true, playsInline: true, onError: () => setFailed(true) })
      }
      return ReactDOM.createPortal(
        h(
          "div",
          {
            className: "ms-lightbox",
            onMouseDown: (event) => { if (event.target === event.currentTarget) onClose() },
          },
          h(
            "div",
            { ref: panelRef, className: "ms-lightboxPanel", role: "dialog", "aria-modal": "true", "aria-label": item.name },
            h(
              "div",
              { className: "ms-lightboxBar" },
              h("span", { className: "ms-lightboxName", title: item.name }, item.name),
              h(
                "button",
                { ref: closeRef, type: "button", className: "ms-iconBtn", onClick: onClose, "aria-label": t("preview.close"), title: t("preview.close") },
                h(CloseIcon, { size: 18 })
              )
            ),
            h("div", { className: "ms-lightboxBody" }, body)
          )
        ),
        document.body
      )
    }

    function MaterialSpacePage({ t, useContextMenu }) {
      const { getTriggerProps } = useContextMenu()
      const [items, setItems] = useState([])
      const [initialLoading, setInitialLoading] = useState(true)
      const [refreshing, setRefreshing] = useState(false)
      const [error, setError] = useState(false)
      const [truncated, setTruncated] = useState(false)
      const [category, setCategory] = useState("all")
      const [view, setView] = useState("grid")
      const [preview, setPreview] = useState(null)
      const [actionError, setActionError] = useState(null)
      const requestRef = useRef(0)
      const tabRefs = useRef({})

      const load = useCallback(async (manual) => {
        const requestId = ++requestRef.current
        if (manual) {
          setRefreshing(true)
          setActionError(null)
        }
        try {
          const response = await fetch(API_BASE + "/list" + (manual ? "?refresh=1" : ""), {
            cache: "no-store",
            headers: { accept: "application/json" },
          })
          let payload = null
          try { payload = await response.json() } catch (parseError) { payload = null }
          if (!response.ok || !payload || !Array.isArray(payload.items)) throw new Error("invalid response")
          if (requestId !== requestRef.current) return
          setItems(normalizeItems(payload.items))
          setTruncated(payload.truncated === true)
          setError(false)
        } catch (loadError) {
          if (requestId !== requestRef.current) return
          setError(true)
        } finally {
          if (requestId === requestRef.current) {
            setInitialLoading(false)
            setRefreshing(false)
          }
        }
      }, [])

      useEffect(() => {
        load(false)
        return () => { requestRef.current += 1 }
      }, [load])

      const counts = useMemo(() => {
        const result = { all: items.length }
        for (const each of REAL_CATEGORIES) result[each] = 0
        for (const item of items) result[item.category] += 1
        return result
      }, [items])

      const visible = useMemo(
        () => (category === "all" ? items : items.filter((item) => item.category === category)),
        [items, category]
      )

      const openItem = useCallback(async (item) => {
        if (item.category === "image" || item.category === "video") {
          setPreview(item)
          return
        }
        try {
          await downloadArtifact(item)
          setActionError(null)
        } catch (error) {
          setActionError(t("open.failed"))
        }
      }, [t])

      const closePreview = useCallback(() => setPreview(null), [])

      const onTabKeyDown = (event, index) => {
        let nextIndex = null
        if (event.key === "ArrowRight") nextIndex = (index + 1) % CATEGORY_ORDER.length
        else if (event.key === "ArrowLeft") nextIndex = (index - 1 + CATEGORY_ORDER.length) % CATEGORY_ORDER.length
        else if (event.key === "Home") nextIndex = 0
        else if (event.key === "End") nextIndex = CATEGORY_ORDER.length - 1
        if (nextIndex === null) return
        event.preventDefault()
        const nextCategory = CATEGORY_ORDER[nextIndex]
        setCategory(nextCategory)
        const node = tabRefs.current[nextCategory]
        if (node) node.focus()
      }

      const header = h(
        "header",
        { className: "ms-header" },
        h(
          "div",
          { className: "ms-brand" },
          h("div", { className: "ms-brandIcon", "aria-hidden": "true" }, h(BrandIcon, { size: 28 })),
          h(
            "div",
            { className: "ms-heading" },
            h("h1", { className: "ms-title" }, t("title")),
            h("p", { className: "ms-subtitle" }, t("subtitle"))
          )
        ),
        h(
          "div",
          { className: "ms-headerActions" },
          h(
            "button",
            {
              type: "button", className: "ms-btn", onClick: () => load(true), disabled: initialLoading || refreshing,
              "aria-busy": refreshing ? "true" : undefined,
            },
            h(RefreshIcon, { size: 15, spinning: refreshing }),
            refreshing ? t("refreshing") : t("refresh")
          )
        )
      )

      const tabs = h(
        "div",
        { className: "ms-tabs", role: "tablist", "aria-label": t("tabs.label") },
        CATEGORY_ORDER.map((each, index) => {
          const active = category === each
          return h(
            "button",
            {
              key: each,
              ref: (node) => { tabRefs.current[each] = node },
              id: "ms-tab-" + each,
              type: "button",
              role: "tab",
              className: "ms-tab" + (active ? " ms-tabActive" : ""),
              "aria-selected": active,
              "aria-controls": "ms-panel",
              tabIndex: active ? 0 : -1,
              onClick: () => setCategory(each),
              onKeyDown: (event) => onTabKeyDown(event, index),
            },
            h("span", null, t("cat." + each)),
            h("span", { className: "ms-tabCount" }, String(counts[each]))
          )
        })
      )

      const viewSwitch = h(
        "div",
        { className: "ms-viewSwitch", role: "group", "aria-label": t("view.label") },
        [
          { id: "grid", label: t("view.grid"), icon: h(GridIcon, { size: 15 }) },
          { id: "list", label: t("view.list"), icon: h(ListIcon, { size: 15 }) },
        ].map((option) => h(
          "button",
          {
            key: option.id,
            type: "button",
            className: "ms-viewBtn" + (view === option.id ? " ms-viewBtnActive" : ""),
            onClick: () => setView(option.id),
            "aria-pressed": view === option.id,
            title: option.label,
            "aria-label": option.label,
          },
          option.icon,
          h("span", null, option.label)
        ))
      )

      const toolbar = h(
        "div",
        { className: "ms-toolbar" },
        tabs,
        h(
          "div",
          { className: "ms-tools" },
          items.length > 0 ? h("span", { className: "ms-total" }, t("total", { count: visible.length })) : null,
          viewSwitch
        )
      )

      const stateBox = (iconNode, titleText, bodyText, actionNode, role) => h(
        "div",
        { className: "ms-state", role: role === undefined ? undefined : role },
        iconNode === null ? null : h("span", { className: "ms-stateIcon", "aria-hidden": "true" }, iconNode),
        h("h2", { className: "ms-stateTitle" }, titleText),
        h("p", { className: "ms-stateText" }, bodyText),
        actionNode === undefined || actionNode === null ? null : h("div", { className: "ms-stateActions" }, actionNode)
      )

      const retryButton = (primary) => h(
        "button",
        { type: "button", className: "ms-btn" + (primary ? " ms-btnPrimary" : ""), onClick: () => load(true), disabled: refreshing },
        refreshing ? t("refreshing") : t("retry")
      )

      let content = null
      if (initialLoading) {
        content = h(
          "div",
          { className: "ms-state", role: "status", "aria-live": "polite" },
          h("span", { className: "ms-spinner", "aria-hidden": "true" }),
          h("h2", { className: "ms-stateTitle" }, t("loading")),
          h("p", { className: "ms-stateText" }, t("loadingHint"))
        )
      } else if (error && items.length === 0) {
        content = stateBox(h(ErrorIcon, { size: 22 }), t("error.title"), t("error.body"), retryButton(true), "alert")
      } else {
        content = h(
          React.Fragment,
          null,
          actionError !== null
            ? h(
                "div",
                { className: "ms-banner", role: "alert" },
                h("span", { className: "ms-bannerText" }, actionError),
                h("button", { type: "button", className: "ms-btn", onClick: () => setActionError(null) }, t("dismiss"))
              )
            : null,
          error
            ? h(
                "div",
                { className: "ms-banner", role: "alert" },
                h("span", { className: "ms-bannerText" }, t("error.banner")),
                retryButton(false)
              )
            : null,
          truncated ? h("div", { className: "ms-notice", role: "status" }, t("truncated")) : null,
          visible.length === 0
            ? (items.length === 0
                ? stateBox(h(BrandIcon, { size: 24 }), t("empty.title"), t("empty.body"), h("button", { type: "button", className: "ms-btn ms-btnPrimary", onClick: () => load(true), disabled: refreshing }, h(RefreshIcon, { size: 15, spinning: refreshing }), refreshing ? t("refreshing") : t("refresh")))
                : stateBox(h(BrandIcon, { size: 24 }), t("empty.filterTitle"), t("empty.filterBody"), null))
            : (view === "grid"
                ? h("div", { className: "ms-grid" }, visible.map((item) => h(ArtifactCard, { key: item.id, item, onOpen: openItem, triggerProps: getTriggerProps(() => artifactTarget(item)) })))
                : h("div", { className: "ms-list" }, visible.map((item) => h(ArtifactRow, { key: item.id, item, onOpen: openItem, triggerProps: getTriggerProps(() => artifactTarget(item)) }))))
        )
      }

      return h(
        React.Fragment,
        null,
        h("style", { "data-plugin": "dsh-material-space" }, CSS),
        h(
          "div",
          {
            className: "ms-page",
            inert: preview === null ? undefined : true,
            "aria-hidden": preview === null ? undefined : "true",
          },
          h(
            "div",
            { className: "ms-shell" },
            header,
            toolbar,
            h("div", { id: "ms-panel", role: "tabpanel", "aria-labelledby": "ms-tab-" + category }, content),
            h("p", { className: "ms-footerNote" }, t("footer.note"))
          )
        ),
        preview === null ? null : h(Lightbox, { item: preview, t, onClose: closePreview })
      )
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), "material-space: dictionaries")
      const t = ctx.locale.bind(NS)
      ctx.slots.inject("sidebar.panellist", () => ctx.slots.register(
        {
          name: "sidebar.panellist",
          id: "material-space",
          order: 40,
          label: () => t("nav"),
          locale: NS,
        },
        SidebarIcon
      ))
      ctx.slots.inject("main", () => ctx.slots.register(
        {
          name: "main",
          key: "material-space",
          locale: NS,
          inject: () => ({ t }),
        },
        MaterialSpacePage
      ))
      ctx.slots.inject("contextMenu.icon", () => ctx.slots.register(
        { name: "contextMenu.icon", key: "material-space.folder" },
        RevealIcon
      ))
      ctx.effect(() => ctx.contextMenus.register({
        id: "material-space.reveal",
        target: "material-space.artifact",
        order: 50,
        resolve: (target) => [{
          id: "reveal",
          icon: { key: "material-space.folder" },
          label: t("context.reveal"),
          failureLabel: t("context.revealFailed"),
          run: () => revealArtifact(target.id),
        }],
      }), "material-space: context menu")
    }

    return {
      name: "material-space",
      inject: ["slots", "locale", "contextMenus"],
      apply,
    }
  },
})
