// New space in a folder you choose (Herdr's own "New space" starts in the focused
// terminal's folder). Palette → "New space in folder…".
//
// - Type words to filter the suggestions: folders of open spaces, recently closed spaces
//   (view.json's "recent", if the folder still exists), then projects up to two levels
//   inside ~/Projects and ~/Work (ROOTS).
// - Type a path (starting with ~ or /) to browse it: the rows are its folders.
// - ↑/↓ select, Tab completes the selected folder into the input (to go inside it),
//   Enter opens a new space in the selected folder, Esc leaves.
// - The last row, "Browse…", opens the system's folder picker.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { spaces, run, exec, home, appHome, readTextFile, theme, props, closeOverlay, pickFolder } from "herdr";

const ROOTS = ["~/Projects", "~/Work"];
const SKIP = ["node_modules", "vendor"];
const VISIBLE = 12;
const ICON = (name) => `mods/space-folder/${name}.svg`;

const expand = (p) => (p === "~" ? home() : p.startsWith("~/") ? home() + p.slice(1) : p);
const tilde = (p) => (p === home() ? "~" : p.startsWith(home() + "/") ? "~" + p.slice(home().length) : p);
const isPath = (q) => q.startsWith("~") || q.startsWith("/");
const base = (p) => p.replace(/\/+$/, "").split("/").pop() || "/";
const trim = (p) => (p.length > 1 ? p.replace(/\/+$/, "") : p);

