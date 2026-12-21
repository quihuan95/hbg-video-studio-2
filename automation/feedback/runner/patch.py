"""Transport only regular source-file changes between disposable runners."""
import re
import subprocess
import sys
from pathlib import Path


def git(repo, *args):
    return subprocess.check_output(["git", "-C", str(repo), *args])


def check_paths(repo):
    entries = git(repo, "diff", "--cached", "--raw", "--no-renames", "-z").split(b"\0")[:-1]
    for meta, raw_path in zip(entries[::2], entries[1::2], strict=True):
        old_mode, new_mode, *_ = meta.removeprefix(b":").split()
        path = raw_path.decode("ascii")
        if not re.fullmatch(r"(?:src|electron|shared|tests)/[\w./ -]+\.(?:[cm]?[jt]sx?|css|json|py)", path):
            raise ValueError(f"Source path outside automated edit scope: {path!r}")
        if any(segment.startswith(".") for segment in path.split("/")):
            raise ValueError("Hidden paths are outside automated edit scope")
        if path == "shared/release-key.json" or not {old_mode, new_mode} <= {b"000000", b"100644", b"100755"}:
            raise ValueError("Change to update trust or non-regular file")
    return bool(entries)


def main():
    mode, workspace, filename, base = sys.argv[1:]
    if not re.fullmatch(r"[0-9a-f]{40}", base):
        raise ValueError("Invalid base commit")
    repo, patch = Path(workspace).resolve(), Path(filename).resolve()
    if git(repo, "rev-parse", "HEAD").decode().strip() != base:
        raise ValueError("Base commit does not match checkout")
    if mode == "create":
        git(repo, "add", "-A")
        if not check_paths(repo):
            return
        data = git(repo, "diff", "--cached", "--no-ext-diff", "--no-color", "--no-renames", "--full-index")
        if len(data) > 512 * 1024 or b"\nBinary files " in data:
            raise ValueError("Patch must be text and at most 512 KiB")
        patch.write_bytes(data)
    elif mode == "apply":
        if not 0 < patch.stat().st_size <= 512 * 1024:
            raise ValueError("Invalid patch size")
        git(repo, "-c", "core.autocrlf=false", "apply", "--index", str(patch))
        if not check_paths(repo):
            raise ValueError("Empty patch")
    else:
        raise ValueError("Unknown operation")


if __name__ == "__main__":
    main()
