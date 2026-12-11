# CoreLens

A customizable, low-overhead system monitor for `omarchy-shell`. Pick any combination of live metrics for the top bar—rendered as **radial rings**, **hairline load bars**, **30-second sparklines**, **vertical gauges**, or **compact icon readouts**—and open a 3-tab telemetry, process, and live bar-studio dashboard on click.

![CoreLens preview](preview.png)

## Features

- **5 switchable top-bar visual styles (zero-jitter, theme-aware):**
  - **Rings** *(default)* — mini radial arc rings with centered metric glyphs and crisp tabular values
  - **Hairline** — icon + figure with each metric's own 2px progress underline
  - **Spark** — live 30-second scrolling micro-sparklines beside each value
  - **Gauges** — ultra-compact vertical load meters for minimal bar footprint
  - **Compact** — tight Nerd Font icons and clean figures (no padded letter labels)
- **Multi-source bar picker & live reorder:** Enable any combination of **CPU**, **RAM** (`%` or `GiB`), **GPU**, **Temperature**, **Network**, **Disk I/O**, and **Power** directly in the **Bar** tab (or right-click the bar widget) and reorder them with `‹` / `›`. Changes persist straight into `~/.config/omarchy/shell.json`.
- **Overview dashboard:** Hero radial gauges, an interactive 2-minute multi-series history chart with hover scrub, a live per-core activity grid, network & disk throughput, swap/power status, and `hwmon` thermal sensors.
- **Processes tab (guarded app control):** Top CPU and RAM consumers with one-click **Group by app** rollup (`×N`), stdin-safe **Copy PID**, guarded **End app / End process** (`SIGTERM` or optional `SIGKILL`) behind a pinned confirmation banner (protected OS, compositor, shell, audio, keyring, and session processes are locked), and a one-click **Open `btop`** shortcut (`B` or middle-click).
- **Low overhead & universal hardware support:** A single Python 3 stdlib worker reads `/proc` and `/sys` directly (Intel, AMD, ARM/Snapdragon, and optional `nvidia-smi`), slows down when closed, skips process scanning while hidden, and exits automatically with the shell.
- **Localized & private:** Ships in **7 languages** (`en`, `da`, `de`, `es`, `fr`, `ja`, `pt-BR`), adapts live to dark/light Omarchy themes, vertical/transparent bars, and `omarchy toggle animations`. Zero network requests, runs strictly as your user with no elevated privileges.

## Dependencies

All required dependencies ship with a standard Omarchy installation:

- `python3` — `/proc` and `/sys` telemetry and guarded user-process worker (stdlib only)
- `wl-clipboard` (`wl-copy`) *(optional)* — copies PIDs over stdin from the Processes tab
- `btop` *(optional)* — launched on middle-click or `B`

## Installation

```bash
omarchy plugin add https://github.com/yanntalhouarne/omarchy-core-lens.git --enable --section right
```

Or install from a local copy (without symlinks):

```bash
omarchy plugin validate ./omarchy-core-lens
cp -r ./omarchy-core-lens ~/.config/omarchy/plugins/io.github.yanntalhouarne.core-lens
omarchy-shell shell rescanPlugins
omarchy plugin enable io.github.yanntalhouarne.core-lens --section right
```

## Usage & Shortcuts

| Action / Key | Behavior |
| --- | --- |
| **Left-click bar widget** | Toggle the CoreLens dashboard |
| **Right-click bar widget** | Jump straight to the **Bar** live customizer tab |
| **Middle-click bar widget** | Open or focus `btop` |
| `1` / `2` / `3` | Switch between **Overview**, **Processes**, and **Bar** tabs |
| `R` / `B` / `Esc` | Refresh now / Open `btop` / Close popup |

## Configuration

Customize visually in the **Bar** tab or in `~/.config/omarchy/shell.json`:

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `barStyle` | `enum` | `"rings"` | `"rings"`, `"hairline"`, `"spark"`, `"gauges"`, or `"compact"` |
| `barMetrics` | `string` | `"cpu,ram"` | Comma-separated ordered sources: `cpu,ram,gpu,temp,net,disk,power` |
| `ramDisplay` | `enum` | `"percent"` | `"percent"` (`46%`) or `"gib"` (`7.4G`) |
| `quietMode` | `boolean` | `false` | Dim idle bar metrics until hovered or above thresholds |
| `warnPercent` | `integer` | `75` | Warning threshold (`50–95`) |
| `critPercent` | `integer` | `90` | Critical threshold (`60–100`) |
| `closedRefreshSec` | `integer` | `3` | Polling interval while popup is closed (`1–30` s) |
| `openRefreshSec` | `integer` | `2` | Polling interval while popup is open (`1–10` s) |
| `networkInterface` | `string` | `""` | Override default-route network interface |

## Development & Verification

```bash
omarchy plugin validate .
node --test tests/core_model_test.mjs
python3 -m unittest discover -s tests -p "*_test.py" -v
omarchy agent look plugin . --set demoMode=true
```

## Updating & Removal

```bash
omarchy plugin update io.github.yanntalhouarne.core-lens
omarchy plugin disable io.github.yanntalhouarne.core-lens
```

## License

MIT — see [LICENSE](LICENSE).