// Folders under dir (full paths), not hidden, depth levels down.
async function folders(dir, depth = 1) {
  const prune = ["(", "-name", ".*", ...SKIP.flatMap((n) => ["-o", "-name", n]), ")", "-prune", "-o"];
  try {
    const r = await exec("find", ["-L", dir, "-mindepth", "1", "-maxdepth", String(depth), ...prune, "-type", "d", "-print"], { timeout: 4000 });
    return r.stdout.split("\n").filter(Boolean).sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

export default class SpaceFolder extends View {
  init(_props, cx) {
    this.query = "";
    this.at = 0;
    this.error = null;
    this.listed = {}; // dir → its folders (path mode)
    this.projects = [];
    this.recent = [];
    this.input = InputState.new({ placeholder: "Search projects, or type a path: ~/Projects/…" });
    this.input.on("change", (_e, cx) => {
      this.query = this.input.value();
      this.at = 0;
      this.error = null;
      this.list(cx);
      cx.notify();
    });
    this.input.on("submit", (_e, cx) => this.go(this.rows()[this.at], cx));
    this.input.focus();
    cx.timer.after(600, () => this.input.focus());
    this.handle = cx.focus_handle();
    cx.spawn(async (cx) => {
      const found = await Promise.all(ROOTS.map((r) => folders(expand(r), 2)));
      this.projects = found.flat();
      cx.notify();
    });
    cx.spawn(async (cx) => {
      try {
        const seen = JSON.parse(await readTextFile(`${appHome()}/view.json`)).recent ?? [];
        for (const r of seen) {
          if (!r?.folder || this.recent.some((x) => x.path === r.folder)) continue;
          const there = await exec("test", ["-d", r.folder]).then((x) => x.code === 0, () => false);
          if (there) this.recent.push({ kind: "folder", path: r.folder, note: r.name ? `recent: ${r.name}` : "recent" });
        }
      } catch {}
      cx.notify();
    });
  }

  close() {
    closeOverlay(props().overlay);
  }

  // Path mode: the folder being browsed, and the start of the name typed after it.
  browsing() {
    const q = this.query.trim();
    if (!isPath(q)) return null;
    const cut = q.lastIndexOf("/");
    if (cut < 0) return { dir: expand("~"), shown: "~/", prefix: "" }; // just "~"
    const shown = q.slice(0, cut + 1);
    return { dir: trim(expand(shown)) || "/", shown, prefix: q.slice(cut + 1).toLowerCase() };
  }

  list(cx) {
    const b = this.browsing();
    if (!b || b.dir in this.listed) return;
    this.listed[b.dir] = null; // listing
    cx.spawn(async (cx) => {
      this.listed[b.dir] = await folders(b.dir, 1);
      cx.notify();
    });
  }

  rows() {
    const browse = { kind: "browse" };
    const b = this.browsing();
    if (b) {
      const inside = (this.listed[b.dir] ?? []).filter((p) => base(p).toLowerCase().startsWith(b.prefix));
      const rows = [];
      // "~/Projects/" itself, so Enter right after completing opens it.
      if (!b.prefix) rows.push({ kind: "folder", path: b.dir, note: "this folder" });
      // A typed name that matches nothing listed (yet): still offer it, checked on Enter.
      else if (!inside.length) rows.push({ kind: "folder", path: trim(expand(this.query.trim())), note: this.listed[b.dir] === null ? "…" : "not found" });
      return [...rows, ...inside.map((path) => ({ kind: "folder", path })), browse];
    }

    const open = [];
    for (const s of spaces()) {
      if (s.machine || !s.folder || open.some((r) => r.path === s.folder)) continue;
      open.push({ kind: "folder", path: s.folder, note: `open: ${s.name}` });
    }
    for (const r of this.recent) if (!open.some((o) => o.path === r.path)) open.push(r);
    const all = [...open, ...this.projects.filter((p) => !open.some((r) => r.path === p)).map((path) => ({ kind: "folder", path }))];
    const words = this.query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [...all, browse];
    const score = (r) => {
      const name = base(r.path).toLowerCase();
      const q = words[words.length - 1];
      return (name === q ? 0 : name.startsWith(q) ? 1 : name.includes(q) ? 2 : 3) * 1000 + tilde(r.path).length;
    };
    const hits = all.filter((r) => words.every((w) => tilde(r.path).toLowerCase().includes(w)));
    return [...hits.sort((a, b) => score(a) - score(b)), browse];
  }

  complete(r) {
    if (r?.kind !== "folder") return;
    const text = tilde(r.path) === "/" ? "/" : tilde(r.path) + "/";
    this.input.set_value(text);
    this.input.set_selected_range({ start: text.length, end: text.length });
    this.query = text;
    this.at = 0;
    this.error = null;
  }

  go(r, cx) {
    if (!r) return;
    if (r.kind === "browse") {
      cx.spawn(async () => {
        const picked = await pickFolder({ prompt: "Folder for the new space" });
        if (picked) this.open(picked);
      });
      return;
    }
    cx.spawn(async (cx) => {
      const ok = await exec("test", ["-d", r.path]).then((x) => x.code === 0, () => false);
      if (ok) return this.open(r.path);
      this.error = `No such folder: ${tilde(r.path)}`;
      cx.notify();
    });
  }

  open(folder) {
    this.close();
    run("space.new", { folder, machine: "" });
  }

  render() {
    const t = theme();
    const rows = this.rows();
    this.at = Math.max(0, Math.min(this.at, rows.length - 1));
    const first = Math.max(0, Math.min(this.at - VISIBLE + 1, rows.length - VISIBLE));
    const loading = !this.browsing() && !this.projects.length;

    const row = (r, i) => {
      const on = i === this.at;
      const line = h_flex().id(`sf-${i}`).mx(4).px(10).h(32).flex_none().rounded(7).gap(10).items_center().cursor_pointer()
        .when(on, (el) => el.bg(t.hover)).hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => this.go(r, cx));
      if (r.kind === "browse") {
        return line.mt(4).text_color(t.muted)
          .child(svg(ICON("folder-plus")).size(14).flex_none().text_color(t.dim))
          .child(div().flex_1().child("Browse…"))
          .child(div().text_size(11).text_color(t.dim).child("system folder picker"));
      }
      const shown = tilde(r.path);
      const name = base(shown);
      const parent = shown.length > name.length ? shown.slice(0, shown.length - name.length) : "";
      return line
        .child(svg(ICON("folder")).size(14).flex_none().text_color(r.note?.startsWith("open") ? t.accent : t.dim))
        .child(h_flex().flex_1().min_w(0).truncate()
          .child(div().text_color(t.dim).child(parent))
          .child(div().text_color(t.foreground).font_medium().child(name === "~" ? "~" : name)))
        .when(Boolean(r.note), (el) => el.child(div().flex_none().text_size(11).text_color(r.note === "not found" ? t.ansi1 : t.dim).child(r.note)));
    };

    return v_flex()
      .id("space-folder")
      .track_focus(this.handle)
      .w_full()
      .min_h(0)
      .p(18)
      .gap(10)
      .bg(t.popover)
      .text_size(13)
      .on_key_down((e, cx) => {
        const k = e.key;
        if (k === "escape") return this.close();
        if (k === "down") this.at = (this.at + 1) % rows.length;
        else if (k === "up") this.at = (this.at + rows.length - 1) % rows.length;
        else if (k === "tab") { this.complete(rows[this.at]); this.list(cx); }
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(h_flex().items_center()
        .child(div().flex_1().text_size(15).font_semibold().text_color(t.foreground).child("New space in…"))
        .child(div().id("sf-esc").px(6).py(2).rounded(5).text_size(11).text_color(t.dim).cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(() => this.close()).child("Esc")))
      .child(h_flex().h(36).flex_none().px(10).gap(8).items_center().rounded(9).border_1().border_color(t.accent).bg(t.background)
        .child(svg(ICON("search")).size(15).text_color(t.dim))
        .child(Input.new(this.input).flex_1().h_full().text_size(12.8).text_color(t.foreground)))
      .when(Boolean(this.error), (el) => el.child(div().px(10).text_size(12).text_color(t.ansi1).child(this.error)))
      .child(v_flex().flex_1().min_h(0).overflow_hidden()
        .when(loading, (el) => el.child(div().px(14).py(6).text_size(12).text_color(t.dim).child("Looking for projects…")))
        .children(rows.slice(first, first + VISIBLE).map((r, j) => row(r, first + j))))
      .child(div().text_size(11).text_color(t.dim).child("↑↓ select · Tab go inside · Enter new space · Esc close"));
  }
}
