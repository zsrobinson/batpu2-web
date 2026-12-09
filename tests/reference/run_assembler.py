"""Runs mattbatwings' assembler.py over many sources (test-only).

Usage: python3 run_assembler.py <dir containing assembler.py>
stdin: JSON list of assembly sources. stdout: JSON list of
{"ok": bool, "mc": str | null, "error": str | null}.
"""

import contextlib
import importlib.util
import io
import json
import os
import sys
import tempfile


def main():
    upstream = sys.argv[1]
    spec = importlib.util.spec_from_file_location('upstream_assembler', os.path.join(upstream, 'assembler.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    sources = json.load(sys.stdin)
    results = []
    with tempfile.TemporaryDirectory() as tmp:
        src_path = os.path.join(tmp, 'in.as')
        out_path = os.path.join(tmp, 'out.mc')
        for source in sources:
            with open(src_path, 'w', encoding='utf-8', newline='') as f:
                f.write(source)
            if os.path.exists(out_path):
                os.remove(out_path)
            try:
                with contextlib.redirect_stderr(io.StringIO()), contextlib.redirect_stdout(io.StringIO()):
                    module.assemble(src_path, out_path)
                # assemble() leaves the output file open; collect it so it flushes.
                import gc
                gc.collect()
                with open(out_path, encoding='utf-8') as f:
                    results.append({'ok': True, 'mc': f.read(), 'error': None})
            except BaseException as e:  # SystemExit from exit(), or IndexError/KeyError/ValueError
                results.append({'ok': False, 'mc': None, 'error': f'{type(e).__name__}: {e}'})
    json.dump(results, sys.stdout)


if __name__ == '__main__':
    main()
