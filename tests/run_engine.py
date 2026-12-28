#!/usr/bin/env python3
"""The rules and sync tests under the name the app's checks (games-ios/tools/check_all.sh) look for. Same as tests/run.py."""
import os, subprocess, sys
sys.exit(subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'run.py')]).returncode)
