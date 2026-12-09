"""Builds a .schem with mattbatwings' schematic.py (test-only).

Usage: python make_schem.py <dir containing schematic.py> <file.mc> <name>
Writes <name>.schem into the current directory.
"""

import importlib.util
import os
import sys

upstream, mc_path, name = sys.argv[1], sys.argv[2], sys.argv[3]
spec = importlib.util.spec_from_file_location('upstream_schematic', os.path.join(upstream, 'schematic.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
module.make_schematic(mc_path, name)
