"""Local CLI wrapper for shared native Renfo capture evidence exporter."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/"ci_scripts"))
from renfo_capture_evidence import *
if __name__=="__main__":main()
