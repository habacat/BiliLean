"""Recreate equivalent local clips for the decoder benchmark. No network access."""
from pathlib import Path
import subprocess

dest = Path(__file__).resolve().parents[1] / ".work"
dest.mkdir(exist_ok=True)
for key, encoder in {
    "avc": "libx264 -preset ultrafast -threads 3 -crf 22",
    "hevc": "libx265 -preset ultrafast -x265-params pools=2:frame-threads=1:log-level=error -tag:v hvc1 -crf 25",
    "av1": "libaom-av1 -usage realtime -cpu-used 8 -threads 3 -row-mt 1 -tiles 2x2 -crf 33 -b:v 0",
}.items():
    subprocess.run([
        "ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i",
        "testsrc2=size=1920x1080:rate=30:duration=7", "-an", "-pix_fmt", "yuv420p",
        "-g", "30", "-c:v", *encoder.split(), "-movflags", "+faststart", str(dest / f"{key}.mp4")
    ], check=True)
