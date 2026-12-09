#!/usr/bin/env python3
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HELPER_PATH = Path(__file__).resolve().parent.parent / "helpers" / "core_monitor.py"
spec = importlib.util.spec_from_file_location("core_monitor", HELPER_PATH)
assert spec and spec.loader
CM = importlib.util.module_from_spec(spec)
spec.loader.exec_module(CM)


class CoreMonitorTest(unittest.TestCase):
    def test_parse_proc_stat_and_delta_percent(self) -> None:
        s1 = (
            "cpu  100 0 100 800 0 0 0 0 0 0\n"
            "cpu0 50 0 50 400 0 0 0 0 0 0\n"
            "cpu1 50 0 50 400 0 0 0 0 0 0\n"
        )
        s2 = (
            "cpu  150 0 150 900 0 0 0 0 0 0\n"
            "cpu0 90 0 60 450 0 0 0 0 0 0\n"
            "cpu1 60 0 90 450 0 0 0 0 0 0\n"
        )
        t1, c1 = CM.parse_proc_stat(s1)
        t2, c2 = CM.parse_proc_stat(s2)
        self.assertEqual(len(c1), 2)
        self.assertAlmostEqual(CM.cpu_delta_percent(t1, t2), 50.0, places=1)
        self.assertAlmostEqual(CM.cpu_delta_percent(c1[0], c2[0]), 50.0, places=1)

    def test_parse_meminfo_computes_ram_and_swap(self) -> None:
        raw = (
            "MemTotal:       16000000 kB\n"
            "MemFree:         2000000 kB\n"
            "MemAvailable:    8000000 kB\n"
            "Buffers:          500000 kB\n"
            "Cached:          2500000 kB\n"
            "SReclaimable:     500000 kB\n"
            "SwapTotal:       4000000 kB\n"
            "SwapFree:        3000000 kB\n"
        )
        mem = CM.parse_meminfo(raw)
        self.assertAlmostEqual(mem["percent"], 50.0, places=1)
        self.assertEqual(mem["totalBytes"], 16000000 * 1024)
        self.assertEqual(mem["usedBytes"], 8000000 * 1024)
        self.assertAlmostEqual(mem["swapPercent"], 25.0, places=1)

    def test_synthetic_proc_and_sys_telemetry_and_process_grouping(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            proc = root / "proc"
            sysfs = root / "sys"
            (proc / "net").mkdir(parents=True)
            (proc / "101").mkdir()
            (proc / "102").mkdir()
            (proc / "201").mkdir()

            (proc / "cpuinfo").write_text("model name\t: Test Ryzen 9 7950X\n")
            (proc / "stat").write_text("cpu 100 0 100 800 0 0 0 0 0 0\ncpu0 100 0 100 800 0 0 0 0 0 0\n")
            (proc / "meminfo").write_text("MemTotal: 10000000 kB\nMemAvailable: 4000000 kB\nSwapTotal: 0 kB\nSwapFree: 0 kB\n")
            (proc / "loadavg").write_text("1.25 0.90 0.55 2/300 500\n")
            (proc / "uptime").write_text("7265.42 12000.00\n")
            (proc / "net" / "route").write_text("Iface\tDestination\tGateway\tFlags\tRefCnt\tUse\tMetric\tMask\nwlan0\t00000000\t0101A8C0\t0003\t0\t0\t600\t00000000\n")
            (proc / "net" / "dev").write_text("Inter-|\n face |\n  lo: 10 0 0 0 0 0 0 0 10 0 0 0 0 0 0 0\n  wlan0: 50000 0 0 0 0 0 0 0 10000 0 0 0 0 0 0 0\n")
            (proc / "diskstats").write_text(" 259 0 nvme0n1 10 0 200 0 10 0 400 0 0 0 0\n")

            # Two Chromium processes + one Firefox process
            def make_stat(pid: int, name: str, utime: int, stime: int, rss: int) -> str:
                fields = ["0"] * 22
                fields[11] = str(utime)
                fields[12] = str(stime)
                fields[21] = str(rss)
                return f"{pid} ({name}) S " + " ".join(fields) + "\n"

            (proc / "101" / "stat").write_text(make_stat(101, "chromium", 10, 5, 50000))
            (proc / "102" / "stat").write_text(make_stat(102, "chromium-gpu", 20, 5, 30000))
            (proc / "201" / "stat").write_text(make_stat(201, "firefox", 5, 5, 40000))

            # Synthetic hwmon + battery + amdgpu
            hw0 = sysfs / "class" / "hwmon" / "hwmon0"
            hw0.mkdir(parents=True)
            (hw0 / "name").write_text("k10temp\n")
            (hw0 / "temp1_label").write_text("Tctl\n")
            (hw0 / "temp1_input").write_text("61500\n")

            bat = sysfs / "class" / "power_supply" / "BAT0"
            bat.mkdir(parents=True)
            (bat / "type").write_text("Battery\n")
            (bat / "capacity").write_text("78\n")
            (bat / "status").write_text("Discharging\n")
            (bat / "power_now").write_text("-9500000\n")

            gpu_dev = sysfs / "class" / "drm" / "card0" / "device"
            gpu_dev.mkdir(parents=True)
            (gpu_dev / "gpu_busy_percent").write_text("37\n")
            (gpu_dev / "mem_info_vram_used").write_text(str(2 * 1024**3) + "\n")
            (gpu_dev / "mem_info_vram_total").write_text(str(8 * 1024**3) + "\n")

            col = CM.TelemetryCollector(str(proc), str(sysfs))
            col.sample("open", {"cpu", "ram", "gpu", "temp", "net", "disk", "power"})

            # Advance ticks for second sample
            (proc / "stat").write_text("cpu 160 0 140 900 0 0 0 0 0 0\ncpu0 160 0 140 900 0 0 0 0 0 0\n")
            (proc / "101" / "stat").write_text(make_stat(101, "chromium", 40, 15, 50000))
            (proc / "102" / "stat").write_text(make_stat(102, "chromium-gpu", 50, 15, 30000))
            (proc / "201" / "stat").write_text(make_stat(201, "firefox", 15, 10, 40000))
            snap = col.sample("open", {"cpu", "ram", "gpu", "temp", "net", "disk", "power"})

            self.assertTrue(snap["ok"])
            self.assertAlmostEqual(snap["cpu"]["percent"], 50.0, places=1)
            self.assertEqual(snap["cpu"]["model"], "Test Ryzen 9 7950X")
            self.assertAlmostEqual(snap["ram"]["percent"], 60.0, places=1)
            self.assertTrue(snap["gpu"]["available"])
            self.assertEqual(snap["gpu"]["percent"], 37.0)
            self.assertTrue(snap["temp"]["available"])
            self.assertAlmostEqual(snap["temp"]["primaryC"], 61.5, places=1)
            self.assertTrue(snap["power"]["available"])
            self.assertAlmostEqual(snap["power"]["watts"], 9.5, places=1)
            self.assertEqual(snap["power"]["batteryPercent"], 78)

            grouped = {g["name"]: g for g in snap["processes"]["groupedByMem"]}
            self.assertIn("Chromium", grouped)
            self.assertEqual(grouped["Chromium"]["count"], 2)
            self.assertGreater(grouped["Chromium"]["cpuPercent"], 0.0)

    def test_live_once_and_stream_eof_exit(self) -> None:
        proc = subprocess.run(
            [sys.executable, str(HELPER_PATH), "--once", "--open"],
            capture_output=True,
            text=True,
            timeout=10,
            check=True,
        )
        data = json.loads(proc.stdout.strip())
        self.assertTrue(data["ok"])
        self.assertGreater(data["ram"]["totalBytes"], 0)
        self.assertGreaterEqual(data["cpu"]["coreCount"], 1)

        # Streaming mode must emit initial snapshot and exit cleanly when stdin closes
        stream = subprocess.run(
            [sys.executable, str(HELPER_PATH), "--stream"],
            input='{"cmd":"quit"}\n',
            capture_output=True,
            text=True,
            timeout=10,
            check=True,
        )
        first = json.loads(stream.stdout.strip().splitlines()[0])
        self.assertTrue(first["ok"])


if __name__ == "__main__":
    unittest.main()
