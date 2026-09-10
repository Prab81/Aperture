"""
Synthesises one line of the demo script.

Two engines:

  edge   Microsoft Azure neural voices via edge-tts. 48 kHz, natural prosody,
         and — the reason it wins for this pitch — genuine en-AU voices.
         Requires network. The text is sent to Microsoft's Read Aloud service,
         so it is fine for a sales script and not for anything confidential.

  local  Windows OneCore voices via tools/tts.ps1. 16 kHz, offline, noticeably
         more synthetic. Kept as the fallback for an air-gapped machine.

  py -3.10 tools/tts.py --text "..." --voice en-AU-NatashaNeural --out a.mp3 --rate=-4%

  Note the = on --rate: a value like -4% starts with a dash and argparse
  will otherwise read it as another option.
"""
import argparse
import asyncio
import subprocess
import sys
from pathlib import Path

VOICES = {
    # Australian neural — the default pair for this deck
    "mara": "en-AU-NatashaNeural",
    "theo": "en-AU-WilliamMultilingualNeural",
}


async def edge(text: str, voice: str, out: Path, rate: str, pitch: str) -> None:
    import edge_tts
    comm = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch)
    await comm.save(str(out))


def local(text: str, voice: str, out: Path, rate: int) -> None:
    ps = Path(__file__).with_name("tts.ps1")
    subprocess.run(
        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(ps),
         "-Text", text, "-Voice", voice, "-Out", str(out), "-Rate", str(rate)],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
    )


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--text", required=True)
    p.add_argument("--voice", required=True)
    p.add_argument("--out", required=True, type=Path)
    p.add_argument("--engine", default="edge", choices=["edge", "local"])
    p.add_argument("--rate", default="-4%")
    p.add_argument("--pitch", default="+0Hz")
    a = p.parse_args()

    a.out.parent.mkdir(parents=True, exist_ok=True)
    try:
        if a.engine == "edge":
            asyncio.run(edge(a.text, a.voice, a.out, a.rate, a.pitch))
        else:
            local(a.text, a.voice, a.out, int(str(a.rate).rstrip("%")))
    except Exception as exc:                       # noqa: BLE001
        print(f"tts failed ({a.engine}): {exc}", file=sys.stderr)
        return 1
    return 0 if a.out.exists() and a.out.stat().st_size > 512 else 1


if __name__ == "__main__":
    raise SystemExit(main())
