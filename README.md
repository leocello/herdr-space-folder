# space-folder: new space in a chosen folder, for Herdr

A [Herdr](https://herdr.dev) app mod that opens a new space in a folder you pick.
Herdr's own **New space** starts in the focused terminal's folder; this asks where
the space should start instead.

## Install

```sh
git clone git@github.com:leocello/herdr-space-folder.git ~/.config/herdr-app/mods/space-folder
herdr-app check ~/.config/herdr-app/mods/space-folder
```

Herdr loads mods on the fly. Open it from the command palette (Ctrl+Shift+P) →
**New space in folder…**.

## Use

A popup with a search box and a list of folders:

- **Type words** to filter the suggestions. They come in this order: folders of open
  spaces, recently closed spaces (from Herdr's `view.json`, if the folder still
  exists), then projects up to two levels inside `~/Projects` and `~/Work`.
- **Type a path** starting with `~` or `/` to browse it: the rows become its folders.
  A name that doesn't exist yet is still offered and checked when you press Enter.
- **↑/↓** select, **Tab** completes the selected folder into the box (to go inside
  it), **Enter** opens a new space there, **Esc** closes.
- The last row, **Browse…**, opens the system's folder picker.

New spaces are always made on this computer (`space.new` with `machine: ""`).

## Configure

At the top of `main.js`:

| Constant | Default | |
|---|---|---|
| `ROOTS` | `["~/Projects", "~/Work"]` | Where projects are looked for (two levels deep, symlinks followed). |
| `SKIP` | `["node_modules", "vendor"]` | Folder names never listed. Hidden folders are skipped too. |
| `VISIBLE` | `12` | Rows shown at once. |

## No keybinding

It isn't bound to a key, because adding one means editing
`~/.config/herdr-app/keys.json`, which stops Herdr from upgrading its default
shortcuts there. To bind it anyway, add an entry like
`"ctrl-alt-n": "mod.open:space-folder"` to that file.

## What it runs

`find` (to list folders, 4s timeout) and `test -d`. It reads `view.json` in the
Herdr app folder and writes nothing. No network.
