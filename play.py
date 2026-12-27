"""New Legendary Bot - Play Command Module
Supports searching and downloading audio for WhatsApp bot integration.
"""
import os
import sys
import subprocess

def get_audio(query: str):
    """Downloads audio for a given query using yt-dlp."""
    output_template = "/tmp/%(title)s.%(ext)s"
    cmd = [
        "yt-dlp",
        "-x",
        "--audio-format", "mp3",
        "--audio-quality", "0",
        "-o", output_template,
        f"ytsearch1:{query}"
    ]
    env = os.environ.copy()
    ffmpeg_bin = "/root/.hermes/tools/ffmpeg-9.0.1-linux-x64/bin"
    if ffmpeg_bin not in env.get("PATH", ""):
        env["PATH"] = ffmpeg_bin + ":" + env.get("PATH", "")

    result = subprocess.run(cmd, capture_output=True, text=True, env=env)
    if result.returncode != 0:
        raise RuntimeError(f"Download failed: {result.stderr}")
    return result.stdout

if __name__ == "__main__":
    if len(sys.argv) > 1:
        q = " ".join(sys.argv[1:])
        print(f"Fetching audio for: {q}")
        try:
            get_audio(q)
            print("Successfully processed audio request.")
        except Exception as e:
            print(f"Error: {e}")
            sys.exit(1)
    else:
        print("New Legendary Bot Play module loaded.")
