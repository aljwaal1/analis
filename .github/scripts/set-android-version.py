"""Set and verify the generated Capacitor app's release version."""
import json
import pathlib
import re
import sys

gradle, manifest, code = sys.argv[1:]
if not re.fullmatch(r"[1-9][0-9]*", code) or not 1 < int(code) <= 2_100_000_000:
    raise SystemExit("android_version_code must exceed the beta's version code (1)")
version = json.loads(pathlib.Path(manifest).read_text())["version"]
if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+(?:-[a-zA-Z0-9.-]+)?", version):
    raise SystemExit("Unsupported version name")
path = pathlib.Path(gradle)
s, a = re.subn(r'(?m)^(\s*versionCode\s+)\d+\s*$', rf'\g<1>{code}', path.read_text())
s, b = re.subn(r'(?m)^(\s*versionName\s+)"[^"]+"\s*$', rf'\g<1>"{version}"', s)
if (a, b) != (1, 1):
    raise SystemExit("Generated Capacitor version fields changed; refusing to build")
path.write_text(s)
