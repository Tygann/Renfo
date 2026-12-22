"""Local compatibility entry point for the Xcode Cloud portable capture bridge."""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "ci_scripts"))
from renfo_capture_bridge import CONFIG, run, write_config

if __name__=="__main__": run(*sys.argv[1:])
