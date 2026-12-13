"""Generate local NVIDIA test streams, never required by the extension."""
import subprocess
from pathlib import Path

root = Path(__file__).resolve().parents[1] / ".work"
root.mkdir(exist_ok=True)
for label, size, codec, depth, rate in [
    ("avc60","1920x1080","h264",8,"9M"),
    ("hevc60","1920x1080","hevc",8,"7M"),
    ("uhd60","3840x2160","hevc",8,"20M"),
    ("uhd10","3840x2160","hevc",10,"20M"),
]:
    print(label,flush=True)
    params = ["-tag:v","hvc1"] if codec=="hevc" else []
    if depth==10:
        params += ["-profile:v","main10"]
    subprocess.run([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-f", "lavfi",
        "-i", f"testsrc2=s={size}:r=60:d=10", "-an", "-c:v", codec + "_nvenc", "-preset", "p1",
        "-pix_fmt", "p010le" if depth==10 else "yuv420p", *params, "-g", "60", "-b:v", rate,
        "-movflags", "+faststart", str(root / (label+".mp4"))
    ],check=True)
